"""Find the moments in a screen recording (a game, a demo): the hits, and what the screen says after each.

  .venv/Scripts/python.exe scripts/evidence/moments.py <video> --session NAME --out FILE [--top 12] [--prefix M]
  .venv/Scripts/python.exe scripts/evidence/moments.py --check

Peaks come from the sound (onset strength: bat hits, crowd, UI clicks), moment ends from picture cuts, and
`shows`/`numbers` from OCR of the frame just after the peak (requirements-evidence.txt; skipped if missing).
Writes a footage list (same format as the studio's --footage lists) with peak, end and peak_strength.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "refs"))
from breakdown import detect_cuts, probe, run, scene_scores  # noqa: E402

CUT = 0.28  # same scene-score threshold as scripts/refs/breakdown.py
LEAD_SEC = 1.5  # a moment starts this long before its peak (the build-up)
TAIL_SEC = 3.0  # and ends at the next cut, or this long after the peak
SR = 22050


def find_peaks(y: np.ndarray, sr: int, min_gap_sec: float = 2.0, top: int = 12) -> list[tuple[float, float]]:
    """(time, strength 0..1) of the strongest sound onsets, at least min_gap_sec apart, in time order."""
    import librosa

    env = librosa.onset.onset_strength(y=y, sr=sr)
    if env.max() <= 0:
        return []
    env = env / env.max()
    times = librosa.times_like(env, sr=sr)
    from scipy.signal import find_peaks as local_maxima  # librosa.util.peak_pick segfaults in numba here

    idx, _ = local_maxima(env, height=0.1, distance=max(1, int(min_gap_sec * sr / 512)))
    best = sorted(idx, key=lambda i: -env[i])[:top]
    return sorted((round(float(times[i]), 2), round(float(env[i]), 2)) for i in best)


def load_audio(video: Path, tmp: Path) -> np.ndarray:
    import soundfile as sf

    wav = tmp / "a.wav"
    run(["ffmpeg", "-y", "-v", "error", "-i", str(video), "-ac", "1", "-ar", str(SR), str(wav)])
    y, _ = sf.read(wav, dtype="float32")
    return y


_ocr = None


def read_text(video: Path, t: float, tmp: Path) -> str:
    """OCR of the frame at t ('' when OCR isn't installed)."""
    global _ocr
    if _ocr is None:
        try:
            from rapidocr_onnxruntime import RapidOCR

            _ocr = RapidOCR()
        except ImportError:
            print("OCR not installed (pip install -r requirements-evidence.txt): numbers skipped", file=sys.stderr)
            _ocr = False
    if not _ocr:
        return ""
    png = tmp / f"f{t:.2f}.png"
    run(["ffmpeg", "-y", "-v", "error", "-ss", f"{t:.2f}", "-i", str(video), "-frames:v", "1", str(png)])
    if not png.exists():
        return ""
    result, _ = _ocr(str(png))
    return " ".join(r[1] for r in (result or []) if r[2] >= 0.6)


def moments(video: Path, session: str, top: int = 12, prefix: str = "M", rel: str = "") -> list[dict]:
    info = probe(video)
    dur = info["duration"]
    with tempfile.TemporaryDirectory() as d:
        tmp = Path(d)
        peaks = find_peaks(load_audio(video, tmp), SR, top=top) if info["has_audio"] else []
        cuts = detect_cuts(scene_scores(video), CUT)
        out = []
        for k, (peak, strength) in enumerate(peaks, 1):
            nxt = [c for c in cuts if c > peak + 0.3]
            end = round(min(nxt[0] if nxt else dur, peak + TAIL_SEC, dur), 2)
            text = read_text(video, min(peak + 0.5, dur - 0.05), tmp)
            out.append({
                "id": f"{prefix}{k}",
                "file": rel or str(video),
                "kind": "moment",
                "shows": text or f"moment at {peak:.1f} s",
                **({"session": session} if session else {}),
                "startAtSec": round(max(0.0, peak - LEAD_SEC), 2),
                "peak": peak,
                "end": end,
                "peak_strength": strength,
                "numbers": re.findall(r"\d+(?:/\d+)?", text),
            })
    return out


def check() -> None:
    with tempfile.TemporaryDirectory() as d:
        clip = Path(d) / "beeps.mp4"
        # Hits fade out (a dead stop would click a second onset): 880 Hz with a fast decay at 3 s and 8 s.
        beep = "sin(2*PI*880*t)*(gte(t,3)*exp(-30*(t-3))+gte(t,8)*exp(-30*(t-8)))"
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=320x240:rate=10:duration=12",
                        "-f", "lavfi", "-i", f"aevalsrc='{beep}':s={SR}:d=12", "-shortest", str(clip)], check=True)
        peaks = find_peaks(load_audio(clip, Path(d)), SR)
        assert len(peaks) == 2 and abs(peaks[0][0] - 3.0) < 0.1 and abs(peaks[1][0] - 8.0) < 0.1, peaks
        for m in moments(clip, "s1"):
            assert m["startAtSec"] < m["peak"] < m["end"] <= 12, m
            assert m["session"] == "s1" and m["kind"] == "moment", m
            assert m["end"] <= m["peak"] + TAIL_SEC, "no cut in a long take still ends the moment"
    print("moments check ok")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("video", type=Path)
    ap.add_argument("--session", default="")
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--top", type=int, default=12)
    ap.add_argument("--prefix", default="M")
    a = ap.parse_args()
    rel = a.video.resolve().relative_to(ROOT).as_posix() if a.video.resolve().is_relative_to(ROOT) else str(a.video)
    items = moments(a.video, a.session, a.top, a.prefix, rel)
    if a.out.exists():
        sys.exit(f"{a.out} exists; never overwritten (pick a new name)")
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps({"items": items}, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{len(items)} moments -> {a.out}")


if __name__ == "__main__":
    if "--check" in sys.argv:
        check()
    else:
        main()
