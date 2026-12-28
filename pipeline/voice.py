#!/usr/bin/env python3
"""Generate mastered multi-emotion TTS audio, word timings, SFX, and resolved script timings."""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("HF_HUB_DOWNLOAD_TIMEOUT", "120")
if importlib.util.find_spec("hf_transfer") is not None:
    os.environ.setdefault("HF_HUB_ENABLE_HF_TRANSFER", "1")

from device import pick_device  # first: sets the Mac fallback before torch loads
import soundfile as sf
import torch

from clips import find_local_media_path, prepare_scenes_clips
from pronounce import tts_text
from timing import cap_scenes, continue_clips, media_seconds, place_scenes
from sfx import ensure_music_pack, ensure_sfx_pack
from voice_align import align_scenes_words
from voice_engines import (
    AUDIO_DIR,
    BASE_DIR,
    DEFAULT_KOKORO_VOICE,
    TAKE_SEED_BASE,
    _pick_best_takes,
    _synthesize_with_chatterbox,
    _synthesize_with_kokoro,
    _synthesize_with_qwen3,
)

DEFAULT_INPUT_JSON = BASE_DIR / "video.json"
DEFAULT_RESOLVED_JSON = BASE_DIR / "public" / "build" / "video.resolved.json"
VOICES_DIR = BASE_DIR / "voices"
PREPARED_VOICES_DIR = VOICES_DIR / ".prepared"
CACHE_JSON = AUDIO_DIR / ".cache.json"
# Multi-take qwen3 lines: every take + its scores, for listening to the runners-up.
# Kept out of public/ so takes are not copied into every Remotion bundle.
TAKE_PICK_VERSION = "pick-v3"  # bump when scripts/qa/prosody.py scoring changes

AUDIO_EXTS = (".wav", ".m4a", ".ogg", ".opus", ".mp3", ".flac", ".aac")
FALLBACK_VOICE_ORDER = ("crisp", "story", "hyped", "suspense", "urgent")
MASTERING_VERSION = "studio-48k-pro-v4"
CHUNKING_VERSION = "chunk-v1"
ALIGN_VERSION = "w2v2-align-v1"

DEFAULT_EMOTION = "crisp"
EMOTION_PROFILES: dict[str, dict[str, float]] = {
    "hyped": {"exaggeration": 0.82, "cfg_weight": 0.35, "temperature": 0.85},
    "crisp": {"exaggeration": 0.55, "cfg_weight": 0.50, "temperature": 0.75},
    "story": {"exaggeration": 0.62, "cfg_weight": 0.45, "temperature": 0.82},
    "suspense": {"exaggeration": 0.70, "cfg_weight": 0.40, "temperature": 0.72},
    "urgent": {"exaggeration": 0.88, "cfg_weight": 0.35, "temperature": 0.80},
}

TTS_BACKENDS = ("auto", "kokoro", "chatterbox", "qwen3")
EMOTION_KOKORO_SPEED: dict[str, float] = {
    "crisp": 1.08,
    "hyped": 1.13,
    "story": 1.05,
    "suspense": 1.01,
    "urgent": 1.16,
}
DEFAULT_QWEN_MODEL = "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice"
DEFAULT_QWEN_SPEAKER = "Aiden"
EMOTION_INSTRUCTS: dict[str, str] = {
    "crisp": "Warm, clear, confident young studio demo narrator, crisp friendly articulation.",
    "hyped": "Upbeat, enthusiastic modern startup launch narrator, bright energetic smile.",
    "story": "Warm, curious, conversational storytelling narrator, inviting lifted inflection.",
    "suspense": "Calm focused explainer delivery followed by subtle intentional contrast.",
    "urgent": "Fast, punchy, direct studio narrator with urgent energetic momentum.",
}

