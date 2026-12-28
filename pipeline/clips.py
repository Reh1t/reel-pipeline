#!/usr/bin/env python3
"""Prepare and normalize local video clips or screen recordings for Remotion playback."""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parents[1]  # repo root (this file lives in pipeline/)
PUBLIC_DIR = BASE_DIR / "public"
CLIPS_DIR = PUBLIC_DIR / "build" / "clips"  # this video's staged clips (never published)
CACHE_JSON = CLIPS_DIR / ".cache.json"

VIDEO_EXTS = {
    ".mp4",
    ".mov",
    ".mkv",
    ".webm",
    ".avi",
    ".m4v",
    ".ts",
    ".mts",
    ".wmv",
    ".flv",
    ".ogv",
}
IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp"}


def is_remote_url(ref: str) -> bool:
    lower = ref.strip().lower()
    return lower.startswith("http://") or lower.startswith("https://")


def _sanitize_stem(stem: str) -> str:
    cleaned = "".join(ch if ch.isalnum() or ch in ("-", "_") else "-" for ch in stem).strip("-_")
    return cleaned[:48] or "clip"


def _load_cache() -> dict[str, Any]:
    if not CACHE_JSON.is_file():
        return {}
    try:
        data = json.loads(CACHE_JSON.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _save_cache(cache: dict[str, Any]) -> None:
    CLIPS_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_JSON.write_text(json.dumps(cache, indent=2) + "\n", encoding="utf-8")


def find_local_media_path(raw_ref: str, script_dir: Path | None = None) -> Path:
    """Resolve a clip path from public/, script dir, project root, or absolute path."""
    cleaned = raw_ref.strip()
    candidate = Path(cleaned)
    search_order: list[Path] = []
    if candidate.is_absolute():
        search_order.append(candidate)
    else:
        search_order.append(PUBLIC_DIR / cleaned)
        if script_dir is not None:
            search_order.append(script_dir / cleaned)
        search_order.append(BASE_DIR / cleaned)

    for path in search_order:
        if path.is_file():
            return path.resolve()
    raise FileNotFoundError(
        f"Clip media file not found: '{raw_ref}'. Place it under public/build/clips/ or pass a valid relative/absolute path."
    )


def _probe_video_codec(path: Path) -> tuple[str, str]:
    """Return (codec_name, pix_fmt) of first video stream via ffprobe, or ('', '')."""
    try:
        out = subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-select_streams",
                "v:0",
                "-show_entries",
                "stream=codec_name,pix_fmt",
                "-of",
                "json",
                str(path),
            ],
            stderr=subprocess.DEVNULL,
            text=True,
        )
        info = json.loads(out)
        streams = info.get("streams") or []
        if not streams:
            return ("", "")
        return (
            str(streams[0].get("codec_name", "")).lower(),
            str(streams[0].get("pix_fmt", "")).lower(),
        )
    except Exception:
        return ("", "")


