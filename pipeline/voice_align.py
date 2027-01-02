"""Word timings for pipeline/voice.py: wav2vec2 forced alignment of each line's words, with
faster-whisper as the fallback, mapped back onto the words of the script."""
from __future__ import annotations

import difflib
import gc
import re
from pathlib import Path
from typing import Any

from device import empty_cache, pick_device  # first: sets the Mac fallback before torch loads
import soundfile as sf
import torch
import torchaudio

def normalize_token(word: str) -> str:
    return re.sub(r"[^a-z0-9]", "", word.lower())


_ONES_WORDS = (
    "ZERO", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE",
    "TEN", "ELEVEN", "TWELVE", "THIRTEEN", "FOURTEEN", "FIFTEEN", "SIXTEEN",
    "SEVENTEEN", "EIGHTEEN", "NINETEEN",
)
_TENS_WORDS = ("", "", "TWENTY", "THIRTY", "FORTY", "FIFTY", "SIXTY", "SEVENTY", "EIGHTY", "NINETY")


def _int_to_asr_words(n: int) -> str:
    """An integer below a million as uppercase English words, for CTC alignment; larger ones digit by digit."""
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
    if n < 1_000_000:
        thou, rem = divmod(n, 1000)
        head = f"{_int_to_asr_words(thou)} THOUSAND"
        return head if rem == 0 else f"{head} {_int_to_asr_words(rem)}"
    return " ".join(_ONES_WORDS[int(d)] for d in str(n))


def _word_to_asr_chars(raw_word: str) -> str:
    """Normalize a raw word (including digits/symbols like $0, 14, 100%) to A-Z/' tokens.

    The aligner looks for single letters and no gaps between words, so "CLI" and "C L I" are the same to it: an acronym
    needs no list that says whether the voice spells it (API) or reads it as a word (NASA).
    """
    expanded = re.sub(r"(?<=\d),(?=\d{3}(?!\d))", "", raw_word.upper())  # "1,000" is one number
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
        # forced_align runs on CUDA or the processor only
        device = torch.device("cuda" if pick_device() == "cuda" else "cpu")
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
    empty_cache()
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
            if pick_device() == "cuda":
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