PACING_TAIL_SECONDS: dict[str, float] = {
    "fast": 0.08,
    "balanced": 0.30,
    "explainer": 0.42,
}


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Synthesize multi-emotion TTS audio (Chatterbox / Qwen3-TTS) and word timings."
    )
    parser.add_argument(
        "--script",
        default=str(DEFAULT_INPUT_JSON),
        help="Input video script JSON path (default: video.json).",
    )
    parser.add_argument(
        "--resolved-out",
        default=str(DEFAULT_RESOLVED_JSON),
        help="Output resolved JSON path (default: public/build/video.resolved.json).",
    )
    parser.add_argument(
        "--scene",
        type=int,
        default=None,
        help="1-based scene index to synthesize/refresh while keeping cached scenes intact.",
    )
    parser.add_argument(
        "--tts",
        choices=TTS_BACKENDS,
        default="auto",
        help="TTS backend ('auto', 'kokoro', 'chatterbox', or 'qwen3').",
    )
    parser.add_argument(
        "--speaker",
        default=None,
        help="Default voice/speaker id (e.g. 'af_heart'/'af_bella' for kokoro, or 'Aiden'/'Serena' for qwen3).",
    )
    parser.add_argument(
        "--qwen-model",
        default=DEFAULT_QWEN_MODEL,
        help=f"HuggingFace model id for qwen3 backend (default: {DEFAULT_QWEN_MODEL}).",
    )
    parser.add_argument(
        "--takes",
        type=int,
        default=None,
        help="qwen3 only: takes per line (overrides voiceTakes in the script). The take where every "
        "word is heard and the 'stress' words land is kept; all takes go to out/voice-takes/.",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Bypass SHA-256 audio cache and regenerate target scene(s).",
    )
    parser.add_argument(
        "--no-align",
        action="store_true",
        help="Skip word-level forced caption alignment (torchaudio wav2vec2 / optional faster-whisper).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Inspect resolved emotions, prompts, and cache hits without invoking TTS.",
    )
    return parser.parse_args(argv)


def file_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while chunk := f.read(65536):
            h.update(chunk)
    return h.hexdigest()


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


def find_voice_candidate(stem: str, root: Path) -> Path | None:
    for ext in AUDIO_EXTS:
        candidate = root / f"{stem}{ext}"
        if candidate.is_file():
            return candidate
    return None


def resolve_voice_prompt(emotion: str, explicit_prompt: str | None = None) -> tuple[Path | None, str]:
    """Locate the cleanest matching reference audio clip for a requested emotion.

    voicePrompt "builtin" means Chatterbox's own voice: never clone a sample lying in the folder.
    """
    if explicit_prompt == "builtin":
        return None, "built-in Chatterbox voice"
    if explicit_prompt:
        raw = Path(explicit_prompt)
        candidate = raw if raw.is_absolute() else BASE_DIR / raw
        if candidate.is_file():
            return candidate, f"explicit ({candidate.name})"

    if VOICES_DIR.is_dir():
        exact = find_voice_candidate(emotion, VOICES_DIR)
        if exact:
            return exact, f"voices/{exact.name}"
        for fallback_name in FALLBACK_VOICE_ORDER:
            fallback = find_voice_candidate(fallback_name, VOICES_DIR)
            if fallback:
                return fallback, f"fallback voices/{fallback.name}"

    legacy = find_voice_candidate("my_voice", VOICES_DIR) or find_voice_candidate("my_voice", BASE_DIR)
    if legacy:
        return legacy, f"legacy {legacy.name}"

    return None, "default Chatterbox voice"