def prepare_media_ref(
    raw_ref: str,
    script_dir: Path | None = None,
    cache: dict[str, Any] | None = None,
) -> str:
    """Stage/normalize any local video or image into public/build/clips/ and return a public-relative path."""
    ref = raw_ref.strip()
    if not ref or is_remote_url(ref):
        return ref

    src_path = find_local_media_path(ref, script_dir=script_dir)
    ext = src_path.suffix.lower()
    if ext not in VIDEO_EXTS and ext not in IMAGE_EXTS:
        raise ValueError(
            f"Unsupported clip file extension '{ext}' on '{src_path.name}'. "
            f"Supported video: {sorted(VIDEO_EXTS)}, image: {sorted(IMAGE_EXTS)}"
        )

    # Already living under public/ as browser-safe H.264 yuv420p MP4 or image -> use directly
    try:
        rel_public = src_path.relative_to(PUBLIC_DIR.resolve())
        if ext in IMAGE_EXTS:
            return rel_public.as_posix()
        if ext == ".mp4":
            codec, pix_fmt = _probe_video_codec(src_path)
            if codec == "h264" and pix_fmt == "yuv420p":
                return rel_public.as_posix()
    except ValueError:
        pass

    stat = src_path.stat()
    fingerprint = hashlib.sha256(
        f"{src_path}|{stat.st_size}|{stat.st_mtime_ns}".encode("utf-8")
    ).hexdigest()[:10]
    out_ext = ext if ext in IMAGE_EXTS else ".mp4"
    dest_name = f"{_sanitize_stem(src_path.stem)}-{fingerprint}{out_ext}"
    dest_path = CLIPS_DIR / dest_name
    public_ref = dest_path.relative_to(PUBLIC_DIR).as_posix()  # what staticFile() opens: "build/clips/..."

    local_cache = cache if cache is not None else _load_cache()
    cached = local_cache.get(str(src_path))
    if (
        isinstance(cached, dict)
        and cached.get("fingerprint") == fingerprint
        and dest_path.is_file()
    ):
        return public_ref

    CLIPS_DIR.mkdir(parents=True, exist_ok=True)
    if ext in IMAGE_EXTS:
        shutil.copy2(src_path, dest_path)
    else:
        codec, pix_fmt = _probe_video_codec(src_path)
        if ext == ".mp4" and codec == "h264" and pix_fmt == "yuv420p":
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-i",
                    str(src_path),
                    "-c",
                    "copy",
                    "-movflags",
                    "+faststart",
                    str(dest_path),
                ],
                check=True,
            )
        else:
            print(f"Preparing clip for Remotion playback: {src_path.name} -> public/build/clips/{dest_name}")
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-i",
                    str(src_path),
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "20",
                    "-pix_fmt",
                    "yuv420p",
                    "-vf",
                    "scale=w='min(1920,iw)':h='min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
                    "-c:a",
                    "aac",
                    "-b:a",
                    "128k",
                    "-movflags",
                    "+faststart",
                    str(dest_path),
                ],
                check=True,
            )

    local_cache[str(src_path)] = {"fingerprint": fingerprint, "dest": public_ref}
    if cache is None:
        _save_cache(local_cache)
    return public_ref


MEDIA_KEYS = (
    "src",
    "compareSrc",
    "backgroundImage",
    "backgroundVideo",
    "wallpaperImage",
    "mascotImage",
    "previewImage",
    "orbVideo",
    "image",
)


def _walk_media_refs(node: Any, script_dir: Path | None, cache: dict[str, Any], dry_run: bool) -> bool:
    changed = False
    if isinstance(node, list):
        for item in node:
            if _walk_media_refs(item, script_dir, cache, dry_run):
                changed = True
        return changed
    if not isinstance(node, dict):
        return False

    for key in MEDIA_KEYS:
        val = node.get(key)
        if not isinstance(val, str) or not val.strip():
            continue
        model_scene = node.get("type") in ("object-3d", "product-assemble")
        if model_scene and not is_remote_url(val) and Path(val).suffix.lower() == ".glb":
            continue  # their 3D model is not a video/image clip
        if dry_run:
            if not is_remote_url(val):
                find_local_media_path(val, script_dir=script_dir)
            continue
        resolved_ref = prepare_media_ref(val, script_dir=script_dir, cache=cache)
        if resolved_ref != val:
            node[key] = resolved_ref
            changed = True

    for val in node.values():
        if isinstance(val, (dict, list)) and _walk_media_refs(val, script_dir, cache, dry_run):
            changed = True
    return changed


def prepare_scenes_clips(
    scenes: list[dict[str, Any]],
    script_dir: Path | None = None,
    dry_run: bool = False,
) -> list[dict[str, Any]]:
    """Resolve media paths recursively across scenes (`clip`, desktop `windows`, backgrounds) cleanly."""
    cache = _load_cache()
    changed = _walk_media_refs(scenes, script_dir=script_dir, cache=cache, dry_run=dry_run)
    if not dry_run and changed:
        _save_cache(cache)
    return scenes


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Stage and normalize local video clips into public/build/clips/.")
    parser.add_argument("--script", default=str(BASE_DIR / "video.json"), help="Input script JSON.")
    parser.add_argument("--resolved-out", default=str(PUBLIC_DIR / "build" / "video.resolved.json"), help="Resolved JSON to patch.")
    args = parser.parse_args(argv)

    script_path = Path(args.script)
    if not script_path.is_absolute():
        script_path = BASE_DIR / script_path
    resolved_path = Path(args.resolved_out)
    if not resolved_path.is_absolute():
        resolved_path = BASE_DIR / resolved_path

    if not resolved_path.is_file():
        return 0

    data = json.loads(resolved_path.read_text(encoding="utf-8"))
    scenes = data.get("scenes")
    if not isinstance(scenes, list):
        return 0

    prepare_scenes_clips(scenes, script_dir=script_path.parent, dry_run=False)
    resolved_path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
