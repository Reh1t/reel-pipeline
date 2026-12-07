"""Local speech-to-text with word timestamps (faster-whisper, CPU int8).

Runs in the separate .venv-whisper (see requirements-whisper.txt) so it cannot disturb the TTS stack's pins:
  .venv-whisper/Scripts/python.exe scripts/qa/transcribe.py <media> <out.json> [--model small.en]
  .venv-whisper/Scripts/python.exe scripts/qa/transcribe.py --batch <out.json> <media> [<media> ...]

Output: {"language", "duration", "text", "words": [{"w", "start", "end", "p"}]}
Batch output: {"<media path>": <output as above>, ...} (the model loads once).
"""
import argparse
import json
from pathlib import Path

from faster_whisper import WhisperModel


def transcribe(model: WhisperModel, media: Path) -> dict:
    segments, info = model.transcribe(str(media), word_timestamps=True, vad_filter=True, beam_size=5)
    words, texts = [], []
    for seg in segments:
        texts.append(seg.text.strip())
        for w in seg.words or []:
            words.append({"w": w.word.strip(), "start": round(w.start, 3), "end": round(w.end, 3),
                          "p": round(w.probability, 3)})
    return {"language": info.language, "duration": round(info.duration, 3), "text": " ".join(texts),
            "words": words}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("paths", type=Path, nargs="+", help="<media> <out.json>, or with --batch: <media>...")
    ap.add_argument("--batch", type=Path, metavar="OUT_JSON", help="transcribe every media path into one JSON")
    ap.add_argument("--model", default="small.en")
    a = ap.parse_args()
    if not a.batch and len(a.paths) != 2:
        ap.error("expected <media> <out.json> (or --batch OUT_JSON <media>...)")

    model = WhisperModel(a.model, device="cpu", compute_type="int8")
    if a.batch:
        res = {str(m): transcribe(model, m) for m in a.paths}
        a.batch.write_text(json.dumps(res, indent=1), encoding="utf-8")
        print(f"{len(res)} files -> {a.batch}")
        return
    media, out = a.paths
    r = transcribe(model, media)
    out.write_text(json.dumps(r, indent=1), encoding="utf-8")
    print(f"{len(r['words'])} words -> {out}")


if __name__ == "__main__":
    main()
