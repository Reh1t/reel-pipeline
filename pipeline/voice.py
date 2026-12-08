#!/usr/bin/env python3
"""Generate mastered multi-emotion TTS audio, word timings, SFX, and resolved script timings."""

from __future__ import annotations

import argparse
import difflib
import gc
import hashlib
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
os.environ.setdefault("HF_HUB_DISABLE_XET", "1")
os.environ.setdefault("HF_HUB_DOWNLOAD_TIMEOUT", "120")
if importlib.util.find_spec("hf_transfer") is not None:
    os.environ.setdefault("HF_HUB_ENABLE_HF_TRANSFER", "1")

import numpy as np
import soundfile as sf
import torch
import torchaudio

from clips import prepare_scenes_clips
from sfx import ensure_music_pack, ensure_sfx_pack

BASE_DIR = Path(__file__).resolve().parents[1]  # repo root (this file lives in pipeline/)
DEFAULT_INPUT_JSON = BASE_DIR / "video.json"
DEFAULT_RESOLVED_JSON = BASE_DIR / "public" / "build" / "video.resolved.json"
VOICES_DIR = BASE_DIR / "voices"
PREPARED_VOICES_DIR = VOICES_DIR / ".prepared"
AUDIO_DIR = BASE_DIR / "public" / "build" / "voice"  # this video's voice lines (never published)
CACHE_JSON = AUDIO_DIR / ".cache.json"
# Multi-take qwen3 lines: every take + its scores, for listening to the runners-up.
# Kept out of public/ so takes are not copied into every Remotion bundle.
TAKES_DIR = BASE_DIR / "out" / "voice-takes"
WHISPER_PY = BASE_DIR / ".venv-whisper" / "Scripts" / "python.exe"
TAKE_SEED_BASE = 1000
TAKE_PICK_VERSION = "pick-v1"  # bump when scripts/qa/prosody.py scoring changes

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
DEFAULT_KOKORO_VOICE = "af_heart"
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

    legacy = find_voice_candidate("my_voice", BASE_DIR)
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


def split_speech_chunks(text: str, max_chars: int = 210) -> list[str]:
    """Split long narration cleanly at sentence/clause boundaries under token limits."""
    cleaned = re.sub(r"\s+", " ", text).strip()
    if len(cleaned) <= max_chars:
        return [cleaned]

    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", cleaned) if s.strip()]
    chunks: list[str] = []
    current = ""

    for sentence in sentences:
        if len(sentence) > 240:
            clauses = [c.strip() for c in re.split(r"(?<=[,;:])\s+", sentence) if c.strip()]
        else:
            clauses = [sentence]

        for clause in clauses:
            if not current:
                current = clause
            elif len(current) + 1 + len(clause) <= max_chars:
                current = f"{current} {clause}"
            else:
                chunks.append(current)
                current = clause

    if current:
        chunks.append(current)

    return chunks or [cleaned]


def concat_with_crossfade(chunks: list[np.ndarray], sr: int, gap_sec: float = 0.08) -> np.ndarray:
    """Stitch synthesized audio chunks cleanly with brief breath gap and cosine fade edges."""
    if len(chunks) == 1:
        return chunks[0]

    fade_len = min(int(sr * 0.015), 480)
    gap = np.zeros(int(sr * gap_sec), dtype=np.float32)
    pieces: list[np.ndarray] = []

    for idx, raw in enumerate(chunks):
        seg = raw.astype(np.float32).copy()
        if len(seg) > fade_len * 2:
            ramp = np.linspace(0.0, 1.0, fade_len, dtype=np.float32)
            seg[:fade_len] *= ramp
            seg[-fade_len:] *= ramp[::-1]
        pieces.append(seg)
        if idx < len(chunks) - 1:
            pieces.append(gap)

    return np.concatenate(pieces)


