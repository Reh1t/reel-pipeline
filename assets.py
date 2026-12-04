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

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
GENERATED_DIR = PUBLIC_DIR / "generated"
CACHE_JSON = GENERATED_DIR / ".cache.json"

COMFY_DIR = Path(os.environ.get("COMFYUI_DIR", r"D:\AI-Models\ComfyUI"))
COMFY_PYTHON = COMFY_DIR / ".venv" / "Scripts" / "python.exe"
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
        if key not in ("aiImage", "wallpaperAiImage", "mascotAiImage", "aiVideo", "orbAiVideo"):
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
    aspect = str(script_data.get("aspect", "16:9"))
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
