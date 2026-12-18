"""Voice engines for pipeline/voice.py: Kokoro, Chatterbox and Qwen3-TTS synthesis, the multi-take pick,
and the audio helpers they share (chunking, crossfade, mastering a line)."""
from __future__ import annotations

import gc
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf
import torch

BASE_DIR = Path(__file__).resolve().parents[1]  # repo root (this file lives in pipeline/)
AUDIO_DIR = BASE_DIR / "public" / "build" / "voice"  # this video's voice lines (never published)
TAKES_DIR = BASE_DIR / "out" / "voice-takes"
WHISPER_PY = BASE_DIR / ".venv-whisper" / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
TAKE_SEED_BASE = 1000
DEFAULT_KOKORO_VOICE = "af_heart"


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

            chunks = split_speech_chunks(item.get("tts_say") or item["say"])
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
            chunks = split_speech_chunks(item.get("tts_say") or item["say"])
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
            chunks = split_speech_chunks(item.get("tts_say") or item["say"])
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