def master_scene_wav(raw_wav: Path, final_wav: Path) -> float:
    """Trim dead outer air, apply warm close-mic broadcast compression & EQ, and normalize to -16 LUFS."""
    af_chain = (
        "silenceremove=start_periods=1:start_silence=0.02:start_threshold=-48dB,"
        "areverse,"
        "silenceremove=start_periods=1:start_silence=0.04:start_threshold=-48dB,"
        "areverse,"
        "highpass=f=80,"
        "acompressor=threshold=-20dB:ratio=2.8:attack=10:release=140:makeup=2.4,"
        "equalizer=f=175:t=q:w=1.2:g=1.4,"
        "equalizer=f=310:t=q:w=1.4:g=-2.2,"
        "equalizer=f=4400:t=q:w=1.3:g=1.8,"
        "equalizer=f=6600:t=q:w=2.0:g=-1.2,"
        "equalizer=f=11000:t=q:w=1.5:g=1.6,"
        "loudnorm=I=-16:TP=-1.2:LRA=8"
    )
    proc = subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-hide_banner",
            "-loglevel",
            "error",
            "-i",
            str(raw_wav),
            "-af",
            af_chain,
            "-ar",
            "48000",
            "-ac",
            "1",
            "-c:a",
            "pcm_s16le",
            str(final_wav),
        ],
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0 or not final_wav.is_file():
        raise RuntimeError(f"FFmpeg mastering failed on {final_wav.name}: {proc.stderr.strip()}")
    return float(sf.info(str(final_wav)).duration)


def normalize_token(word: str) -> str:
    return re.sub(r"[^a-z0-9]", "", word.lower())


def map_whisper_to_say_tokens(
    say_text: str,
    whisper_words: list[tuple[str, float, float]],
    audio_duration: float,
) -> list[dict[str, Any]] | None:
    """Anchor original script words cleanly to Whisper spoken timestamps without altering text."""
    raw_words = [w for w in say_text.strip().split() if w]
_ONES_WORDS = (
    "ZERO", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE",
    "TEN", "ELEVEN", "TWELVE", "THIRTEEN", "FOURTEEN", "FIFTEEN", "SIXTEEN",
    "SEVENTEEN", "EIGHTEEN", "NINETEEN",
)
_TENS_WORDS = ("", "", "TWENTY", "THIRTY", "FORTY", "FIFTY", "SIXTY", "SEVENTY", "EIGHTY", "NINETY")


def _int_to_asr_words(n: int) -> str:
    """Convert small integers (0..9999) into uppercase English words for CTC alignment."""
    if n < 0:
        return ""
    if n < 20:
        return _ONES_WORDS[n]
    if n < 100:
        ten, rem = divmod(n, 10)
        return _TENS_WORDS[ten] if rem == 0 else f"{_TENS_WORDS[ten]} {_ONES_WORDS[rem]}"
    if n < 1000:
        hun, rem = divmod(n, 100)
        head = f"{_ONES_WORDS[hun]} HUNDRED"
        return head if rem == 0 else f"{head} {_int_to_asr_words(rem)}"
    if n < 10000:
        thou, rem = divmod(n, 1000)
        head = f"{_ONES_WORDS[thou]} THOUSAND"
        return head if rem == 0 else f"{head} {_int_to_asr_words(rem)}"
    return " ".join(_ONES_WORDS[int(d)] for d in str(n))


def _word_to_asr_chars(raw_word: str) -> str:
    """Normalize a raw word (including digits/symbols like $0, 14, 100%) to A-Z/' tokens."""
    expanded = raw_word.upper()
    expanded = expanded.replace("%", " PERCENT ")
    expanded = expanded.replace("$", " DOLLAR ")
    expanded = re.sub(
        r"\d+",
        lambda m: f" {_int_to_asr_words(int(m.group(0)))} ",
        expanded,
    )
    return re.sub(r"[^A-Z']", "", expanded)


