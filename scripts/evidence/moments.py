"""Find the moments in a screen recording (a game, a demo): the hits, and what the screen says after each.

  .venv/Scripts/python.exe scripts/evidence/moments.py <video> --session NAME --out FILE [--top 12] [--prefix M] [--captions]
  .venv/Scripts/python.exe scripts/evidence/moments.py <video> --merge LIST --out FILE
  .venv/Scripts/python.exe scripts/evidence/moments.py --check

Peaks come from the sound (onset strength: bat hits, crowd, UI clicks), moment ends from picture cuts, and
`shows`/`numbers` from OCR of the frame just after the peak (requirements-evidence.txt; skipped if missing).
Writes a footage list (same format as the studio's --footage lists) with peak, end and peak_strength.
--captions: `shows` is one sentence from a local vision model (STUDIO_VISION_MODEL, Ollama); OCR text is kept
as screen_text.
action_at (where most moves just before the peak) and result_at (the on-screen text the peak changed) are boxes the
studio's close-ups frame.
--merge: instead of a new list, copy what was found (MERGED) onto the items of an existing (hand-written) list that
use this recording; each item takes the first peak in its window.
"""
from __future__ import annotations

import argparse
import base64
import difflib
import json
import os
import re
import urllib.request
import subprocess
import sys
import tempfile
import time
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


NUMBER = r"\d+(?:[./]\d+)?"  # "169/5" and overs "18.4" stay one number


def text_boxes(result: list, width: int, height: int) -> list[dict]:
    """[{text, box: [x, y, w, h]}] for each line of text OCR read, the box as fractions of the frame."""
    out = []
    for points, text, score in result or []:
        if score < 0.6:
            continue
        xs, ys = [p[0] for p in points], [p[1] for p in points]
        x, y = max(0.0, min(xs) / width), max(0.0, min(ys) / height)
        box = [round(x, 4), round(y, 4), round(min(1.0, max(xs) / width) - x, 4),
               round(min(1.0, max(ys) / height) - y, 4)]
        out.append({"text": text, "box": box})
    return out


def number_boxes(result: list, width: int, height: int) -> list[dict]:
    """[{text, box}] for each number OCR read (text_boxes).
    shortcut: the box is the whole OCR line the number sits in; split it per number if lines get long."""
    return [{"text": n, "box": t["box"]} for t in text_boxes(result, width, height)
            for n in re.findall(NUMBER, t["text"])]


def read_text(video: Path, t: float, tmp: Path) -> tuple[str, list]:
    """OCR of the frame at t and the raw OCR lines (for number_boxes/text_boxes; ('', []) when OCR isn't installed)."""
    global _ocr
    if _ocr is None:
        try:
            from rapidocr_onnxruntime import RapidOCR

            _ocr = RapidOCR()
        except ImportError:
            print("OCR not installed (pip install -r requirements-evidence.txt): numbers skipped", file=sys.stderr)
            _ocr = False
    if not _ocr:
        return "", []
    png = tmp / f"f{t:.2f}.png"
    run(["ffmpeg", "-y", "-v", "error", "-ss", f"{t:.2f}", "-i", str(video), "-frames:v", "1", str(png)])
    if not png.exists():
        return "", []
    result, _ = _ocr(str(png))
    return " ".join(r[1] for r in (result or []) if r[2] >= 0.6), result or []


ACTION_WIN = 0.625  # the action box's side as a share of the frame: what a 1.6x close-up shows


def busiest_window(frames: np.ndarray) -> list[float] | None:
    """The box [x, y, w, h] (fractions) with the most change between frames (n, height, width); None when still."""
    moved = np.abs(np.diff(frames.astype(np.int16), axis=0))
    heat = np.where(moved > 12, moved, 0).sum(axis=0)
    if not heat.any():
        return None
    h, w = heat.shape
    wh, ww = round(h * ACTION_WIN), round(w * ACTION_WIN)
    c = np.pad(heat.cumsum(0).cumsum(1), ((1, 0), (1, 0)))
    total = c[wh:, ww:] - c[:-wh, ww:] - c[wh:, :-ww] + c[:-wh, :-ww]
    # Several windows can hold (nearly) all of it: their middle has the action centred.
    ys, xs = np.nonzero(total >= total.max() * 0.99)
    return [round(float(xs.mean()) / w, 4), round(float(ys.mean()) / h, 4), ACTION_WIN, ACTION_WIN]


