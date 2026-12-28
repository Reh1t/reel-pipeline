#!/usr/bin/env python3
"""Generate and cache local AI images (FLUX.2-klein-4B) and AI videos (LTX-Video) via ComfyUI."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import signal
import socket
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parents[1]  # repo root (this file lives in pipeline/)
PUBLIC_DIR = BASE_DIR / "public"
GENERATED_DIR = PUBLIC_DIR / "build" / "images"  # this video's generated images (never published)
CACHE_JSON = GENERATED_DIR / ".cache.json"

def _find_comfy_dir() -> Path:
    """COMFYUI_DIR, else the usual install places (home folder, or a drive root on Windows)."""
    env = os.environ.get("COMFYUI_DIR")
    if env:
        return Path(env)
    home = Path.home()
    cands = [home / "ComfyUI", home / "AI-Models" / "ComfyUI", home / "ComfyUI_windows_portable" / "ComfyUI"]
    if os.name == "nt":
        for d in "CDEFGH":
            cands += [Path(f"{d}:/ComfyUI"), Path(f"{d}:/AI-Models/ComfyUI"), Path(f"{d}:/ComfyUI_windows_portable/ComfyUI")]
    return next((c for c in cands if (c / "main.py").is_file()), home / "ComfyUI")


def _find_comfy_python(root: Path) -> Path:
    """ComfyUI's own Python: its venv (Windows or POSIX layout) or the portable build's embedded one."""
    cands = [root / ".venv" / "Scripts" / "python.exe", root / ".venv" / "bin" / "python", root / "venv" / "Scripts" / "python.exe",
             root / "venv" / "bin" / "python", root.parent / "python_embeded" / "python.exe"]
    return next((c for c in cands if c.is_file()), cands[0] if os.name == "nt" else cands[1])


COMFY_DIR = _find_comfy_dir()
COMFY_PYTHON = _find_comfy_python(COMFY_DIR)
COMFY_MAIN = COMFY_DIR / "main.py"
COMFY_OUTPUT_DIR = COMFY_DIR / "output"
COMFY_INPUT_DIR = COMFY_DIR / "input"

FLUX_UNET = "flux-2-klein-4b-Q4_K_M.gguf"
FLUX_CLIP = "Qwen3-4B-Q4_K_M.gguf"
FLUX_VAE = "flux2-vae.safetensors"

LTX_CKPT = "ltxv-2b-0.9.8-distilled-fp8.safetensors"
LTX_CLIP = "t5-v1_1-xxl-encoder-Q4_K_M.gguf"

DEFAULT_NEG_VIDEO = (
    "low quality, worst quality, blurry, jittery, flicker, static freeze, "
    "deformed, distorted, disfigured, text, watermark, logo, artifacts"
)


def _slugify(raw: str, max_len: int = 36) -> str:
    cleaned = "".join(ch.lower() if ch.isalnum() else "-" for ch in raw)
    while "--" in cleaned:
        cleaned = cleaned.replace("--", "-")
    return cleaned.strip("-")[:max_len] or "asset"


def _round_mult(value: int, step: int, minimum: int = 256) -> int:
    return max(minimum, int(round(value / step)) * step)


def _ltx_length(frames: int) -> int:
    """LTXV requires latent temporal length of 8*n + 1 frames."""
    n = max(1, round((max(9, frames) - 1) / 8))
    return n * 8 + 1


def _load_cache() -> dict[str, Any]:
    if not CACHE_JSON.is_file():
        return {}
    try:
        data = json.loads(CACHE_JSON.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _save_cache(cache: dict[str, Any]) -> None:
    GENERATED_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_JSON.write_text(json.dumps(cache, indent=2) + "\n", encoding="utf-8")


def _normalize_image_spec(raw: Any, aspect: str) -> dict[str, Any]:
    is_landscape = aspect == "16:9"
    default_w = 1344 if is_landscape else 768
    default_h = 768 if is_landscape else 1344
    if isinstance(raw, str):
        spec: dict[str, Any] = {"prompt": raw.strip()}
    elif isinstance(raw, dict):
        spec = dict(raw)
    else:
        raise ValueError(f"Invalid aiImage spec: {raw!r}")

    prompt = str(spec.get("prompt", "")).strip()
    if not prompt:
        raise ValueError("aiImage requires a non-empty 'prompt'.")

    return {
        "prompt": prompt,
        "negative": str(spec.get("negative", "")).strip(),
        "width": _round_mult(int(spec.get("width", default_w)), 16, 512),
        "height": _round_mult(int(spec.get("height", default_h)), 16, 512),
        "steps": max(2, int(spec.get("steps", 6))),
        "cfg": float(spec.get("cfg", 1.0)),
        "seed": int(spec.get("seed", 42)),
        "sampler": str(spec.get("sampler", "euler")),
        "outName": str(spec.get("outName", "")).strip(),
    }


def _normalize_video_spec(raw: Any, aspect: str) -> dict[str, Any]:
    is_landscape = aspect == "16:9"
    default_w = 768 if is_landscape else 448
    default_h = 448 if is_landscape else 768
    out_w = 1920 if is_landscape else 1080
    out_h = 1080 if is_landscape else 1920

    if isinstance(raw, str):
        spec: dict[str, Any] = {"prompt": raw.strip()}
    elif isinstance(raw, dict):
        spec = dict(raw)
    else:
        raise ValueError(f"Invalid aiVideo spec: {raw!r}")

    prompt = str(spec.get("prompt", "")).strip()
    if not prompt:
        raise ValueError("aiVideo requires a non-empty 'prompt'.")

    return {
        "prompt": prompt,
        "negative": str(spec.get("negative", DEFAULT_NEG_VIDEO)).strip() or DEFAULT_NEG_VIDEO,
        "imagePrompt": str(spec.get("imagePrompt", "")).strip(),
        "sourceImage": str(spec.get("sourceImage", "")).strip(),
        "width": _round_mult(int(spec.get("width", default_w)), 32, 320),
        "height": _round_mult(int(spec.get("height", default_h)), 32, 320),
        "outWidth": int(spec.get("outWidth", out_w)),
        "outHeight": int(spec.get("outHeight", out_h)),
        "frames": _ltx_length(int(spec.get("frames", 49))),
        "genFps": float(spec.get("genFps", 24.0)),
        "outFps": int(spec.get("outFps", 30)),
        "steps": max(4, int(spec.get("steps", 10))),
        "cfg": float(spec.get("cfg", 1.2)),
        "strength": max(0.05, min(1.0, float(spec.get("strength", 0.9)))),
        "seed": int(spec.get("seed", 108)),
        "loopMode": str(spec.get("loopMode", "blend")),  # "blend" | "pingpong" | "forward"
        "slowMo": float(spec.get("slowMo", 1.5)),
        "outName": str(spec.get("outName", "")).strip(),
    }


def _spec_hash(kind: str, spec: dict[str, Any]) -> str:
    payload = {"kind": kind, **spec, "pipeline": "comfy-flux2-ltxv-v1"}
    raw = json.dumps(payload, sort_keys=True, ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()[:12]


def _target_image_path(spec: dict[str, Any], h: str) -> Path:
    stem = _slugify(spec.get("outName") or spec["prompt"])
    return GENERATED_DIR / f"{stem}_{h}.png"


def _target_video_path(spec: dict[str, Any], h: str) -> Path:
    stem = _slugify(spec.get("outName") or spec["prompt"])
    return GENERATED_DIR / f"{stem}_{h}.mp4"


def _rel_public(path: Path) -> str:
    return path.relative_to(PUBLIC_DIR).as_posix()


def check_models_available(need_flux: bool, need_ltx: bool) -> list[str]:
    """Return missing or incomplete ComfyUI model weight paths on D:."""
    missing: list[str] = []
    checks: list[tuple[bool, Path, int]] = [
        (need_flux, COMFY_DIR / "models" / "vae" / FLUX_VAE, 250_000_000),
        (need_flux, COMFY_DIR / "models" / "diffusion_models" / FLUX_UNET, 1_500_000_000),
        (need_flux, COMFY_DIR / "models" / "text_encoders" / FLUX_CLIP, 1_500_000_000),
        (need_ltx, COMFY_DIR / "models" / "checkpoints" / LTX_CKPT, 3_500_000_000),
        (need_ltx, COMFY_DIR / "models" / "text_encoders" / LTX_CLIP, 1_500_000_000),
    ]
    for required, path, min_bytes in checks:
        if not required:
            continue
        if not path.is_file() or path.stat().st_size < min_bytes:
            missing.append(str(path))
    return missing


def _find_free_port(preferred: int = 8188) -> int:
    for port in (preferred, 8189, 8190, 0):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            try:
                s.bind(("127.0.0.1", port))
                return int(s.getsockname()[1])
            except OSError:
                continue
    return 8191


def _http_json(url: str, method: str = "GET", body: dict[str, Any] | None = None, timeout: int = 30) -> Any:
    data = None if body is None else json.dumps(body).encode("utf-8")
    headers = {"Content-Type": "application/json"} if data is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8")
        return json.loads(raw) if raw.strip() else {}


class ComfySession:
    """Lifecycle-managed headless ComfyUI `--lowvram` API server for 8 GB VRAM safety."""

    def __init__(self, port: int | None = None):
        self.port = port or _find_free_port(8188)
        self.base_url = f"http://127.0.0.1:{self.port}"
        self.proc: subprocess.Popen[bytes] | None = None

    def __enter__(self) -> "ComfySession":
        if not COMFY_PYTHON.is_file() or not COMFY_MAIN.is_file():
            raise FileNotFoundError(
                f"ComfyUI runtime not found at {COMFY_DIR}. Expected {COMFY_PYTHON} and {COMFY_MAIN}."
            )
        cmd = [
            str(COMFY_PYTHON),
            str(COMFY_MAIN),
            "--lowvram",
            "--listen",
            "127.0.0.1",
            "--port",
            str(self.port),
            "--disable-auto-launch",
        ]
        env = os.environ.copy()
        env["PYTHONUNBUFFERED"] = "1"
        GENERATED_DIR.mkdir(parents=True, exist_ok=True)
        log_path = GENERATED_DIR / "comfy.log"
        self._log_file = log_path.open("w", encoding="utf-8")
        creation_flags = getattr(subprocess, "CREATE_NEW_PROCESS_GROUP", 0)
        self.proc = subprocess.Popen(
            cmd,
            cwd=str(COMFY_DIR),
            env=env,
            stdout=self._log_file,
            stderr=subprocess.STDOUT,
            creationflags=creation_flags,
        )
        deadline = time.time() + 120
        while time.time() < deadline:
            if self.proc.poll() is not None:
                self._log_file.close()
                tail = "\n".join(log_path.read_text(encoding="utf-8", errors="replace").splitlines()[-25:])
                raise RuntimeError(
                    f"ComfyUI exited unexpectedly with code {self.proc.returncode}:\n{tail}"
                )
            try:
                _http_json(f"{self.base_url}/system_stats", timeout=3)
                return self
            except Exception:
                time.sleep(0.75)
        raise TimeoutError(f"Timed out waiting for ComfyUI server on {self.base_url}")

    def __exit__(self, *_exc: Any) -> None:
        try:
            self.free_vram()
        except Exception:
            pass
        if self.proc is not None and self.proc.poll() is None:
            try:
                if os.name == "nt":
                    subprocess.run(
                        ["taskkill", "/F", "/T", "/PID", str(self.proc.pid)],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                    )
                else:
                    os.kill(self.proc.pid, signal.SIGTERM)
                self.proc.wait(timeout=10)
            except Exception:
                try:
                    self.proc.kill()
                except Exception:
                    pass
        self.proc = None
        if getattr(self, "_log_file", None) is not None:
            try:
                self._log_file.close()
            except Exception:
                pass
            self._log_file = None

    def free_vram(self) -> None:
        _http_json(
            f"{self.base_url}/free",
            method="POST",
            body={"unload_models": True, "free_memory": True},
            timeout=15,
        )
        time.sleep(1.0)

    def run_workflow(self, prompt_graph: dict[str, Any], timeout_s: int = 600) -> dict[str, Any]:
        res = _http_json(f"{self.base_url}/prompt", method="POST", body={"prompt": prompt_graph}, timeout=30)
        prompt_id = res["prompt_id"]
        deadline = time.time() + timeout_s
        while time.time() < deadline:
            hist = _http_json(f"{self.base_url}/history/{prompt_id}", timeout=15)
            if prompt_id in hist:
                entry = hist[prompt_id]
                status = entry.get("status", {})
                if status.get("status_str") == "error":
                    raise RuntimeError(f"ComfyUI workflow error: {json.dumps(status, indent=2)}")
                return entry
            if self.proc is not None and self.proc.poll() is not None:
                raise RuntimeError(f"ComfyUI crashed during workflow (exit={self.proc.returncode})")
            time.sleep(0.8)
        raise TimeoutError(f"ComfyUI workflow {prompt_id} timed out after {timeout_s}s")


def _flux_graph(spec: dict[str, Any], prefix: str) -> dict[str, Any]:
    neg_node: dict[str, Any]
    if spec["negative"]:
        neg_node = {
            "class_type": "CLIPTextEncode",
            "inputs": {"clip": ["2", 0], "text": spec["negative"]},
        }
    else:
        neg_node = {
            "class_type": "ConditioningZeroOut",
            "inputs": {"conditioning": ["4", 0]},
        }

    return {
        "1": {"class_type": "UnetLoaderGGUF", "inputs": {"unet_name": FLUX_UNET}},
        "2": {"class_type": "CLIPLoaderGGUF", "inputs": {"clip_name": FLUX_CLIP, "type": "flux2"}},
        "3": {"class_type": "VAELoader", "inputs": {"vae_name": FLUX_VAE}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": spec["prompt"]}},
        "5": neg_node,
        "6": {
            "class_type": "CFGGuider",
            "inputs": {"model": ["1", 0], "positive": ["4", 0], "negative": ["5", 0], "cfg": spec["cfg"]},
        },
        "7": {
            "class_type": "EmptyFlux2LatentImage",
            "inputs": {"width": spec["width"], "height": spec["height"], "batch_size": 1},
        },
        "8": {
            "class_type": "Flux2Scheduler",
            "inputs": {"steps": spec["steps"], "width": spec["width"], "height": spec["height"]},
        },
        "9": {"class_type": "KSamplerSelect", "inputs": {"sampler_name": spec["sampler"]}},
        "10": {"class_type": "RandomNoise", "inputs": {"noise_seed": spec["seed"]}},
        "11": {
            "class_type": "SamplerCustomAdvanced",
            "inputs": {
                "noise": ["10", 0],
                "guider": ["6", 0],
                "sampler": ["9", 0],
                "sigmas": ["8", 0],
                "latent_image": ["7", 0],
            },
        },
        "12": {"class_type": "VAEDecode", "inputs": {"samples": ["11", 0], "vae": ["3", 0]}},
        "13": {"class_type": "SaveImage", "inputs": {"images": ["12", 0], "filename_prefix": prefix}},
    }


def _ltx_graph(spec: dict[str, Any], init_image_name: str | None, prefix: str) -> dict[str, Any]:
    graph: dict[str, Any] = {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": LTX_CKPT}},
        "2": {"class_type": "CLIPLoaderGGUF", "inputs": {"clip_name": LTX_CLIP, "type": "ltxv"}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": spec["prompt"]}},
        "4": {"class_type": "CLIPTextEncode", "inputs": {"clip": ["2", 0], "text": spec["negative"]}},
    }

    if init_image_name:
        graph["5"] = {"class_type": "LoadImage", "inputs": {"image": init_image_name}}
        graph["6"] = {
            "class_type": "LTXVImgToVideo",
            "inputs": {
                "positive": ["3", 0],
                "negative": ["4", 0],
                "vae": ["1", 2],
                "image": ["5", 0],
                "width": spec["width"],
                "height": spec["height"],
                "length": spec["frames"],
                "batch_size": 1,
                "strength": spec["strength"],
            },
        }
        pos_in, neg_in, latent_ref = ["6", 0], ["6", 1], ["6", 2]
    else:
        graph["6"] = {
            "class_type": "EmptyLTXVLatentVideo",
            "inputs": {
                "width": spec["width"],
                "height": spec["height"],
                "length": spec["frames"],
                "batch_size": 1,
            },
        }
        pos_in, neg_in, latent_ref = ["3", 0], ["4", 0], ["6", 0]

    graph["7"] = {
        "class_type": "LTXVConditioning",
        "inputs": {"positive": pos_in, "negative": neg_in, "frame_rate": spec["genFps"]},
    }
    graph["8"] = {
        "class_type": "LTXVScheduler",
        "inputs": {
            "steps": spec["steps"],
            "max_shift": 2.05,
            "base_shift": 0.95,
            "stretch": True,
            "terminal": 0.1,
            "latent": latent_ref,
        },
    }
    graph["9"] = {"class_type": "KSamplerSelect", "inputs": {"sampler_name": "euler"}}
    graph["10"] = {
        "class_type": "SamplerCustom",
        "inputs": {
            "model": ["1", 0],
            "add_noise": True,
            "noise_seed": spec["seed"],
            "cfg": spec["cfg"],
            "positive": ["7", 0],
            "negative": ["7", 1],
            "sampler": ["9", 0],
            "sigmas": ["8", 0],
            "latent_image": latent_ref,
        },
    }
    graph["11"] = {"class_type": "VAEDecode", "inputs": {"samples": ["10", 0], "vae": ["1", 2]}}
    graph["12"] = {"class_type": "SaveImage", "inputs": {"images": ["11", 0], "filename_prefix": prefix}}
    return graph


def _collect_saved_files(hist_entry: dict[str, Any], node_id: str) -> list[Path]:
    outputs = hist_entry.get("outputs", {}).get(node_id, {})
    items = outputs.get("images", [])
    paths: list[Path] = []
    for item in items:
        sub = str(item.get("subfolder", "")).strip()
        fn = str(item.get("filename", "")).strip()
        if not fn:
            continue
        p = COMFY_OUTPUT_DIR / sub / fn if sub else COMFY_OUTPUT_DIR / fn
        if p.is_file():
            paths.append(p)
    return paths


def _encode_ltx_frames(frame_paths: list[Path], out_mp4: Path, spec: dict[str, Any]) -> None:
    if not frame_paths:
        raise RuntimeError("LTX-Video produced zero output frames.")
    temp_dir = GENERATED_DIR / f"_frames_{out_mp4.stem}"
    if temp_dir.exists():
        shutil.rmtree(temp_dir)
    temp_dir.mkdir(parents=True, exist_ok=True)
    try:
        seq = list(frame_paths)
        if spec["loopMode"] == "pingpong" and len(seq) > 2:
            seq = seq + list(reversed(seq[1:-1]))
        for idx, src in enumerate(seq):
            shutil.copy2(src, temp_dir / f"f_{idx:05d}.png")

        raw_fps = spec["genFps"] / max(0.5, spec["slowMo"])
        vf = (
            f"scale={spec['outWidth']}:{spec['outHeight']}:flags=lanczos,"
            f"minterpolate=fps={spec['outFps']}:mi_mode=blend,"
            f"setsar=1"
        )
        out_mp4.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-hide_banner",
                "-loglevel",
                "error",
                "-framerate",
                f"{raw_fps:.4f}",
                "-i",
                str(temp_dir / "f_%05d.png"),
                "-vf",
                vf,
                "-c:v",
                "libx264",
                "-preset",
                "medium",
                "-crf",
                "17",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                str(out_mp4),
            ],
            check=True,
        )
    finally:
        shutil.rmtree(temp_dir, ignore_errors=True)
        for p in frame_paths:
            p.unlink(missing_ok=True)


_SPEC_KEY_FOR_FIELD = {"wallpaperImage": "wallpaperAiImage", "mascotImage": "mascotAiImage", "objectImage": "objectAiImage", "skyImage": "skyAiImage"}


def _cutout_png(src: Path, trim: bool = False) -> Path:
    """Key out the white studio background of an object shot (aiImage spec "cutout": true).

    1. Strict key: near-white neutral pixels connected to the image border.
    2. Shadow key: lighter greys (also blue-tinted) with no hard edge, only in the bottom quarter of the
       object, so the model's soft contact shadow goes (the scene draws its own) but white parts of the
       object, which meet the background with a crisp edge, stay.
    3. Small detached flat slabs under the object (floor reflections) are dropped; holes are filled.
    Writes <name>-cutout2.png / -trim2.png next to the source once.
    """
    out = src.with_name(f"{src.stem}-trim2.png" if trim else f"{src.stem}-cutout2.png")
    if out.is_file() and out.stat().st_mtime >= src.stat().st_mtime:
        return out
    import numpy as np
    from PIL import Image, ImageFilter
    from scipy import ndimage

    rgb = np.asarray(Image.open(src).convert("RGB")).astype(np.float32)
    lum = rgb.mean(axis=2)
    whiteness = rgb.min(axis=2)  # high only where all channels are bright
    spread = rgb.max(axis=2) - rgb.min(axis=2)  # low for neutral greys/whites

    def border_connected(mask):
        labels, _ = ndimage.label(mask)
        edge = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
        return np.isin(labels, edge[edge > 0])

    strict = (whiteness > 225) & (spread < 18)
    rows = np.where((~border_connected(strict)).any(axis=1))[0]
    top, bot = (rows.min(), rows.max()) if len(rows) else (0, rgb.shape[0])
    below = np.zeros(strict.shape, dtype=bool)
    below[int(top + 0.72 * (bot - top)):, :] = True
    smooth = ndimage.gaussian_filter(lum, 1.2)
    grad = np.hypot(ndimage.sobel(smooth, 0), ndimage.sobel(smooth, 1)) / 8
    shadow = (lum > 185) & (spread < 48) & (grad < 4.0) & below
    bg = ndimage.binary_opening(border_connected(strict | shadow), iterations=1)

    obj = ~bg
    parts, n = ndimage.label(obj)
    if n > 1:
        sizes = ndimage.sum(obj, parts, range(1, n + 1))
        main = int(np.argmax(sizes)) + 1
        main_bot = np.where(parts == main)[0].max()
        keep = [main]
        for j in range(1, n + 1):
            if j == main or sizes[j - 1] < sizes.max() * 0.03:
                continue
            ys = np.where(parts == j)[0]
            if ys.mean() > main_bot - 0.05 * obj.shape[0] and ys.max() - ys.min() < 0.08 * obj.shape[0]:
                continue  # a flat slab under the object: reflection or shadow
            keep.append(j)
        obj = np.isin(parts, keep)
    obj = ndimage.binary_fill_holes(obj)
    hard = np.asarray(Image.fromarray(np.where(obj, 255, 0).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.6)), dtype=np.float32) / 255
    # 4. Soft edge: in a thin band inside the outline, washed-out near-white pixels (the model's glow and
    #    rim light against the white backdrop) fade out instead of leaving a light halo.
    band = obj & ~ndimage.binary_erosion(obj, iterations=max(3, int(0.008 * obj.shape[0])))
    soft = np.clip((246.0 - whiteness) / 46.0, 0.0, 1.0)
    alpha_f = np.where(band, hard * np.maximum(soft, 0.0), hard)
    alpha_f = ndimage.gaussian_filter(alpha_f, 0.7)
    # 5. Decontaminate: remove the white backdrop mixed into semi-transparent edge pixels.
    a3 = np.clip(alpha_f, 1e-3, 1.0)[..., None]
    clean = np.clip((rgb - (1.0 - a3) * 255.0) / a3, 0, 255)
    rgb_out = np.where(alpha_f[..., None] < 0.98, clean, rgb)
    im = Image.fromarray(np.dstack([rgb_out, alpha_f * 255]).astype(np.uint8), "RGBA")
    alpha = im.getchannel("A")
    if trim:
        # Crop to the object (spec "trim": true) and centre it on a square canvas with a small margin,
        # so every object fills its slot the same way whatever the model's framing was.
        box = alpha.point(lambda v: 255 if v > 24 else 0).getbbox()
        if box:
            im = im.crop(box)
            side = int(max(im.size) * 1.08)
            canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
            canvas.paste(im, ((side - im.width) // 2, (side - im.height) // 2))
            im = canvas
    im.save(out)
    return out


def _walk_ai_refs(
    node: Any,
    aspect: str,
    image_tasks: dict[str, tuple[dict[str, Any], Path]],
    video_tasks: dict[str, tuple[dict[str, Any], Path]],
    bindings: list[tuple[dict[str, Any], str, str, Path]],
) -> None:
    """Discover all aiImage/aiVideo specs recursively and record target field bindings."""
    if isinstance(node, list):
        for item in node:
            _walk_ai_refs(item, aspect, image_tasks, video_tasks, bindings)
        return
    if not isinstance(node, dict):
        return

    ai_img_target = (
        "backgroundImage"
        if node.get("type") in ("sky-opener", "sky-rail", "mascot-orb")
        else ("previewImage" if node.get("type") == "customizer-split" else "image")
    )
    image_field_map = (
        ("aiImage", ai_img_target),
        ("wallpaperAiImage", "wallpaperImage"),
        ("mascotAiImage", "mascotImage"),
        ("objectAiImage", "objectImage"),
        ("skyAiImage", "skyImage"),
    )
    for src_key, dst_key in image_field_map:
        if src_key in node and node[src_key]:
            spec = _normalize_image_spec(node[src_key], aspect)
            h = _spec_hash("image", spec)
            out_path = _target_image_path(spec, h)
            image_tasks[h] = (spec, out_path)
            bindings.append((node, dst_key, h, out_path))

    video_field_map = (
        ("aiVideo", "src" if node.get("type") == "clip" or "kind" in node else "backgroundVideo"),
        ("orbAiVideo", "orbVideo"),
    )
    for src_key, dst_key in video_field_map:
        if src_key in node and node[src_key]:
            spec = _normalize_video_spec(node[src_key], aspect)
            vh = _spec_hash("video", spec)
            out_mp4 = _target_video_path(spec, vh)
            # If video needs a generated seed first-frame, schedule Flux image task too
            if spec["imagePrompt"] and not spec["sourceImage"]:
                img_spec = _normalize_image_spec(
                    {
                        "prompt": spec["imagePrompt"],
                        "negative": spec["negative"],
                        "width": _round_mult(spec["width"] * 2, 16, 768),
                        "height": _round_mult(spec["height"] * 2, 16, 512),
                        "seed": spec["seed"],
                        "steps": 6,
                        "outName": f"{spec['outName'] or 'seed'}_seed",
                    },
                    aspect,
                )
                ih = _spec_hash("image", img_spec)
                seed_png = _target_image_path(img_spec, ih)
                image_tasks[ih] = (img_spec, seed_png)
                spec["_seedImageHash"] = ih
                spec["_seedImagePath"] = str(seed_png)
            video_tasks[vh] = (spec, out_mp4)
            bindings.append((node, dst_key, vh, out_mp4))

    for key, val in node.items():
        if key not in ("aiImage", "wallpaperAiImage", "mascotAiImage", "objectAiImage", "skyAiImage", "aiVideo", "orbAiVideo"):
            _walk_ai_refs(val, aspect, image_tasks, video_tasks, bindings)


def prepare_script_assets(
    script_data: dict[str, Any],
    script_dir: Path | None = None,
    *,
    force: bool = False,
    dry_run: bool = False,
    images_only: bool = False,
) -> dict[str, int]:
    """Generate/cache AI images & videos referenced in script_data and populate target paths."""
    aspect = str(script_data.get("aspect") or "9:16")  # as getCanvasDimensions in src/theme.ts
    image_tasks: dict[str, tuple[dict[str, Any], Path]] = {}
    video_tasks: dict[str, tuple[dict[str, Any], Path]] = {}
    bindings: list[tuple[dict[str, Any], str, str, Path]] = []

    _walk_ai_refs(script_data, aspect, image_tasks, video_tasks, bindings)

    cache = _load_cache()
    pending_images = {
        h: pair for h, pair in image_tasks.items() if force or not pair[1].is_file()
    }
    pending_videos = (
        {}
        if images_only
        else {h: pair for h, pair in video_tasks.items() if force or not pair[1].is_file()}
    )

    if dry_run:
        return {
            "total_images": len(image_tasks),
            "pending_images": len(pending_images),
            "total_videos": len(video_tasks),
            "pending_videos": len(pending_videos),
        }

    if pending_images or pending_videos:
        missing = check_models_available(bool(pending_images), bool(pending_videos))
        if missing:
            raise FileNotFoundError(
                "ComfyUI model weights missing or still downloading:\n  - " + "\n  - ".join(missing)
            )
        GENERATED_DIR.mkdir(parents=True, exist_ok=True)
        with ComfySession() as comfy:
            if pending_images:
                print(f"Generating {len(pending_images)} still asset(s) with FLUX.2-klein-4B...", flush=True)
                for idx, (h, (spec, out_png)) in enumerate(pending_images.items(), 1):
                    t0 = time.time()
                    graph = _flux_graph(spec, f"nf_img_{h}")
                    hist = comfy.run_workflow(graph, timeout_s=300)
                    saved = _collect_saved_files(hist, "13")
                    if not saved:
                        raise RuntimeError(f"FLUX workflow produced no image for {h}")
                    shutil.move(str(saved[0]), str(out_png))
                    for extra in saved[1:]:
                        extra.unlink(missing_ok=True)
                    cache[h] = {"kind": "image", "path": _rel_public(out_png), "prompt": spec["prompt"]}
                    print(f"  [{idx}/{len(pending_images)}] {out_png.name} ({time.time() - t0:.1f}s)", flush=True)
                comfy.free_vram()

            if pending_videos:
                print(f"Generating {len(pending_videos)} motion asset(s) with LTX-Video 0.9.8 FP8...", flush=True)
                COMFY_INPUT_DIR.mkdir(parents=True, exist_ok=True)
                for idx, (h, (spec, out_mp4)) in enumerate(pending_videos.items(), 1):
                    t0 = time.time()
                    init_name: str | None = None
                    temp_in: Path | None = None
                    try:
                        src_img_ref = spec.get("sourceImage") or spec.get("_seedImagePath") or ""
                        if src_img_ref:
                            src_p = Path(src_img_ref)
                            if not src_p.is_absolute():
                                for cand in (PUBLIC_DIR / src_img_ref, (script_dir or BASE_DIR) / src_img_ref, BASE_DIR / src_img_ref):
                                    if cand.is_file():
                                        src_p = cand
                                        break
                            if not src_p.is_file():
                                raise FileNotFoundError(f"aiVideo sourceImage not found: {src_img_ref}")
                            init_name = f"nf_in_{h}{src_p.suffix or '.png'}"
                            temp_in = COMFY_INPUT_DIR / init_name
                            shutil.copy2(src_p, temp_in)

                        graph = _ltx_graph(spec, init_name, f"nf_vid_{h}")
                        hist = comfy.run_workflow(graph, timeout_s=600)
                        frames = _collect_saved_files(hist, "12")
                        _encode_ltx_frames(frames, out_mp4, spec)
                        cache[h] = {"kind": "video", "path": _rel_public(out_mp4), "prompt": spec["prompt"]}
                        print(f"  [{idx}/{len(pending_videos)}] {out_mp4.name} ({time.time() - t0:.1f}s)", flush=True)
                    finally:
                        if temp_in is not None:
                            temp_in.unlink(missing_ok=True)

        _save_cache(cache)

    for node, dst_key, _h, out_path in bindings:
        if out_path.is_file():
            spec_key = _SPEC_KEY_FOR_FIELD.get(dst_key, "aiImage")
            raw = node.get(spec_key)
            if out_path.suffix == ".png" and isinstance(raw, dict) and raw.get("cutout"):
                node[dst_key] = _rel_public(_cutout_png(out_path, trim=bool(raw.get("trim"))))
            else:
                node[dst_key] = _rel_public(out_path)

    return {
        "total_images": len(image_tasks),
        "pending_images": len(pending_images),
        "total_videos": len(video_tasks),
        "pending_videos": len(pending_videos),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Generate local FLUX.2 & LTX-Video assets for a reel script.")
    parser.add_argument("--script", default=str(BASE_DIR / "video.json"), help="Input script JSON.")
    parser.add_argument("--resolved-out", default="", help="Optional resolved JSON output to update cleanly.")
    parser.add_argument("--force", action="store_true", help="Regenerate cached assets.")
    parser.add_argument("--dry-run", action="store_true", help="Inspect asset requirements without running GPU.")
    parser.add_argument("--images-only", action="store_true", help="Run FLUX.2 image generation only.")
    args = parser.parse_args(argv)

    script_path = Path(args.script)
    if not script_path.is_absolute():
        script_path = BASE_DIR / script_path
    if not script_path.is_file():
        raise FileNotFoundError(f"Script file not found: {script_path}")

    target_json = Path(args.resolved_out) if args.resolved_out else None
    if target_json is not None and not target_json.is_absolute():
        target_json = BASE_DIR / target_json

    load_path = target_json if (target_json is not None and target_json.is_file()) else script_path
    data = json.loads(load_path.read_text(encoding="utf-8"))

    summary = prepare_script_assets(
        data,
        script_dir=script_path.parent,
        force=args.force,
        dry_run=args.dry_run,
        images_only=args.images_only,
    )
    print(
        f"AI assets ({load_path.name}): "
        f"images {summary['total_images'] - summary['pending_images']}/{summary['total_images']} cached, "
        f"videos {summary['total_videos'] - summary['pending_videos']}/{summary['total_videos']} cached.",
        flush=True,
    )
    if not args.dry_run and target_json is not None:
        target_json.parent.mkdir(parents=True, exist_ok=True)
        target_json.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