def _fill_and_clamp_anchors(
    raw_words: list[str],
    anchors: list[tuple[float, float] | None],
    audio_duration: float,
) -> list[dict[str, Any]]:
    """Interpolate any missing token spans monotonically inside neighboring anchors."""
    say_norms = [normalize_token(w) for w in raw_words]
    result: list[dict[str, Any]] = []
    idx = 0
    while idx < len(raw_words):
        if anchors[idx] is not None:
            s_t, e_t = anchors[idx]  # type: ignore[misc]
            result.append({"word": raw_words[idx], "start": s_t, "end": e_t})
            idx += 1
            continue

        run_end = idx
        while run_end < len(raw_words) and anchors[run_end] is None:
            run_end += 1
        prev_end = result[-1]["end"] if result else 0.0
        next_start = (
            anchors[run_end][0]
            if run_end < len(raw_words) and anchors[run_end]
            else audio_duration
        )  # type: ignore[index]
        span = max(0.05 * (run_end - idx), next_start - prev_end)
        weights = [max(1, len(say_norms[k])) for k in range(idx, run_end)]
        total_w = sum(weights)
        cursor = prev_end
        for k, weight in zip(range(idx, run_end), weights):
            share = (weight / total_w) * span
            result.append({"word": raw_words[k], "start": cursor, "end": cursor + share})
            cursor += share
        idx = run_end

    # Clamp and keep strictly non-decreasing
    last_t = 0.0
    for item in result:
        s_t = min(max(last_t, float(item["start"])), max(0.0, audio_duration - 0.04))
        e_t = min(audio_duration, max(s_t + 0.04, float(item["end"])))
        item["start"] = round(s_t, 3)
        item["end"] = round(e_t, 3)
        last_t = item["start"]

    return result


def map_whisper_to_say_tokens(
    say_text: str,
    whisper_words: list[tuple[str, float, float]],
    audio_duration: float,
) -> list[dict[str, Any]] | None:
    """Align Whisper word timestamps back onto exact `say` words without altering caption text."""
    raw_words = [w for w in say_text.split() if w]
    if not raw_words or not whisper_words:
        return None

    say_norms = [normalize_token(w) for w in raw_words]
    wh_norms = [normalize_token(w) for w, _, _ in whisper_words]
    matcher = difflib.SequenceMatcher(None, say_norms, wh_norms, autojunk=False)

    anchors: list[tuple[float, float] | None] = [None] * len(raw_words)
    for tag, i1, i2, j1, j2 in matcher.get_opcodes():
        if tag == "equal":
            for offset in range(i2 - i1):
                _, ws, we = whisper_words[j1 + offset]
                anchors[i1 + offset] = (float(ws), float(we))
        elif tag == "replace" and (i2 - i1) > 0 and (j2 - j1) > 0:
            span_start = float(whisper_words[j1][1])
            span_end = float(whisper_words[j2 - 1][2])
            weights = [max(1, len(say_norms[k])) for k in range(i1, i2)]
            total_w = sum(weights)
            cursor = span_start
            span = max(0.04 * (i2 - i1), span_end - span_start)
            for idx_k, w_weight in zip(range(i1, i2), weights):
                share = (w_weight / total_w) * span
                anchors[idx_k] = (cursor, cursor + share)
                cursor += share

    matched_count = sum(1 for a in anchors if a is not None)
    if matched_count < max(1, int(len(raw_words) * 0.4)):
        return None

    return _fill_and_clamp_anchors(raw_words, anchors, audio_duration)