def action_box(video: Path, peak: float) -> list[float] | None:
    """Where most moves in the 0.7 s before the peak (the ball coming, the swing), before any shake or flash."""
    w, h = 90, 160
    start = max(0.0, peak - 0.7)
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", f"{start:.2f}", "-i", str(video), "-t",
                          f"{max(0.1, peak - start):.2f}", "-vf", f"fps=15,scale={w}:{h},format=gray", "-f", "rawvideo", "-"],
                         capture_output=True, check=True).stdout
    frames = np.frombuffer(raw, np.uint8).reshape(-1, h, w)
    return busiest_window(frames) if len(frames) > 1 else None


def changed_box(before: list[dict], after: list[dict]) -> list[float] | None:
    """The box around every line of text_boxes `after` that wasn't there `before` (a verdict, a new score)."""
    def key(t: dict) -> str:
        return re.sub(r"\W", "", t["text"]).upper()

    def same(a: dict, b: dict) -> bool:  # OCR reads a letter or two differently; a changed number is a change
        near = all(abs(p - q) < 0.03 for p, q in zip(a["box"][:2], b["box"][:2]))
        digits, letters = (lambda t: re.sub(r"\D", "", key(t))), (lambda t: re.sub(r"\d", "", key(t)))
        return near and digits(a) == digits(b) and difflib.SequenceMatcher(None, letters(a), letters(b)).ratio() >= 0.8

    new = [t["box"] for t in after if len(key(t)) > 1 and not any(same(t, b) for b in before)]
    if not new:
        return None
    x, y = min(b[0] for b in new), min(b[1] for b in new)
    return [x, y, round(max(b[0] + b[2] for b in new) - x, 4), round(max(b[1] + b[3] for b in new) - y, 4)]


OLLAMA = os.environ.get("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/")
# Vision models misread scores and counts; OCR reads them, so the caption says the action only.
CAPTION_PROMPT = ("One short sentence, at most 15 words: the action that just happened in this game or app moment. "
                  "No scores, counts or other numbers. Only what the frames show.")


def gpu_temp() -> float | None:
    """The hottest NVIDIA GPU in °C, or None with no NVIDIA GPU or no nvidia-smi."""
    try:
        out = subprocess.run(["nvidia-smi", "--query-gpu=temperature.gpu", "--format=csv,noheader,nounits"],
                             capture_output=True, text=True, timeout=10, check=True).stdout
        return max(float(t) for t in out.split())
    except (OSError, subprocess.SubprocessError, ValueError):
        return None


def wait_for_cool_gpu(read_temp=gpu_temp, sleep=time.sleep, max_c: int | None = None, cool_c: int = 75) -> None:
    """Same guard as the studio's ollama.mjs: at or above STUDIO_GPU_MAX_C (88), wait until 75 °C."""
    max_c = max_c or int(os.environ.get("STUDIO_GPU_MAX_C") or 88)
    t = read_temp()
    if t is None or t < max_c:
        return
    print(f"GPU at {t} °C (limit {max_c} °C): waiting for it to cool to {cool_c} °C", file=sys.stderr)
    while t is not None and t > cool_c:
        sleep(15)
        t = read_temp()


