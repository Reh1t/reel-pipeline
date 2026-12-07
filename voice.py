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

try:
    import torch
except ImportError:
    # CPU-only machines (and --dry-run) do not need torch at all: the
    # piper/kokoro backends and the faster-whisper alignment fallback run
    # without it. Code that needs torch checks for None first.
    torch = None  # type: ignore[assignment]

try:
    import torchaudio
except ImportError:
    torchaudio = None  # type: ignore[assignment]

from clips import prepare_scenes_clips
from sfx import ensure_music_pack, ensure_sfx_pack

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_INPUT_JSON = BASE_DIR / "video.json"
DEFAULT_RESOLVED_JSON = BASE_DIR / "public" / "video.resolved.json"
VOICES_DIR = BASE_DIR / "voices"
PREPARED_VOICES_DIR = VOICES_DIR / ".prepared"
AUDIO_DIR = BASE_DIR / "public" / "audio"
CACHE_JSON = AUDIO_DIR / ".cache.json"

AUDIO_EXTS = (".wav", ".m4a", ".ogg", ".opus", ".mp3", ".flac", ".aac")
FALLBACK_VOICE_ORDER = ("crisp", "story", "hyped", "suspense", "urgent")
MASTERING_VERSION = "lufs-16-v2"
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

TTS_BACKENDS = ("auto", "chatterbox", "qwen3", "piper", "kokoro")
CUDA_BACKENDS = ("chatterbox", "qwen3")
CPU_BACKENDS = ("piper", "kokoro")
DEFAULT_QWEN_MODEL = "Qwen/Qwen3-TTS-12Hz-1.7B-CustomVoice"
DEFAULT_QWEN_SPEAKER = "Serena"
DEFAULT_KOKORO_VOICE = "af_heart"
DEFAULT_KOKORO_MODEL = "kokoro-v1.0.int8.onnx"
DEFAULT_KOKORO_VOICES = "voices-v1.0.bin"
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
        description="Synthesize multi-emotion TTS audio (Chatterbox / Qwen3-TTS / Piper / Kokoro) and word timings."
    )
    parser.add_argument(
        "--script",
        default=str(DEFAULT_INPUT_JSON),
        help="Input video script JSON path (default: video.json).",
    )
    parser.add_argument(
        "--resolved-out",
        default=str(DEFAULT_RESOLVED_JSON),
        help="Output resolved JSON path (default: public/video.resolved.json).",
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
        help="TTS backend ('auto', 'chatterbox', 'qwen3', 'piper', or 'kokoro'; "
        "'auto' selects qwen3 when 'instruct' or script.tts is set, and falls "
        "back to a CPU backend when no CUDA device is available).",
    )
    parser.add_argument(
        "--tts-backend",
        dest="tts",
        choices=TTS_BACKENDS,
        default="auto",
        help="Alias for --tts.",
    )
    parser.add_argument(
        "--speaker",
        default=None,
        help="Default speaker name for Qwen3-TTS CustomVoice (e.g. Serena, Vivian, Ryan, Aiden).",
    )
    parser.add_argument(
        "--qwen-model",
        default=DEFAULT_QWEN_MODEL,
        help=f"HuggingFace model id for qwen3 backend (default: {DEFAULT_QWEN_MODEL}).",
    )
    parser.add_argument(
        "--piper-voice",
        default=None,
        help="Path to a Piper voice model (.onnx) for the piper backend. "
        "Falls back to $PIPER_VOICE, then the first .onnx under voices/.",
    )
    parser.add_argument(
        "--piper-speaker",
        type=int,
        default=None,
        help="Speaker id for multi-speaker Piper voices (default: the voice default).",
    )
    parser.add_argument(
        "--kokoro-model",
        default=None,
        help="Path to a Kokoro ONNX model for the kokoro backend. "
        "Falls back to $KOKORO_MODEL, then models/kokoro-v1.0.int8.onnx.",
    )
    parser.add_argument(
        "--kokoro-voices",
        default=None,
        help="Path to a Kokoro voices file for the kokoro backend. "
        "Falls back to $KOKORO_VOICES, then models/voices-v1.0.bin.",
    )
    parser.add_argument(
        "--kokoro-voice",
        default=DEFAULT_KOKORO_VOICE,
        help=f"Kokoro voice id for the kokoro backend (default: {DEFAULT_KOKORO_VOICE}).",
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
    """Locate the cleanest matching reference audio clip for a requested emotion."""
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
    """Trim dead outer air while keeping internal pauses intact, then normalize to -16 LUFS."""
    af_chain = (
        "silenceremove=start_periods=1:start_silence=0.02:start_threshold=-48dB,"
        "areverse,"
        "silenceremove=start_periods=1:start_silence=0.04:start_threshold=-48dB,"
        "areverse,"
        "loudnorm=I=-16:TP=-1.5:LRA=11"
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
            "24000",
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
    if torch is None or torchaudio is None:
        print("NOTE: torchaudio wav2vec2 aligner unavailable (torch not installed).")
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
            if _cuda_available():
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


def _cuda_available() -> bool:
    """True when torch is installed and a CUDA device is visible."""
    return torch is not None and bool(torch.cuda.is_available())


def _piper_available() -> bool:
    """True when the piper backend can run (piper-tts package or piper binary)."""
    return (
        importlib.util.find_spec("piper") is not None
        or shutil.which("piper") is not None
    )


def _kokoro_available() -> bool:
    """True when the kokoro backend can run (kokoro-onnx package installed)."""
    return importlib.util.find_spec("kokoro_onnx") is not None


def select_cpu_fallback_backend(
    requested: str,
    explicit: bool,
    cuda_available: bool,
    piper_available: bool,
    kokoro_available: bool,
) -> str | None:
    """Pick a CPU TTS backend when a CUDA backend cannot run.

    Only applies to an implicitly selected CUDA backend ('auto' resolving to
    chatterbox/qwen3): an explicit --tts chatterbox/qwen3 still fails loudly
    so a typo or a missing GPU is not silently papered over. Piper is
    preferred (fastest on CPU); Kokoro is the higher-quality fallback.
    """
    if requested not in CUDA_BACKENDS:
        return None
    if cuda_available or explicit:
        return None
    if piper_available:
        return "piper"
    if kokoro_available:
        return "kokoro"
    return None


def resolve_tts_backend(
    cli_tts: str, root_data: dict[str, Any], raw_scenes: list[dict[str, Any]]
) -> str:
    """Resolve the active TTS engine ('chatterbox', 'qwen3', 'piper', or 'kokoro')."""
    if cli_tts in ("chatterbox", "qwen3", "piper", "kokoro"):
        return cli_tts
    script_tts = str(root_data.get("tts", "auto")).strip().lower() or "auto"
    if script_tts in ("chatterbox", "qwen3", "piper", "kokoro"):
        return script_tts
    if any(isinstance(s, dict) and str(s.get("instruct", "")).strip() for s in raw_scenes):
        return "qwen3"
    return "chatterbox"


def resolve_piper_voice(cli_path: str | None, strict: bool = True) -> Path:
    """Locate the Piper voice model (.onnx) for the piper backend.

    Order: --piper-voice, $PIPER_VOICE, first .onnx under voices/. With
    strict=False (dry-run) a missing voice returns the requested path
    instead of raising, so planning works before a voice is downloaded.
    """
    candidates: list[Path] = []
    if cli_path:
        candidates.append(Path(cli_path))
    env_path = os.environ.get("PIPER_VOICE")
    if env_path:
        candidates.append(Path(env_path))
    for candidate in candidates:
        if candidate.is_file():
            return candidate
    voices_dir = BASE_DIR / "voices"
    if voices_dir.is_dir():
        found = sorted(voices_dir.glob("*.onnx"))
        if found:
            return found[0]
    if not strict:
        return candidates[0] if candidates else voices_dir / "voice.onnx"
    raise RuntimeError(
        "Piper backend needs a voice model (.onnx + .onnx.json). Download one "
        "from https://github.com/rhasspy/piper-voices/releases (e.g. "
        "en_US-lessac-medium) and either pass --piper-voice <path>, set "
        "$PIPER_VOICE, or drop the files under voices/."
    )


def resolve_kokoro_paths(
    cli_model: str | None, cli_voices: str | None, strict: bool = True
) -> tuple[Path, Path]:
    """Locate the Kokoro ONNX model and voices file for the kokoro backend.

    Order per file: CLI flag, env var ($KOKORO_MODEL / $KOKORO_VOICES), then
    models/ under the repo root. With strict=False (dry-run) missing files
    return their default paths instead of raising.
    """
    model = Path(
        cli_model
        or os.environ.get("KOKORO_MODEL")
        or str(BASE_DIR / "models" / DEFAULT_KOKORO_MODEL)
    )
    voices = Path(
        cli_voices
        or os.environ.get("KOKORO_VOICES")
        or str(BASE_DIR / "models" / DEFAULT_KOKORO_VOICES)
    )
    if strict:
        missing = [p for p in (model, voices) if not p.is_file()]
        if missing:
            raise RuntimeError(
                "Kokoro backend needs a model + voices file ("
                + ", ".join(str(p) for p in missing)
                + " missing). Download kokoro-v1.0.int8.onnx and voices-v1.0.bin "
                "from https://huggingface.co/hexgrad/Kokoro-82M and either pass "
                "--kokoro-model/--kokoro-voices, set $KOKORO_MODEL/$KOKORO_VOICES, "
                "or drop the files under models/."
            )
    return model, voices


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

            merged = concat_with_crossfade(synth_arrays, int(sr_out))
            tmp_wav = AUDIO_DIR / f".tmp-{item['filename']}"
            sf.write(str(tmp_wav), merged, int(sr_out), subtype="PCM_16")
            duration = master_scene_wav(tmp_wav, item["out_wav"])
            tmp_wav.unlink(missing_ok=True)
            item["duration"] = duration
            print(f"    Mastered {item['filename']} ({duration:.2f}s @ -16 LUFS)")
    finally:
        # Release Qwen3 VRAM cleanly before optional forced alignment (<= 8 GB VRAM safety)
        del tts_model
        gc.collect()
        torch.cuda.empty_cache()


def _synthesize_with_piper(
    dirty_items: list[dict[str, Any]],
    total_count: int,
    voice_path: Path,
    speaker_id: int | None = None,
) -> None:
    """Synthesize scenes on CPU with Piper (piper-tts). No GPU, no torch.

    Voice cloning / emotion conditioning do not apply here: Piper reads the
    script in the voice's own style. Output still goes through the same
    chunking + crossfade + master_scene_wav (-16 LUFS) path as the CUDA
    backends, so scene WAVs and resolved timings stay identical in shape.
    """
    try:
        from piper import PiperVoice
        from piper.config import SynthesisConfig
    except ImportError:
        raise RuntimeError(
            "Piper backend needs piper-tts installed: pip install piper-tts"
        ) from None

    if not voice_path.is_file():
        raise RuntimeError(
            f"Piper voice model not found: {voice_path}. See resolve_piper_voice "
            "for where to get one."
        )
    config_path = voice_path.with_suffix(voice_path.suffix + ".json")
    print(f"Loading Piper voice {voice_path.name} for {len(dirty_items)} dirty scene(s)...")
    voice = PiperVoice.load(
        str(voice_path),
        config_path=str(config_path) if config_path.is_file() else None,
    )
    sr_out = int(voice.config.sample_rate)
    syn_config = SynthesisConfig(speaker_id=speaker_id) if speaker_id is not None else None

    for item in dirty_items:
        idx = item["idx"]
        chunks = split_speech_chunks(item["say"])
        print(
            f"[{idx}/{total_count}] Synthesizing {item['filename']} "
            f"(piper:{voice_path.stem}, {len(chunks)} chunk(s)): {item['say']!r}"
        )
        synth_arrays: list[np.ndarray] = []
        for chunk in chunks:
            raw = b"".join(
                c.audio_int16_bytes
                for c in voice.synthesize(chunk, syn_config=syn_config)
            )
            arr = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
            synth_arrays.append(np.clip(arr, -1.0, 1.0))

        merged = concat_with_crossfade(synth_arrays, sr_out)
        tmp_wav = AUDIO_DIR / f".tmp-{item['filename']}"
        sf.write(str(tmp_wav), merged, sr_out, subtype="PCM_16")
        duration = master_scene_wav(tmp_wav, item["out_wav"])
        tmp_wav.unlink(missing_ok=True)
        item["duration"] = duration
        print(f"    Mastered {item['filename']} ({duration:.2f}s @ -16 LUFS)")


def _synthesize_with_kokoro(
    dirty_items: list[dict[str, Any]],
    total_count: int,
    model_path: Path,
    voices_path: Path,
    voice_name: str,
) -> None:
    """Synthesize scenes on CPU with Kokoro-82M (kokoro-onnx). No GPU, no torch.

    Same contract as the Piper adapter: chunked synthesis, crossfade, then
    master_scene_wav (-16 LUFS). Kokoro is slower than Piper on CPU
    (~10x realtime on a small VM) but sounds more natural; pick it when
    quality matters more than speed.
    """
    try:
        from kokoro_onnx import Kokoro
    except ImportError:
        raise RuntimeError(
            "Kokoro backend needs kokoro-onnx installed: pip install kokoro-onnx"
        ) from None

    if not model_path.is_file() or not voices_path.is_file():
        raise RuntimeError(
            f"Kokoro model/voices not found: {model_path}, {voices_path}. "
            "See resolve_kokoro_paths for where to get them."
        )
    print(
        f"Loading Kokoro voice {voice_name} for {len(dirty_items)} dirty scene(s)... "
        "(CPU synthesis is slow, ~10x realtime on a small VM)"
    )
    kokoro = Kokoro(str(model_path), str(voices_path))

    for item in dirty_items:
        idx = item["idx"]
        chunks = split_speech_chunks(item["say"])
        print(
            f"[{idx}/{total_count}] Synthesizing {item['filename']} "
            f"(kokoro:{voice_name}, {len(chunks)} chunk(s)): {item['say']!r}"
        )
        synth_arrays: list[np.ndarray] = []
        sr_out = 24000
        for chunk in chunks:
            samples, sr_out = kokoro.create(
                chunk, voice=voice_name, speed=1.0, lang="en-us"
            )
            synth_arrays.append(np.asarray(samples, dtype=np.float32))

        merged = concat_with_crossfade(synth_arrays, int(sr_out))
        tmp_wav = AUDIO_DIR / f".tmp-{item['filename']}"
        sf.write(str(tmp_wav), merged, int(sr_out), subtype="PCM_16")
        duration = master_scene_wav(tmp_wav, item["out_wav"])
        tmp_wav.unlink(missing_ok=True)
        item["duration"] = duration
        print(f"    Mastered {item['filename']} ({duration:.2f}s @ -16 LUFS)")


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
    default_speaker = str(
        args.speaker or root_data.get("voiceSpeaker") or DEFAULT_QWEN_SPEAKER
    ).strip()

    # CPU fallback: an implicitly selected CUDA backend (plain `auto`) on a
    # machine without CUDA drops to Piper/Kokoro instead of failing, so
    # CPU-only and Apple Silicon contributors can still synthesize speech.
    # An explicitly requested chatterbox/qwen3 still fails loudly below.
    explicit_backend = args.tts in CUDA_BACKENDS or str(
        root_data.get("tts", "")
    ).strip().lower() in CUDA_BACKENDS
    fallback_backend = select_cpu_fallback_backend(
        tts_backend,
        explicit_backend,
        _cuda_available(),
        _piper_available(),
        _kokoro_available(),
    )
    if fallback_backend is not None:
        print(
            f"NOTE: No CUDA device found; falling back from '{tts_backend}' "
            f"to CPU backend '{fallback_backend}'. Pass --tts-backend explicitly "
            "to pick a different engine."
        )
        tts_backend = fallback_backend

    # Resolve CPU-backend voices/models up front so the cache key is stable
    # and a missing voice fails before any synthesis starts. In --dry-run
    # the files are not required, so planning works before setup.
    piper_voice_path: Path | None = None
    piper_voice_sig = ""
    kokoro_model_path: Path | None = None
    kokoro_voices_path: Path | None = None
    kokoro_voice_sig = ""
    if tts_backend == "piper":
        piper_voice_path = resolve_piper_voice(args.piper_voice, strict=not args.dry_run)
        piper_voice_sig = (
            file_sha256(piper_voice_path)
            if piper_voice_path.is_file()
            else str(piper_voice_path)
        )
    elif tts_backend == "kokoro":
        kokoro_model_path, kokoro_voices_path = resolve_kokoro_paths(
            args.kokoro_model, args.kokoro_voices, strict=not args.dry_run
        )
        kokoro_voice_sig = (
            file_sha256(kokoro_model_path)
            if kokoro_model_path.is_file()
            else str(kokoro_model_path)
        )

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

        if tts_backend == "qwen3":
            speaker = str(scene.get("speaker") or default_speaker).strip() or DEFAULT_QWEN_SPEAKER
            instruct = (
                str(scene.get("instruct", "")).strip()
                or EMOTION_INSTRUCTS.get(emotion, EMOTION_INSTRUCTS[DEFAULT_EMOTION])
            )
            prepared_wav = None
            prompt_label = f"{speaker} ({args.qwen_model.split('/')[-1]})"
            cache_key = compute_scene_cache_key(
                say_text,
                tts_backend,
                emotion,
                f"{args.qwen_model}:{speaker}",
                instruct,
                align_enabled=not args.no_align,
            )
        elif tts_backend == "piper":
            # CPU backend: no voice cloning / emotion conditioning; the
            # voice model itself is the cache identity.
            speaker = ""
            instruct = ""
            prepared_wav = None
            prompt_label = f"piper:{piper_voice_path.name if piper_voice_path else 'voice'}"
            cache_key = compute_scene_cache_key(
                say_text,
                tts_backend,
                emotion,
                piper_voice_sig,
                {"speaker": args.piper_speaker},
                align_enabled=not args.no_align,
            )
        elif tts_backend == "kokoro":
            speaker = ""
            instruct = ""
            prepared_wav = None
            prompt_label = f"kokoro:{args.kokoro_voice}"
            cache_key = compute_scene_cache_key(
                say_text,
                tts_backend,
                emotion,
                kokoro_voice_sig,
                {"voice": args.kokoro_voice},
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
                "instruct": instruct,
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
            extra = f" | instruct={item['instruct']!r}" if tts_backend == "qwen3" else ""
            print(
                f"  [{item['idx']:02d}] {state:<5} emotion={item['emotion']:<8} "
                f"ref={item['prompt_label']} | {item['say']!r}{extra}"
            )
        return 0

    if dirty_items:
        if tts_backend in CUDA_BACKENDS:
            if not _cuda_available():
                print(
                    "ERROR: torch.cuda.is_available() is False, and the "
                    f"'{tts_backend}' backend needs a CUDA GPU. Install a "
                    "CUDA-enabled PyTorch matching GPU pins, or use a CPU "
                    "backend: python voice.py --tts-backend piper "
                    "(or kokoro).",
                    file=sys.stderr,
                )
                return 1

            print(f"Using CUDA device: {torch.cuda.get_device_name(0)}")
            if tts_backend == "qwen3":
                _synthesize_with_qwen3(dirty_items, len(plan), args.qwen_model)
            else:
                _synthesize_with_chatterbox(dirty_items, len(plan))
        elif tts_backend == "piper":
            _synthesize_with_piper(
                dirty_items, len(plan), piper_voice_path, args.piper_speaker
            )
        elif tts_backend == "kokoro":
            _synthesize_with_kokoro(
                dirty_items,
                len(plan),
                kokoro_model_path,
                kokoro_voices_path,
                args.kokoro_voice,
            )
        else:
            raise ValueError(f"Unknown TTS backend: {tts_backend!r}")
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
        resolved_scene["audio"] = f"audio/{filename}"
        resolved_scene["audioDuration"] = round(duration, 3)
        resolved_scene["seconds"] = seconds
        if item.get("wordTimings"):
            resolved_scene["wordTimings"] = item["wordTimings"]
        resolved_scenes.append(resolved_scene)

        cache[filename] = {
            "hash": item["cache_key"],
            "audio": f"audio/{filename}",
            "audioDuration": round(duration, 3),
            "wordTimings": item.get("wordTimings"),
        }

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