def _align_with_wav2vec2(
    targets: list[tuple[int, Path, str, float]],
) -> dict[int, list[dict[str, Any]] | None]:
    """Run torchaudio WAV2VEC2_ASR_BASE_960H CTC forced alignment sequentially after TTS."""
    aligned: dict[int, list[dict[str, Any]] | None] = {}
    if not targets:
        return aligned

    model: Any = None
    try:
        bundle = torchaudio.pipelines.WAV2VEC2_ASR_BASE_960H
        device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        model = bundle.get_model().to(device).eval()
        labels = bundle.get_labels()
        dict_map = {c: i for i, c in enumerate(labels)}
    except Exception as exc:
        print(f"NOTE: torchaudio wav2vec2 aligner unavailable ({exc}).")
        return aligned

    print(
        f"Running word-level forced alignment (wav2vec2 {device.type}) "
        f"for {len(targets)} scene(s)..."
    )
    for idx, wav_path, say_text, audio_duration in targets:
        try:
            raw_words = [w for w in say_text.split() if w]
            if not raw_words:
                aligned[idx] = None
                continue

            wav_np, sr = sf.read(str(wav_path), dtype="float32")
            if wav_np.ndim > 1:
                wav_np = wav_np.mean(axis=1)
            waveform = torch.from_numpy(wav_np).unsqueeze(0)
            if sr != bundle.sample_rate:
                waveform = torchaudio.functional.resample(waveform, sr, bundle.sample_rate)

            tokens: list[int] = []
            word_slices: list[tuple[int, int]] = []
            for raw_w in raw_words:
                s_idx = len(tokens)
                for ch in _word_to_asr_chars(raw_w):
                    if ch in dict_map:
                        tokens.append(dict_map[ch])
                word_slices.append((s_idx, len(tokens)))

            if not tokens:
                aligned[idx] = None
                continue

            with torch.inference_mode():
                emission, _ = model(waveform.to(device))
                if emission.size(1) < len(tokens):
                    aligned[idx] = None
                    continue
                log_probs = torch.log_softmax(emission, dim=-1)
                target_tensor = torch.tensor([tokens], dtype=torch.int32, device=device)
                aligned_tokens, scores = torchaudio.functional.forced_align(
                    log_probs, target_tensor, blank=0
                )

            token_spans = torchaudio.functional.merge_tokens(aligned_tokens[0], scores[0])
            if len(token_spans) != len(tokens):
                aligned[idx] = None
                continue

            ratio = (waveform.size(1) / bundle.sample_rate) / emission.size(1)
            anchors: list[tuple[float, float] | None] = []
            for s_idx, e_idx in word_slices:
                if e_idx > s_idx:
                    anchors.append(
                        (token_spans[s_idx].start * ratio, token_spans[e_idx - 1].end * ratio)
                    )
                else:
                    anchors.append(None)

            aligned[idx] = _fill_and_clamp_anchors(raw_words, anchors, audio_duration)
        except Exception as exc:
            print(f"WARNING: wav2vec2 alignment skipped on scene {idx}: {exc}")
            aligned[idx] = None

    del model
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
    return aligned


def _align_with_faster_whisper(
    targets: list[tuple[int, Path, str, float]],
) -> dict[int, list[dict[str, Any]] | None]:
    """Optional faster-whisper fallback if wav2vec2 is unavailable offline."""
    if not targets:
        return {}

    try:
        from faster_whisper import WhisperModel
    except ImportError:
        return {}

    model: Any = None
    backend_label = "CPU int8"
    try:
        try:
            model = WhisperModel("base.en", device="cpu", compute_type="int8")
        except Exception:
            if torch.cuda.is_available():
                model = WhisperModel("base.en", device="cuda", compute_type="float16")
                backend_label = "CUDA float16"
    except Exception as exc:
        print(f"WARNING: Could not initialize faster-whisper fallback ({exc}); skipping.")
        return {}

    if model is None:
        return {}

    print(f"Running faster-whisper fallback alignment ({backend_label}) for {len(targets)} scene(s)...")
    aligned: dict[int, list[dict[str, Any]] | None] = {}
    for idx, wav_path, say_text, audio_duration in targets:
        try:
            segments, _ = model.transcribe(
                str(wav_path),
                language="en",
                word_timestamps=True,
                vad_filter=False,
            )
            wh_words: list[tuple[str, float, float]] = []
            for seg in segments:
                for w in getattr(seg, "words", None) or []:
                    if w.word and w.word.strip():
                        wh_words.append((w.word.strip(), float(w.start), float(w.end)))
            aligned[idx] = map_whisper_to_say_tokens(say_text, wh_words, audio_duration)
        except Exception as exc:
            print(f"WARNING: Alignment skipped on scene {idx}: {exc}")
            aligned[idx] = None

    del model
    gc.collect()
    return aligned


def align_scenes_words(
    targets: list[tuple[int, Path, str, float]],
) -> dict[int, list[dict[str, Any]] | None]:
    """Run word-level forced alignment sequentially after TTS VRAM is released."""
    if not targets:
        return {}

    aligned = _align_with_wav2vec2(targets)
    missing = [t for t in targets if not aligned.get(t[0])]
    if missing:
        fallback = _align_with_faster_whisper(missing)
        for idx, words in fallback.items():
            if words:
                aligned[idx] = words
    return aligned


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
    if importlib.util.find_spec("chatterbox") is not None and find_voice_candidate("my_voice", BASE_DIR):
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