def caption(frames: list[Path], model: str) -> str:
    """One sentence about the moment from a local vision model (Ollama), from frames around the peak."""
    wait_for_cool_gpu()
    body = json.dumps({"model": model, "prompt": CAPTION_PROMPT, "stream": False, "think": False,
                       "images": [base64.b64encode(f.read_bytes()).decode() for f in frames],
                       "options": {"temperature": 0.2}}).encode()
    req = urllib.request.Request(f"{OLLAMA}/api/generate", data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return clean_caption(json.loads(r.read())["response"])


def clean_caption(text: str) -> str:
    """One line, without the model's preamble ("Based on the three images provided, here is …:"),
    without clauses that carry digits (numbers come from OCR), at most 15 words."""
    text = " ".join(text.split())
    text = re.sub(r"^(based on [^,:]*,\s*)?here is [^:]*:\s*", "", text, flags=re.I)
    clauses = [c for c in re.split(r"\s*[,;]\s*", text.rstrip(".!?")) if c and not re.search(r"\d", c)]
    words = ", ".join(clauses).split()[:15]
    return " ".join(words).rstrip(",;") + "." if words else ""


def moments(video: Path, session: str, top: int = 12, prefix: str = "M", rel: str = "",
            vision: str = "") -> list[dict]:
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
            text, ocr = read_text(video, min(peak + 0.5, dur - 0.05), tmp)
            size = (info["width"], info["height"])
            boxes, lines = number_boxes(ocr, *size), text_boxes(ocr, *size)
            # A second before: the loudest sound can be the crowd, just after the hit already changed the score.
            before = text_boxes(read_text(video, max(0.0, peak - 1.0), tmp)[1], *size) if lines else []
            action, result = action_box(video, peak), changed_box(before, lines)
            said = ""
            if vision:  # the build-up, the hit and just after it
                shots = []
                for k2, t in enumerate((max(0.0, peak - 1.0), peak, min(peak + 0.6, dur - 0.05))):
                    f = tmp / f"c{k}_{k2}.jpg"
                    run(["ffmpeg", "-y", "-v", "error", "-ss", f"{t:.2f}", "-i", str(video), "-frames:v", "1",
                         "-vf", "scale=-2:720", str(f)])
                    shots += [f] if f.exists() else []
                said = caption(shots, vision)
            out.append({
                "id": f"{prefix}{k}",
                "file": rel or str(video),
                "kind": "moment",
                "shows": said or text or f"moment at {peak:.1f} s",
                **({"screen_text": text} if said and text else {}),
                **({"session": session} if session else {}),
                "startAtSec": round(max(0.0, peak - LEAD_SEC), 2),
                "peak": peak,
                "end": end,
                "peak_strength": strength,
                "numbers": re.findall(NUMBER, text),
                **({"numbers_at": boxes} if boxes else {}),
                # Every line of the screen's own text: full-screen headlines keep off it (studio compose textSlot).
                **({"text_at": lines} if lines else {}),
                **({"action_at": action} if action else {}),
                **({"result_at": result} if result else {}),
            })
    return out


MERGED = ("peak", "end", "peak_strength", "numbers_at", "text_at", "action_at", "result_at")


def merge_moments(items: list[dict], found: list[dict], file: str) -> tuple[list[dict], list[str]]:
    """Copy the MERGED fields from found moments onto the items of `file`, each item taking
    the first peak in its window (its startAtSec up to the next item's start). Returns (items, ids missed)."""
    own = sorted((i for i in items if i.get("file") == file), key=lambda i: i.get("startAtSec") or 0)
    starts = [i.get("startAtSec") or 0 for i in own] + [float("inf")]
    picks, missed = {}, []
    for k, item in enumerate(own):
        # First, not loudest: a hand-picked start sits just before the action, and the crowd's roar after a hit
        # is often louder than the hit itself.
        inside = [m for m in found if starts[k] <= m["peak"] < starts[k + 1]]
        if inside:
            best = min(inside, key=lambda m: m["peak"])
            picks[id(item)] = {f: best[f] for f in MERGED if f in best}
        else:
            missed.append(item.get("id", "?"))
    # Unpicked items stay the same object, so a caller can tell the picked ones by identity.
    return [{**i, **picks[id(i)]} if id(i) in picks else i for i in items], missed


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
    # --captions needs a local vision model named in STUDIO_VISION_MODEL; without one it says so (exit 2).
    env = {k: v for k, v in os.environ.items() if k != "STUDIO_VISION_MODEL"}
    r = subprocess.run([sys.executable, __file__, str(clip), "--out", str(Path(d) / "x.json"), "--captions"],
                       capture_output=True, text=True, env=env)
    assert r.returncode == 2 and "STUDIO_VISION_MODEL" in r.stderr, (r.returncode, r.stderr[-300:])
    assert clean_caption("Based on the three images provided, here is a single sentence: The batter hit a six.") \
        == "The batter hit a six."
    assert clean_caption("The batter hit\n a six.") == "The batter hit a six."
    # Numbers come from OCR only: clauses with digits go, and the caption stays at most 15 words.
    assert clean_caption("The player taps Start, the score goes from 169/5 to 175/5, and the crowd cheers.") \
        == "The player taps Start, and the crowd cheers."
    assert clean_caption("3 balls remaining.") == ""
    long = clean_caption("The player " + "runs and " * 20 + "stops.")
    assert len(long.split()) == 15 and long.endswith("."), long
    # A scoreboard line 'Lumic 169/5' at (100..300, 20..60) of a 1000x2000 frame; low-confidence text is skipped.
    ocr = [[[[100, 20], [300, 20], [300, 60], [100, 60]], "Lumic 169/5", 0.9],
           [[[0, 0], [10, 0], [10, 10], [0, 10]], "88", 0.3]]
    assert number_boxes(ocr, 1000, 2000) == [{"text": "169/5", "box": [0.1, 0.01, 0.2, 0.02]}], \
        number_boxes(ocr, 1000, 2000)
    assert number_boxes(None, 1000, 2000) == []
    assert [t["text"] for t in text_boxes(ocr, 1000, 2000)] == ["Lumic 169/5"]
    # Close-ups: the window follows what moves (a dot falling at the lower right), and a still picture has none.
    still = np.zeros((4, 160, 90), np.uint8)
    dot = still.copy()
    for k in range(4):
        dot[k, 120 + 4 * k:124 + 4 * k, 70:74] = 255
    x, y, w, h = busiest_window(dot)
    assert x <= 70 / 90 and x + w >= 74 / 90 and y <= 120 / 160 and y + h >= 136 / 160, (x, y, w, h)
    assert busiest_window(still) is None
    # The result: only the lines the hit changed, not the ones OCR read slightly differently.
    was = [{"text": t, "box": b} for t, b in (("Lumic 163/5", [0.2, 0.1, 0.2, 0.03]), ("TIMING", [0.4, 0.4, 0.1, 0.02]),
                                              ("BATTERS A.LEE 65*(32)", [0.2, 0.3, 0.5, 0.02]))]
    now = [was[0], {"text": "PERFECT", "box": [0.4, 0.4, 0.2, 0.02]},
           {"text": "BATTERS A.LEE 65*\uff0832)", "box": [0.2, 0.301, 0.5, 0.02]}, {"text": "O", "box": [0, 0, 0.1, 0.1]}]
    assert changed_box(was, now) == [0.4, 0.4, 0.2, 0.02], changed_box(was, now)
    assert changed_box(was, was) is None
    scored = [{"text": "Lumic 169/5", "box": [0.2, 0.1, 0.2, 0.03]}, *was[1:]]  # a score changes in a labelled line
    assert changed_box(was, scored) == [0.2, 0.1, 0.2, 0.03], changed_box(was, scored)
    # Overs stay one number: '18.4' must not read as 18 and 4.
    assert [n["text"] for n in number_boxes([[[[0, 0], [9, 0], [9, 9], [0, 9]], "Overs 18.4", 0.9]], 10, 10)] == ["18.4"]
    # --merge: each hand-written item of this recording takes the first peak in its window (its startAtSec up
    # to the next item's start), not the loudest: the crowd's roar after a hit (19.2) is louder than the hit.
    # Other fields and other recordings stay as they were.
    found = [{"peak": p, "end": p + 3, "peak_strength": s, "numbers_at": [{"text": "9"}], "text_at": [{"text": "SIX"}]}
             for p, s in ((16.4, 0.4), (19.2, 1.0), (21.3, 0.6), (23.4, 0.7), (25.9, 0.9))]
    hand = [{"id": "D", "file": "a.mp4", "startAtSec": 23.5, "shows": "second six"},
            {"id": "A", "file": "a.mp4", "startAtSec": 11, "shows": "intro"},
            {"id": "B", "file": "a.mp4", "startAtSec": 16, "shows": "first six"},
            {"id": "C", "file": "a.mp4", "startAtSec": 19.5},
            {"id": "X", "file": "b.mp4", "startAtSec": 16}]
    merged, missed = merge_moments(hand, found, "a.mp4")
    got = {m["id"]: m.get("peak") for m in merged}
    assert got == {"D": 25.9, "A": None, "B": 16.4, "C": 21.3, "X": None}, got
    assert merged[0] == {**hand[0], "end": 28.9, "peak": 25.9, "peak_strength": 0.9,
                         "numbers_at": [{"text": "9"}], "text_at": [{"text": "SIX"}]}, merged[0]
    assert merged[1] is hand[1] and merged[4] is hand[4] and missed == ["A"], (merged, missed)
    # An item with no id and a null start: missed as "?", left as the same object (main logs only changed ones).
    odd = [{"file": "a.mp4", "startAtSec": None}, {"file": "a.mp4", "startAtSec": 9}]
    merged, missed = merge_moments(odd, [{"peak": 5, "end": 8, "peak_strength": 0.5}], "a.mp4")
    assert merged[0]["peak"] == 5 and merged[1] is odd[1] and missed == ["?"], (merged, missed)
    temps, slept = [91, 84, 74, 60], []
    wait_for_cool_gpu(lambda: temps.pop(0), slept.append, max_c=88)
    assert len(slept) == 2 and temps == [60], (slept, temps)
    real_run = subprocess.run  # nvidia-smi on some laptops prints decimals, one GPU per line
    subprocess.run = lambda *a, **k: subprocess.CompletedProcess(a, 0, stdout="60.03\n91.5\n")
    try:
        assert gpu_temp() == 91.5, gpu_temp()
    finally:
        subprocess.run = real_run
    for t in (87, None):  # cool, or no NVIDIA GPU: no wait, no error
        wait_for_cool_gpu(lambda: t, lambda s: (_ for _ in ()).throw(AssertionError("slept")), max_c=88)
    print("moments check ok")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("video", type=Path)
    ap.add_argument("--session", default="")
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--top", type=int, default=12)
    ap.add_argument("--prefix", default="M")
    ap.add_argument("--merge", type=Path,
                    help="existing footage list: add the found peaks and ends to its items of this recording")
    ap.add_argument("--captions", action="store_true",
                    help="describe each moment with the local vision model in STUDIO_VISION_MODEL (Ollama)")
    a = ap.parse_args()
    vision = os.environ.get("STUDIO_VISION_MODEL", "") if a.captions else ""
    if a.captions and not vision:
        print("--captions: set STUDIO_VISION_MODEL to a local Ollama vision model (e.g. one you pulled)",
              file=sys.stderr)
        sys.exit(2)
    rel = a.video.resolve().relative_to(ROOT).as_posix() if a.video.resolve().is_relative_to(ROOT) else a.video.as_posix()
    if a.merge and a.merge.resolve() == a.out.resolve():
        sys.exit(f"--out is the --merge list {a.merge}; it is never overwritten (pick a new name)")
    if a.out.exists():
        sys.exit(f"{a.out} exists; never overwritten (pick a new name)")
    items = moments(a.video, a.session, a.top, a.prefix, rel, vision)
    doc = {"items": items}
    if a.merge:
        doc = json.loads(a.merge.read_text(encoding="utf-8"))
        hand = doc["items"]
        doc["items"], missed = merge_moments(hand, items, rel)
        for old, i in zip(hand, doc["items"]):
            if i is not old:
                print(f"{i.get('id', '?')}: peak {i['peak']} s, end {i['end']} s")
        if not any(i.get("file") == rel for i in doc["items"]):
            print(f"no item of {a.merge} uses {rel}; nothing merged")
        if missed:
            print(f"no peak in their window, left as they were: {', '.join(missed)}")
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps(doc, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{len(items)} moments -> {a.out}")


if __name__ == "__main__":
    if "--check" in sys.argv:
        check()
    else:
        main()
