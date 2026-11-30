#!/usr/bin/env python3
"""Generate per-scene TTS audio with Chatterbox and resolve scene durations."""

from __future__ import annotations

import json
import os
import sys
from pathlib import Path
from typing import Any

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("HF_HUB_DOWNLOAD_TIMEOUT", "60")

import numpy as np
import soundfile as sf
import torch
from chatterbox.tts import ChatterboxTTS

from sfx import ensure_sfx_pack

BASE_DIR = Path(__file__).resolve().parent
INPUT_JSON = BASE_DIR / "video.json"
VOICE_PROMPT = BASE_DIR / "my_voice.wav"
AUDIO_DIR = BASE_DIR / "public" / "audio"
RESOLVED_JSON = BASE_DIR / "public" / "video.resolved.json"
TAIL_PADDING_SECONDS = 0.3


def load_video_script(path: Path) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    if not path.exists():
        raise FileNotFoundError(f"Input script not found: {path}")

    with path.open("r", encoding="utf-8") as f:
        data = json.load(f)

    if isinstance(data, list):
        return {"scenes": data}, data
    if isinstance(data, dict) and isinstance(data.get("scenes"), list):
        return data, data["scenes"]

    raise ValueError(
        f"Invalid {path.name}: expected a JSON object with a 'scenes' array."
    )


def main() -> int:
    if not torch.cuda.is_available():
        print(
            "ERROR: torch.cuda.is_available() is False. "
            "Install a CUDA-enabled PyTorch matching chatterbox-tts pins.",
            file=sys.stderr,
        )
        return 1

    device = "cuda"
    print(f"Using CUDA device: {torch.cuda.get_device_name(0)}")

    root_data, raw_scenes = load_video_script(INPUT_JSON)
    if not raw_scenes:
        raise ValueError("video.json contains no scenes.")

    print("Loading ChatterboxTTS model once...")
    model = ChatterboxTTS.from_pretrained(device=device)

    if VOICE_PROMPT.exists():
        print(f"Using voice prompt: {VOICE_PROMPT.name}")
        model.prepare_conditionals(str(VOICE_PROMPT))
    else:
        print(
            f"WARNING: Voice prompt '{VOICE_PROMPT.name}' not found. "
            "Using default Chatterbox voice."
        )

    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    for stale_file in AUDIO_DIR.glob("scene-*.wav"):
        stale_file.unlink()
    ensure_sfx_pack()

    resolved_scenes: list[dict[str, Any]] = []
    for idx, scene in enumerate(raw_scenes, start=1):
        if not isinstance(scene, dict):
            raise ValueError(f"Scene {idx} must be a JSON object.")

        say_text = str(scene.get("say", "")).strip()
        if not say_text:
            raise ValueError(f"Scene {idx} is missing a non-empty 'say' field.")

        filename = f"scene-{idx:02d}.wav"
        out_wav = AUDIO_DIR / filename
        print(f"[{idx}/{len(raw_scenes)}] Synthesizing {filename}: {say_text!r}")

        wav_tensor = model.generate(say_text)
        audio_np = wav_tensor.squeeze(0).detach().cpu().numpy().astype(np.float32)
        audio_np = np.clip(audio_np, -1.0, 1.0)
        sf.write(str(out_wav), audio_np, model.sr, subtype="PCM_16")

        duration = float(sf.info(str(out_wav)).duration)
        seconds = round(duration + TAIL_PADDING_SECONDS, 3)

        resolved_scene = dict(scene)
        resolved_scene["audio"] = f"audio/{filename}"
        resolved_scene["audioDuration"] = round(duration, 3)
        resolved_scene["seconds"] = seconds
        resolved_scenes.append(resolved_scene)
        print(f"    Saved {filename} ({duration:.2f}s -> scene {seconds:.2f}s)")

    resolved_payload = dict(root_data)
    resolved_payload["scenes"] = resolved_scenes

    RESOLVED_JSON.parent.mkdir(parents=True, exist_ok=True)
    with RESOLVED_JSON.open("w", encoding="utf-8") as f:
        json.dump(resolved_payload, f, indent=2, ensure_ascii=False)
        f.write("\n")

    total_seconds = sum(s["seconds"] for s in resolved_scenes)
    print(f"Wrote {RESOLVED_JSON.relative_to(BASE_DIR)} (total {total_seconds:.2f}s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