def _synthesize_with_chatterbox(dirty_items: list[dict[str, Any]], total_count: int) -> None:
    from chatterbox.tts import ChatterboxTTS

    print(f"Loading ChatterboxTTS once for {len(dirty_items)} dirty scene(s)...")
    tts_model = ChatterboxTTS.from_pretrained(device="cuda")
    active_cond_state: tuple[str | None, float] | None = None
    try:
        for item in dirty_items:
            idx = item["idx"]
            prepared_wav: Path | None = item["prepared_wav"]
            params = item["params"]
            cond_key = (str(prepared_wav) if prepared_wav else None, float(params["exaggeration"]))

            if cond_key != active_cond_state:
                if prepared_wav is not None:
                    print(
                        f"Conditioning '{item['emotion']}' from {item['prompt_label']} "
                        f"(exag={params['exaggeration']}, cfg={params['cfg_weight']})"
                    )
                    tts_model.prepare_conditionals(
                        str(prepared_wav), exaggeration=float(params["exaggeration"])
                    )
                else:
                    print(
                        f"WARNING: No reference audio for '{item['emotion']}'. Using default Chatterbox voice."
                    )
                active_cond_state = cond_key

            chunks = split_speech_chunks(item["say"])
            print(
                f"[{idx}/{total_count}] Synthesizing {item['filename']} "
                f"(chatterbox:{item['emotion']}, {len(chunks)} chunk(s)): {item['say']!r}"
            )

            synth_arrays: list[np.ndarray] = []
            torch.manual_seed(TAKE_SEED_BASE + idx)  # same line, same take on every rebuild
            for chunk in chunks:
                wav_tensor = tts_model.generate(
                    chunk,
                    exaggeration=float(params["exaggeration"]),
                    cfg_weight=float(params["cfg_weight"]),
                    temperature=float(params["temperature"]),
                )
                arr = wav_tensor.squeeze(0).detach().cpu().numpy().astype(np.float32)
                synth_arrays.append(np.clip(arr, -1.0, 1.0))

            merged = concat_with_crossfade(synth_arrays, tts_model.sr)
            tmp_wav = AUDIO_DIR / f".tmp-{item['filename']}"
            sf.write(str(tmp_wav), merged, tts_model.sr, subtype="PCM_16")
            duration = master_scene_wav(tmp_wav, item["out_wav"])
            tmp_wav.unlink(missing_ok=True)
            item["duration"] = duration
            print(f"    Mastered {item['filename']} ({duration:.2f}s @ -16 LUFS)")
    finally:
        # Release VRAM cleanly before optional forced alignment (<= 8 GB VRAM safety)
        del tts_model
        gc.collect()
        torch.cuda.empty_cache()