def detect_speech_bounds(src_path: Path) -> tuple[float | None, float | None, float]:
    """Inspect total duration and leading/trailing silence edges via FFmpeg."""
    info = sf.info(str(src_path)) if src_path.suffix.lower() == ".wav" else None
    duration = float(info.duration) if info else 0.0

    proc = subprocess.run(
        [
            "ffmpeg",
            "-hide_banner",
            "-i",
            str(src_path),
            "-af",
            "silencedetect=noise=-38dB:d=0.15",
            "-f",
            "null",
            "-",
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    stderr = proc.stderr or ""
    if duration <= 0.0:
        m_dur = re.search(r"Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)", stderr)
        if m_dur:
            h, m, s = int(m_dur.group(1)), int(m_dur.group(2)), float(m_dur.group(3))
            duration = h * 3600 + m * 60 + s

    starts = [float(x) for x in re.findall(r"silence_start:\s*([0-9.]+)", stderr)]
    ends = [float(x) for x in re.findall(r"silence_end:\s*([0-9.]+)", stderr)]

    trim_start: float | None = None
    if starts and ends and starts[0] <= 0.12 and ends[0] > 0.05:
        trim_start = max(0.0, ends[0] - 0.03)

    trim_end: float | None = None
    if starts and duration > 0.0:
        last_start = starts[-1]
        last_end = ends[-1] if len(ends) >= len(starts) else duration
        if last_end >= duration - 0.12 and last_start > (trim_start or 0.0) + 1.2:
            trim_end = min(duration, last_start + 0.06)

    if trim_start is not None and trim_end is not None and (trim_end - trim_start) < 1.2:
        return None, None, duration
    if trim_start is not None and duration > 0.0 and (duration - trim_start) < 1.2:
        return None, None, duration

    return trim_start, trim_end, duration


def prepare_reference_prompt(src_path: Path) -> tuple[Path, str]:
    """Convert, silence-trim, rumble-filter, and -16 LUFS normalize a prompt clip once."""
    src_hash = file_sha256(src_path)
    PREPARED_VOICES_DIR.mkdir(parents=True, exist_ok=True)
    cached_wav = PREPARED_VOICES_DIR / f"{src_path.stem}-{src_hash[:12]}.wav"
    if cached_wav.is_file():
        return cached_wav, src_hash

    trim_start, trim_end, _ = detect_speech_bounds(src_path)
    cmd = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"]
    if trim_start is not None and trim_start > 0.0:
        cmd.extend(["-ss", f"{trim_start:.3f}"])
    if trim_end is not None and trim_end > 0.0:
        cmd.extend(["-to", f"{trim_end:.3f}"])
    cmd.extend(
        [
            "-i",
            str(src_path),
            "-af",
            "highpass=f=80,loudnorm=I=-16:TP=-1.5:LRA=11",
            "-ar",
            "24000",
            "-ac",
            "1",
            str(cached_wav),
        ]
    )
    proc = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if proc.returncode != 0 or not cached_wav.is_file():
        raise RuntimeError(
            f"FFmpeg reference preprocessing failed for {src_path.name}: {proc.stderr.strip()}"
        )
    return cached_wav, src_hash


def resolve_tail_padding(scene: dict[str, Any], pacing: str) -> float:
    explicit = scene.get("pauseAfterSec")
    if isinstance(explicit, (int, float)) and explicit >= 0:
        return float(explicit)
    if scene.get("type") == "beats" and pacing == "fast":
        return 0.04
    return PACING_TAIL_SECONDS.get(pacing, PACING_TAIL_SECONDS["balanced"])


def load_cache() -> dict[str, Any]:
    if not CACHE_JSON.is_file():
        return {}
    try:
        with CACHE_JSON.open("r", encoding="utf-8") as f:
            data = json.load(f)
            return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def save_cache(cache: dict[str, Any]) -> None:
    CACHE_JSON.parent.mkdir(parents=True, exist_ok=True)
    with CACHE_JSON.open("w", encoding="utf-8") as f:
        json.dump(cache, f, indent=2, ensure_ascii=False)
        f.write("\n")


def resolve_tts_backend(
    cli_tts: str, root_data: dict[str, Any], raw_scenes: list[dict[str, Any]]
) -> str:
    """Resolve the active TTS engine ('kokoro', 'chatterbox', or 'qwen3') cleanly."""
    if cli_tts in ("kokoro", "chatterbox", "qwen3"):
        return cli_tts
    script_tts = str(root_data.get("tts", "auto")).strip().lower() or "auto"
    if script_tts in ("kokoro", "chatterbox", "qwen3"):
        return script_tts
    speaker_hint = str(root_data.get("voiceSpeaker", "")).strip().lower()
    if speaker_hint.startswith(("af_", "am_", "bf_", "bm_")):
        return "kokoro"
    if any(isinstance(s, dict) and str(s.get("instruct", "")).strip() for s in raw_scenes):
        return "qwen3"
    # Voice cloning only when it is installed and there is a voice to clone; otherwise the bundled Kokoro voice.
    if importlib.util.find_spec("chatterbox") is not None and (
        find_voice_candidate("my_voice", VOICES_DIR) or find_voice_candidate("my_voice", BASE_DIR)
    ):
        return "chatterbox"
    return "kokoro"


def compute_scene_cache_key(
    say_text: str,
    tts_backend: str,
    emotion: str,
    voice_sig: str,
    control_sig: Any,
    align_enabled: bool,
) -> str:
    payload = {
        "say": say_text,
        "tts": tts_backend,
        "emotion": emotion,
        "voice_sig": voice_sig,
        "control": control_sig,
        "chunking": CHUNKING_VERSION,
        "mastering": MASTERING_VERSION,
        "align": ALIGN_VERSION if align_enabled else "none",
    }
    raw = json.dumps(payload, sort_keys=True, ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    input_path = Path(args.script)
    if not input_path.is_absolute():
        input_path = BASE_DIR / input_path
    resolved_path = Path(args.resolved_out)
    if not resolved_path.is_absolute():
        resolved_path = BASE_DIR / resolved_path

    root_data, raw_scenes = load_video_script(input_path)
    if not raw_scenes:
        raise ValueError(f"{input_path.name} contains no scenes.")

    if args.scene is not None and not (1 <= args.scene <= len(raw_scenes)):
        raise ValueError(f"--scene {args.scene} out of range (1..{len(raw_scenes)}).")

    pacing = str(root_data.get("pacing", "balanced")).strip() or "balanced"
    default_emotion = str(root_data.get("emotion", DEFAULT_EMOTION)).strip() or DEFAULT_EMOTION
    tts_backend = resolve_tts_backend(args.tts, root_data, raw_scenes)
    fallback_spk = DEFAULT_KOKORO_VOICE if tts_backend == "kokoro" else DEFAULT_QWEN_SPEAKER
    default_speaker = str(
        args.speaker or root_data.get("voiceSpeaker") or fallback_spk
    ).strip()

    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    ensure_sfx_pack()
    ensure_music_pack()
    cache = load_cache()

    prompt_cache: dict[str, tuple[Path | None, str, str]] = {}
    plan: list[dict[str, Any]] = []

    for idx, scene in enumerate(raw_scenes, start=1):
        if not isinstance(scene, dict):
            raise ValueError(f"Scene {idx} must be a JSON object.")

        say_text = str(scene.get("say", "")).strip()
        if not say_text:
            raise ValueError(f"Scene {idx} is missing a non-empty 'say' field.")
        # What the engine reads (pronunciations applied); the key follows it, so unchanged lines keep their cache.
        tts_say = tts_text(say_text, root_data.get("pronounce"), tts_backend)

        emotion = str(scene.get("emotion", default_emotion)).strip() or DEFAULT_EMOTION
        if emotion not in EMOTION_PROFILES:
            print(f"WARNING: Unknown emotion '{emotion}' on scene {idx}; using '{DEFAULT_EMOTION}'.")
            emotion = DEFAULT_EMOTION
        params = EMOTION_PROFILES[emotion]

        speed = float(
            scene.get("voiceSpeed")
            or root_data.get("voiceSpeed")
            or EMOTION_KOKORO_SPEED.get(emotion, 1.08)
        )

        if tts_backend == "kokoro":
            raw_spk = str(scene.get("speaker") or default_speaker).strip()
            speaker = (
                raw_spk
                if raw_spk.lower().startswith(("af_", "am_", "bf_", "bm_", "ef_", "em_", "ff_", "hf_", "hm_", "if_", "im_", "jf_", "jm_", "pf_", "pm_", "zf_", "zm_"))
                else DEFAULT_KOKORO_VOICE
            )
            instruct = ""
            prepared_wav = None
            prompt_label = f"{speaker} (Kokoro-82M)"
            cache_key = compute_scene_cache_key(
                tts_say,
                tts_backend,
                emotion,
                f"kokoro-v1:{speaker}",
                {"speed": round(speed, 3)},
                align_enabled=not args.no_align,
            )
        elif tts_backend == "qwen3":
            speaker = str(scene.get("speaker") or default_speaker).strip() or DEFAULT_QWEN_SPEAKER
            instruct = (
                str(scene.get("instruct", "")).strip()
                or EMOTION_INSTRUCTS.get(emotion, EMOTION_INSTRUCTS[DEFAULT_EMOTION])
            )
            prepared_wav = None
            prompt_label = f"{speaker} ({args.qwen_model.split('/')[-1]})"
            takes = int(args.takes or scene.get("voiceTakes") or root_data.get("voiceTakes") or 1)
            stress = [str(w).strip() for w in scene.get("stress") or [] if str(w).strip()]
            # Single-take lines without stress targets keep the old key, so their cache survives.
            control: Any = (
                instruct if takes == 1 and not stress
                else {"instruct": instruct, "takes": takes, "stress": stress,
                      "seed": TAKE_SEED_BASE, "pick": TAKE_PICK_VERSION}
            )
            cache_key = compute_scene_cache_key(
                tts_say,
                tts_backend,
                emotion,
                f"{args.qwen_model}:{speaker}",
                control,
                align_enabled=not args.no_align,
            )
        else:
            speaker = ""
            instruct = ""
            explicit_prompt = scene.get("voicePrompt") or root_data.get("voicePrompt")
            prompt_lookup_key = f"{emotion}|{explicit_prompt or ''}"
            if prompt_lookup_key not in prompt_cache:
                raw_prompt, label = resolve_voice_prompt(emotion, explicit_prompt)
                if raw_prompt is not None and not args.dry_run:
                    prepared_wav, ref_hash = prepare_reference_prompt(raw_prompt)
                    prompt_cache[prompt_lookup_key] = (prepared_wav, ref_hash, label)
                elif raw_prompt is not None:
                    prompt_cache[prompt_lookup_key] = (raw_prompt, file_sha256(raw_prompt), label)
                else:
                    prompt_cache[prompt_lookup_key] = (None, "builtin-default", label)

            prepared_wav, ref_hash, prompt_label = prompt_cache[prompt_lookup_key]
            if prepared_wav is None:
                # The built-in voice slurs words above ~0.6 exaggeration (A/B 2026-12-07: 88/90 words
                # heard at 0.5, 83/90 at 0.8), so keep its delivery expressive but clear.
                params = {**params, "exaggeration": min(float(params["exaggeration"]), 0.6)}
            cache_key = compute_scene_cache_key(
                tts_say,
                tts_backend,
                emotion,
                ref_hash,
                params,
                align_enabled=not args.no_align,
            )

        filename = f"scene-{idx:02d}.wav"
        out_wav = AUDIO_DIR / filename
        cached_entry = cache.get(filename)
        can_reuse = (
            not args.force
            and out_wav.is_file()
            and isinstance(cached_entry, dict)
            and cached_entry.get("hash") == cache_key
        )
        if args.scene is not None and idx != args.scene:
            # Partial regen: skip unrelated scenes whenever an audio file already exists
            needs_tts = not out_wav.is_file()
        else:
            needs_tts = not can_reuse

        plan.append(
            {
                "idx": idx,
                "scene": scene,
                "say": say_text,
                "tts_say": tts_say,
                "emotion": emotion,
                "speaker": speaker,
                "speed": speed,
                "instruct": instruct,
                "takes": takes if tts_backend == "qwen3" else 1,
                "stress": stress if tts_backend == "qwen3" else [],
                "params": params,
                "prepared_wav": prepared_wav,
                "prompt_label": prompt_label,
                "filename": filename,
                "out_wav": out_wav,
                "cache_key": cache_key,
                "cached_entry": cached_entry,
                "needs_tts": needs_tts,
            }
        )

    dirty_items = [item for item in plan if item["needs_tts"]]
    if args.dry_run:
        prepare_scenes_clips([item["scene"] for item in plan], script_dir=input_path.parent, dry_run=True)
        print(f"Script: {input_path.name} ({len(plan)} scenes, pacing='{pacing}', tts='{tts_backend}')")
        for item in plan:
            state = "SYNTH" if item["needs_tts"] else "CACHE"
            extra = (
                f" | instruct={item['instruct']!r}"
                if tts_backend == "qwen3"
                else (f" | speed={item['speed']:.2f}" if tts_backend == "kokoro" else "")
            )
            print(
                f"  [{item['idx']:02d}] {state:<5} emotion={item['emotion']:<8} "
                f"ref={item['prompt_label']} | {item['say']!r}{extra}"
            )
        return 0

    if dirty_items:
        device = pick_device()
        if tts_backend == "qwen3" and device != "cuda":
            print(
                f"ERROR: the qwen3 voice needs an NVIDIA card (CUDA); this run uses {device}"
                " (STUDIO_TORCH_DEVICE can force it). Use --tts kokoro or chatterbox.",
                file=sys.stderr,
            )
            return 1
        if tts_backend == "chatterbox" and device == "cpu":
            print("Chatterbox on the processor: expect a few minutes per scene. Kokoro is much faster.")
        if device == "cuda":
            print(f"Using CUDA device: {torch.cuda.get_device_name(0)}")
        else:
            print(f"Using device: {device}")
        if tts_backend == "kokoro":
            _synthesize_with_kokoro(dirty_items, len(plan))
        elif tts_backend == "qwen3":
            _synthesize_with_qwen3(dirty_items, len(plan), args.qwen_model)
            _pick_best_takes([it for it in dirty_items if it.get("take_files")])
        else:
            _synthesize_with_chatterbox(dirty_items, len(plan))
    else:
        print(f"All {len(plan)} scenes matched SHA-256 audio cache; skipping TTS.")

    # Remove stale scene WAVs beyond active script length (full builds only)
    if args.scene is None:
        valid_names = {item["filename"] for item in plan}
        for stale_file in AUDIO_DIR.glob("scene-*.wav"):
            if stale_file.name not in valid_names:
                stale_file.unlink()
                cache.pop(stale_file.name, None)

    # Resolve final durations & collect word-alignment targets
    align_targets: list[tuple[int, Path, str, float]] = []
    for item in plan:
        filename = item["filename"]
        out_wav = item["out_wav"]
        duration = float(item.get("duration") or sf.info(str(out_wav)).duration)
        item["duration"] = duration

        if not args.no_align:
            cached = item["cached_entry"]
            is_unrelated_partial = args.scene is not None and item["idx"] != args.scene
            has_cached_timings = (
                not item["needs_tts"]
                and isinstance(cached, dict)
                and (is_unrelated_partial or cached.get("hash") == item["cache_key"])
                and "wordTimings" in cached
            )
            if has_cached_timings:
                item["wordTimings"] = cached["wordTimings"]
            else:
                align_targets.append((item["idx"], out_wav, item["say"], duration))

    if align_targets:
        aligned_map = align_scenes_words(align_targets)
        for item in plan:
            if item["idx"] in aligned_map:
                item["wordTimings"] = aligned_map[item["idx"]]

    resolved_scenes: list[dict[str, Any]] = []
    for item in plan:
        scene = item["scene"]
        filename = item["filename"]
        duration = float(item["duration"])
        tail_pad = resolve_tail_padding(scene, pacing)
        seconds = round(duration + tail_pad, 3)

        resolved_scene = dict(scene)
        resolved_scene["audio"] = f"build/voice/{filename}"
        resolved_scene["audioDuration"] = round(duration, 3)
        resolved_scene["seconds"] = seconds
        if item.get("wordTimings"):
            resolved_scene["wordTimings"] = item["wordTimings"]
        resolved_scenes.append(resolved_scene)

        # --scene N leaves the other scenes' audio alone: a line edited since keeps its old key, or the next full
        # build would take the old audio for the new line.
        cached = item["cached_entry"] if isinstance(item["cached_entry"], dict) else {}
        cache[filename] = {
            "hash": item["cache_key"] if item["needs_tts"] else cached.get("hash"),
            "audio": f"build/voice/{filename}",
            "audioDuration": round(duration, 3),
            "wordTimings": item.get("wordTimings"),
        }
        if item.get("take_pick"):
            cache[filename]["takePick"] = item["take_pick"]
        elif isinstance(item["cached_entry"], dict) and not item["needs_tts"]                 and item["cached_entry"].get("takePick"):
            cache[filename]["takePick"] = item["cached_entry"]["takePick"]

    place_scenes(  # lines that land on the evidence's peak (studio story formats)
        resolved_scenes,
        lambda src: media_seconds(str(find_local_media_path(src, input_path.parent))) or float("inf"),
    )
    cap_scenes(resolved_scenes)  # before continue_clips: the end card's frame follows the final lengths
    continue_clips(resolved_scenes)
    prepare_scenes_clips(resolved_scenes, script_dir=input_path.parent, dry_run=False)
    save_cache(cache)

    resolved_payload = dict(root_data)
    resolved_payload["scenes"] = resolved_scenes

    resolved_path.parent.mkdir(parents=True, exist_ok=True)
    with resolved_path.open("w", encoding="utf-8") as f:
        json.dump(resolved_payload, f, indent=2, ensure_ascii=False)
        f.write("\n")

    total_seconds = sum(s["seconds"] for s in resolved_scenes)
    try:
        display_resolved = resolved_path.relative_to(BASE_DIR)
    except ValueError:
        display_resolved = resolved_path
    print(f"Wrote {display_resolved} (total {total_seconds:.2f}s, pacing={pacing})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