def _synthesize_with_qwen3(
    dirty_items: list[dict[str, Any]], total_count: int, model_id: str
) -> None:
    from qwen_tts import Qwen3TTSModel

    print(f"Loading {model_id} once (bf16, cuda) for {len(dirty_items)} dirty scene(s)...")
    tts_model = Qwen3TTSModel.from_pretrained(
        model_id,
        device_map="cuda:0",
        dtype=torch.bfloat16,
    )
    try:
        supported = {s.lower(): s for s in tts_model.get_supported_speakers()}
        for item in dirty_items:
            idx = item["idx"]
            speaker_raw = str(item["speaker"]).strip()
            speaker = supported.get(speaker_raw.lower())
            if speaker is None:
                valid = ", ".join(sorted(supported.values()))
                raise ValueError(
                    f"Unsupported Qwen3 speaker '{speaker_raw}' on scene {idx}. Choose from: {valid}"
                )

            instruct = item["instruct"]
            chunks = split_speech_chunks(item["say"])
            print(
                f"[{idx}/{total_count}] Synthesizing {item['filename']} "
                f"(qwen3:{speaker}, {len(chunks)} chunk(s)): {item['say']!r}"
            )
            print(f"    instruct={instruct!r}")

            takes = int(item.get("takes") or 1)
            stress = item.get("stress") or []
            if stress:
                # Capitals are the one text cue Qwen3 partly follows for word stress (tested
                # 2026-12-05); the instruct only sets the overall mood. Display text is unchanged.
                chunks = [emphasize(c, stress) for c in chunks]
                print(f"    stress={stress} -> {' '.join(chunks)!r}")
            take_dir = TAKES_DIR / item["out_wav"].stem
            if takes > 1:
                take_dir.mkdir(parents=True, exist_ok=True)
                for old in take_dir.glob("t*.wav"):
                    old.unlink()
            item["take_files"] = []

            for t in range(takes):
                if takes > 1:
                    torch.manual_seed(TAKE_SEED_BASE + t)  # reproducible takes
                synth_arrays: list[np.ndarray] = []
                sr_out = 24000
                for chunk in chunks:
                    wavs, sr_out = tts_model.generate_custom_voice(
                        text=chunk,
                        speaker=speaker,
                        language="English",
                        instruct=instruct,
                    )
                    arr = wavs[0].astype(np.float32)
                    synth_arrays.append(np.clip(arr, -1.0, 1.0))

                # 0.25s breath gap between sentence chunks preserves natural pacing
                merged = concat_with_crossfade(synth_arrays, int(sr_out), gap_sec=0.25)
                tmp_wav = AUDIO_DIR / f".tmp-{item['filename']}"
                sf.write(str(tmp_wav), merged, int(sr_out), subtype="PCM_16")
                target = item["out_wav"] if takes == 1 else take_dir / f"t{t}.wav"
                duration = master_scene_wav(tmp_wav, target)
                tmp_wav.unlink(missing_ok=True)
                if takes == 1:
                    item["duration"] = duration
                    print(f"    Mastered {item['filename']} ({duration:.2f}s @ -16 LUFS)")
                else:
                    item["take_files"].append(target)
            if takes > 1:
                print(f"    {takes} takes mastered -> {take_dir.relative_to(BASE_DIR)}")
    finally:
        # Release Qwen3 VRAM cleanly before optional forced alignment (<= 8 GB VRAM safety)
        del tts_model
        gc.collect()
        torch.cuda.empty_cache()


def emphasize(text: str, words: list[str]) -> str:
    """Upper-case each stress word (whole words, case-insensitive) in the text sent to TTS."""
    for w in sorted(words, key=len, reverse=True):
        pat = r"(?<![\w'’])" + re.escape(w).replace("'", "['’]") + r"(?![\w'’])"
        text = re.sub(pat, lambda m: m.group(0).upper(), text, flags=re.IGNORECASE)
    return text


def _pick_best_takes(items: list[dict[str, Any]]) -> None:
    """Transcribe every take once (Whisper, CPU), score it, and copy the winner to the scene WAV.

    Score (scripts/qa/prosody.py): every scripted word heard first, then the 'stress' words
    ranking as the most prominent words of the line, then diction clarity.
    """
    if not items:
        return
    sys.path.insert(0, str(BASE_DIR / "scripts" / "qa"))
    from prosody import pick_best, score_take

    all_takes = [f for it in items for f in it["take_files"]]
    transcripts: dict[str, Any] = {}
    if WHISPER_PY.is_file():
        batch_json = TAKES_DIR / "_transcripts.json"
        print(f"Scoring {len(all_takes)} take(s) with Whisper (CPU)...")
        proc = subprocess.run(
            [str(WHISPER_PY), str(BASE_DIR / "scripts" / "qa" / "transcribe.py"),
             "--batch", str(batch_json), *[str(f) for f in all_takes]],
            capture_output=True, text=True, encoding="utf-8", errors="replace", check=False,
        )
        if proc.returncode == 0 and batch_json.is_file():
            transcripts = json.loads(batch_json.read_text(encoding="utf-8"))
            batch_json.unlink(missing_ok=True)
        else:
            print(f"WARNING: take transcription failed; keeping take 0.\n{proc.stderr[-600:]}")
    else:
        print(f"WARNING: {WHISPER_PY} missing (see requirements-whisper.txt); keeping take 0.")

    for it in items:
        files = it["take_files"]
        scores = []
        for f in files:
            tr = transcripts.get(str(f))
            sc = (score_take(f, tr, it["say"], it.get("stress") or []) if tr
                  else {"match": 0.0, "missing": [], "clarity": 0.0, "stress": None,
                        "stress_ranks": {}, "heard": ""})
            scores.append({"take": f.name, **sc})
        best = pick_best(scores) if transcripts else 0
        shutil.copyfile(files[best], it["out_wav"])
        it["duration"] = float(sf.info(str(it["out_wav"])).duration)
        it["take_pick"] = {"take": files[best].name, "of": len(files), **{
            k: scores[best][k] for k in ("match", "stress", "stress_ranks", "clarity")}}
        (files[0].parent / "report.json").write_text(
            json.dumps({"say": it["say"], "stress": it.get("stress") or [], "picked": files[best].name,
                        "takes": scores}, indent=1, ensure_ascii=False), encoding="utf-8")
        print(f"  {it['filename']}: picked {files[best].name} of {len(files)} | {it['say']!r}")
        for i, sc in enumerate(scores):
            mark = "*" if i == best else " "
            st = "  -  " if sc["stress"] is None else f"{sc['stress']:.2f}"
            print(f"    {mark} {sc['take']:6} words {sc['match']:.2f}  stress {st}  "
                  f"clarity {sc['clarity']:.2f}  ranks {sc['stress_ranks'] or ''}  heard {sc['heard']!r}")


def _synthesize_with_kokoro(dirty_items: list[dict[str, Any]], total_count: int) -> None:
    from kokoro import KPipeline

    print(f"Loading Kokoro-82M once for {len(dirty_items)} dirty scene(s)...")
    pipe = KPipeline(lang_code="a")
    try:
        for item in dirty_items:
            idx = item["idx"]
            voice = str(item["speaker"]).strip() or DEFAULT_KOKORO_VOICE
            speed = float(item["speed"])
            chunks = split_speech_chunks(item["say"])
            print(
                f"[{idx}/{total_count}] Synthesizing {item['filename']} "
                f"(kokoro:{voice}, speed={speed:.2f}, {len(chunks)} chunk(s)): {item['say']!r}"
            )

            synth_arrays: list[np.ndarray] = []
            for chunk in chunks:
                pieces = [audio for _, _, audio in pipe(chunk, voice=voice, speed=speed)]
                if pieces:
                    arr = np.concatenate(pieces).astype(np.float32)
                    synth_arrays.append(np.clip(arr, -1.0, 1.0))

            if not synth_arrays:
                raise RuntimeError(f"Kokoro produced empty audio on scene {idx}.")

            merged = concat_with_crossfade(synth_arrays, 24000)
            tmp_wav = AUDIO_DIR / f".tmp-{item['filename']}"
            sf.write(str(tmp_wav), merged, 24000, subtype="PCM_16")
            duration = master_scene_wav(tmp_wav, item["out_wav"])
            tmp_wav.unlink(missing_ok=True)
            item["duration"] = duration
            print(f"    Mastered {item['filename']} ({duration:.2f}s @ 48 kHz, -16 LUFS)")
    finally:
        del pipe
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()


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
                say_text,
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
                say_text,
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
                say_text,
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
        if tts_backend in ("chatterbox", "qwen3") and not torch.cuda.is_available():
            print(
                "ERROR: torch.cuda.is_available() is False. "
                "Install a CUDA-enabled PyTorch matching GPU pins.",
                file=sys.stderr,
            )
            return 1

        if torch.cuda.is_available():
            print(f"Using CUDA device: {torch.cuda.get_device_name(0)}")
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

        cache[filename] = {
            "hash": item["cache_key"],
            "audio": f"build/voice/{filename}",
            "audioDuration": round(duration, 3),
            "wordTimings": item.get("wordTimings"),
        }
        if item.get("take_pick"):
            cache[filename]["takePick"] = item["take_pick"]
        elif isinstance(item["cached_entry"], dict) and not item["needs_tts"]                 and item["cached_entry"].get("takePick"):
            cache[filename]["takePick"] = item["cached_entry"]["takePick"]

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
