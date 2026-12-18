"""Reference-video breakdown (build-time tool, fully local).

Turns one reference video into measurable structure:
  - shot list (cut detection from per-frame scene scores)
  - contact sheet (timestamped grid), shot sheet (first/mid/last per shot)
  - transition strips (frames around every cut)
  - motion energy + static holds, light/dark rhythm, per-shot palette
  - audio: loudness, true peak, tempo/beats, onsets, spectrogram

Usage:
  .venv/Scripts/python.exe scripts/refs/breakdown.py <video> <out_dir> [--cut 0.28] [--crop w:h:x:y]

--crop measures only that box (ffmpeg crop syntax), for a film shown inside a post (a frame in a frame):
on the whole post, cut detection misses most cuts. The cropped copy is kept as <out_dir>/cropped.mp4.

Output images contain frames of third-party videos: keep <out_dir> OUTSIDE the repo.
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

SAMPLE_FPS = 10  # analysis frame rate
THUMB_W = 320


def run(cmd: list[str]) -> subprocess.CompletedProcess:
    return subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")


def probe(video: Path) -> dict:
    p = run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(video)])
    d = json.loads(p.stdout)
    v = next(s for s in d["streams"] if s["codec_type"] == "video")
    num, den = v["r_frame_rate"].split("/")
    return {
        "duration": float(d["format"]["duration"]),
        "width": v["width"],
        "height": v["height"],
        "fps": round(float(num) / float(den), 3),
        "has_audio": any(s["codec_type"] == "audio" for s in d["streams"]),
    }


def scene_scores(video: Path) -> list[tuple[float, float]]:
    """(time, scene_score) for every source frame."""
    p = run(["ffmpeg", "-hide_banner", "-i", str(video), "-an", "-vf",
             "scale=320:-2,select='gte(scene,0)',metadata=print", "-f", "null", "-"])
    out, t = [], None
    for line in p.stderr.splitlines():
        m = re.search(r"pts_time:([\d.]+)", line)
        if m:
            t = float(m.group(1))
        m = re.search(r"lavfi\.scene_score=([\d.]+)", line)
        if m and t is not None:
            out.append((t, float(m.group(1))))
    return out


def detect_cuts(scores, thresh: float, min_gap: float = 0.25) -> list[float]:
    cuts: list[float] = []
    for t, s in scores:
        if s >= thresh and (not cuts or t - cuts[-1] >= min_gap):
            cuts.append(round(t, 3))
    return cuts


def luma_cuts(luma: list[float], fps: float = SAMPLE_FPS, jump: float = 40, window_sec: float = 0.5) -> list[float]:
    """Cuts the scene score misses: a quick fade to or from a flat card (brightness jumps by `jump` within
    window_sec). A slow fade over seconds is not a cut."""
    w = max(1, round(window_sec * fps))
    cuts: list[float] = []
    i = 0
    while i + w < len(luma):
        if abs(luma[i + w] - luma[i]) >= jump:
            # the cut is where the change is fastest inside the window
            k = max(range(i, i + w), key=lambda j: abs(luma[j + 1] - luma[j]))
            t = round((k + 1) / fps, 2)
            if not cuts or t - cuts[-1] > window_sec:  # one fade is one cut
                cuts.append(t)
            i += w + 1
        else:
            i += 1
    return cuts


def merge_cuts(a: list[float], b: list[float], min_gap: float = 0.4) -> list[float]:
    out: list[float] = []
    for t in sorted(a + b):
        if not out or t - out[-1] >= min_gap:
            out.append(t)
    return out


def self_check() -> None:
    flat = [245.0] * 20 + [245 - 125 * k / 3 for k in range(1, 4)] + [120.0] * 20  # 0.3 s fade to a card
    assert len(luma_cuts(flat)) == 1 and abs(luma_cuts(flat)[0] - 2.1) < 0.25, luma_cuts(flat)
    slow = [245 - 125 * k / 30 for k in range(31)] + [120.0] * 10  # a 3 s fade is not a cut
    assert luma_cuts(slow) == [], luma_cuts(slow)
    assert merge_cuts([1.0, 5.0], [1.2, 3.0]) == [1.0, 3.0, 5.0]
    print("breakdown check ok")


def extract_frames(video: Path, tmp: Path) -> list[Path]:
    run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(video), "-vf",
         f"fps={SAMPLE_FPS},scale={THUMB_W}:-2", "-q:v", "3", str(tmp / "f_%05d.jpg")])
    return sorted(tmp.glob("f_*.jpg"))


def frame_at(frames: list[Path], t: float) -> Path:
    i = int(round(t * SAMPLE_FPS))
    return frames[max(0, min(len(frames) - 1, i))]


def font(size: int):
    for f in ("C:/Windows/Fonts/consola.ttf", "C:/Windows/Fonts/arial.ttf"):
        try:
            return ImageFont.truetype(f, size)
        except OSError:
            pass
    return ImageFont.load_default()


def label(img: Image.Image, text: str) -> Image.Image:
    img = img.convert("RGB")
    d = ImageDraw.Draw(img)
    f = font(14)
    w = d.textlength(text, font=f)
    d.rectangle([0, 0, w + 8, 20], fill=(0, 0, 0))
    d.text((4, 2), text, fill=(255, 255, 0), font=f)
    return img


def grid(tiles: list[Image.Image], cols: int, pad: int = 4, bg=(30, 30, 30)) -> Image.Image:
    if not tiles:
        return Image.new("RGB", (10, 10), bg)
    w, h = tiles[0].size
    rows = (len(tiles) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * (w + pad) + pad, rows * (h + pad) + pad), bg)
    for i, tile in enumerate(tiles):
        r, c = divmod(i, cols)
        sheet.paste(tile.resize((w, h)), (pad + c * (w + pad), pad + r * (h + pad)))
    return sheet


def palette(img: Image.Image, k: int = 4) -> list[str]:
    q = img.convert("RGB").resize((96, 96)).quantize(colors=k, method=Image.Quantize.MEDIANCUT)
    pal = q.getpalette()[: k * 3]
    counts = sorted(q.getcolors(), reverse=True)
    return ["#%02x%02x%02x" % tuple(pal[idx * 3: idx * 3 + 3]) for _, idx in counts[:k]]


def audio_stats(video: Path, out: Path) -> dict:
    res: dict = {}
    p = run(["ffmpeg", "-hide_banner", "-i", str(video), "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"])
    tail = p.stderr[p.stderr.rfind("Summary:"):]
    for key, pat in (("lufs", r"I:\s+(-?[\d.]+) LUFS"), ("lra", r"LRA:\s+([\d.]+) LU"),
                     ("true_peak_dbtp", r"Peak:\s+(-?[\d.]+) dBFS")):
        m = re.search(pat, tail)
        if m:
            res[key] = float(m.group(1))
    run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(video), "-lavfi",
         "showspectrumpic=s=1600x400:legend=1:scale=log", str(out / "spectrogram.png")])
    wav = out / "_audio.wav"
    run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(video), "-vn", "-ac", "1", "-ar", "22050", str(wav)])
    try:
        import librosa
        y, sr = librosa.load(str(wav), sr=22050)
        tempo, beats = librosa.beat.beat_track(y=y, sr=sr)
        # librosa.onset_detect's numba peak_pick segfaults on this machine; use scipy instead
        from scipy.signal import find_peaks
        env = librosa.onset.onset_strength(y=y, sr=sr)
        pk, _ = find_peaks(env, height=float(np.mean(env) + np.std(env)), distance=int(0.08 * sr / 512))
        onsets = librosa.frames_to_time(pk, sr=sr)
        rms = librosa.feature.rms(y=y)[0]
        rt = librosa.times_like(rms, sr=sr)
        res["tempo_bpm"] = round(float(np.atleast_1d(tempo)[0]), 1)
        res["beat_times"] = [round(float(b), 2) for b in librosa.frames_to_time(beats, sr=sr)]
        res["onset_times"] = [round(float(o), 2) for o in onsets]
        res["onsets_per_sec"] = round(len(onsets) / max(len(y) / sr, 1e-6), 2)  # audio accent density
        # loudness envelope at 4 Hz, dB, for sync/dynamics reading
        step = max(1, int(len(rms) / (len(y) / sr * 4)))
        res["rms_db_4hz"] = [round(float(20 * np.log10(max(v, 1e-6))), 1) for v in rms[::step]]
        res["rms_times_4hz"] = [round(float(x), 2) for x in rt[::step]]
    finally:
        wav.unlink(missing_ok=True)
    return res


def _block_max(diff: np.ndarray, n: int = 4) -> float:
    h, w = diff.shape
    return max(float(diff[r * h // n:(r + 1) * h // n, c * w // n:(c + 1) * w // n].mean()) for r in range(n) for c in range(n))


def analyze(video: Path, out: Path, cut: float = 0.28, sheet_fps: float = 0, crop: str = "") -> dict:
    """Run the full breakdown; writes sheets + summary.json/.md into `out`, returns the summary."""
    out.mkdir(parents=True, exist_ok=True)
    if crop:
        cropped = out / "cropped.mp4"
        p = run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(video), "-vf", f"crop={crop}",
                 "-c:v", "libx264", "-crf", "16", "-preset", "veryfast", "-c:a", "copy", str(cropped)])
        if p.returncode != 0:
            raise SystemExit(f"[breakdown] crop {crop} failed: {p.stderr.strip()[-400:]}")
        video = cropped
    a = argparse.Namespace(video=video, out=out, cut=cut, sheet_fps=sheet_fps)

    info = probe(a.video)
    scores = scene_scores(a.video)
    cuts = detect_cuts(scores, a.cut)
    tmp = Path(tempfile.mkdtemp(prefix="bd_"))
    try:
        frames = extract_frames(a.video, tmp)
        arrs = [np.asarray(Image.open(f).convert("L"), dtype=np.float32) for f in frames]
        luma = [float(x.mean()) for x in arrs]
        cuts = merge_cuts(cuts, luma_cuts(luma))
        motion = [0.0] + [float(np.abs(arrs[i] - arrs[i - 1]).mean()) for i in range(1, len(arrs))]
        # Busiest region of a 4x4 grid: a line drawing across one corner of a white frame is motion a viewer
        # sees, even though it barely moves the whole-frame average.
        local = [0.0] + [_block_max(np.abs(arrs[i] - arrs[i - 1])) for i in range(1, len(arrs))]

        # static holds: runs where frame-to-frame change is ~zero everywhere
        holds, start = [], None
        for i, m in enumerate(motion + [99]):
            if m < 0.6 and (i >= len(local) or local[i] < 2.4):
                start = i if start is None else start
            elif start is not None:
                dur = (i - start) / SAMPLE_FPS
                if dur >= 0.8:
                    holds.append({"start": round(start / SAMPLE_FPS, 2), "dur": round(dur, 2)})
                start = None

        # shots
        bounds = [0.0] + cuts + [info["duration"]]
        shots = []
        tiles_shot = []
        for i in range(len(bounds) - 1):
            s, e = bounds[i], bounds[i + 1]
            if e - s < 0.05:
                continue
            ts = [s + 0.05, (s + e) / 2, max(s, e - 0.1)]
            imgs = [Image.open(frame_at(frames, t)) for t in ts]
            i0, i1 = int(s * SAMPLE_FPS), max(int(s * SAMPLE_FPS) + 1, int(e * SAMPLE_FPS))
            shots.append({
                "n": len(shots) + 1, "start": round(s, 2), "end": round(e, 2), "dur": round(e - s, 2),
                "luma": round(float(np.mean(luma[i0:i1] or [0])), 1),
                "motion": round(float(np.mean(motion[i0:i1] or [0])), 2),
                "palette": palette(imgs[1]),
            })
            for t, im in zip(ts, imgs):
                tiles_shot.append(label(im, f"#{len(shots)} {t:5.2f}s"))
        grid(tiles_shot, cols=3).save(a.out / "shots.jpg", quality=85)

        # contact sheet
        sfps = a.sheet_fps or (2 if info["duration"] <= 40 else 1)
        tiles = []
        t = 0.0
        while t < info["duration"]:
            tiles.append(label(Image.open(frame_at(frames, t)), f"{t:5.1f}s"))
            t += 1 / sfps
        cols = 6 if info["width"] >= info["height"] else 8
        grid(tiles, cols=cols).save(a.out / "contact.jpg", quality=85)

        # transition strips: +/-0.3 s around each cut
        rows = []
        for c in cuts:
            row = [label(Image.open(frame_at(frames, c + d)), f"{c + d:5.2f}") for d in np.arange(-0.3, 0.31, 0.1)]
            rows.extend(row)
        if rows:
            grid(rows, cols=7).save(a.out / "transitions.jpg", quality=85)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    audio = audio_stats(a.video, a.out) if info["has_audio"] else {}
    summary = {
        "video": a.video.name, **info, "cut_threshold": a.cut, "crop": crop or None,
        "shot_count": len(shots),
        "avg_shot_sec": round(info["duration"] / max(1, len(shots)), 2),
        "cuts": cuts, "shots": shots, "static_holds": holds,
        "luma_10hz": [round(x, 1) for x in luma], "motion_10hz": [round(x, 2) for x in motion],
        "audio": audio,
    }
    (a.out / "summary.json").write_text(json.dumps(summary, indent=1), encoding="utf-8")

    lines = [f"# {a.video.name}", "",
             f"{info['width']}x{info['height']} @ {info['fps']} fps, {info['duration']:.2f}s, "
             f"{len(shots)} shots (avg {summary['avg_shot_sec']}s)", ""]
    if audio:
        lines += [f"Audio: {audio.get('lufs')} LUFS, TP {audio.get('true_peak_dbtp')} dBTP, "
                  f"~{audio.get('tempo_bpm')} BPM, {len(audio.get('onset_times', []))} onsets "
                  f"({audio.get('onsets_per_sec')}/s)", ""]
    lines += ["| # | start | dur | luma | motion | palette |", "|---|---|---|---|---|---|"]
    lines += [f"| {s['n']} | {s['start']} | {s['dur']} | {s['luma']} | {s['motion']} | {' '.join(s['palette'])} |" for s in shots]
    lines += ["", "Static holds >=0.8s: " + (", ".join(f"{h['start']}s ({h['dur']}s)" for h in holds) or "none")]
    (a.out / "summary.md").write_text("\n".join(lines), encoding="utf-8")
    summary["_report"] = "\n".join(lines)
    return summary


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("video", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--cut", type=float, default=0.28, help="scene-score threshold for a cut")
    ap.add_argument("--sheet-fps", type=float, default=0, help="contact sheet rate (0 = auto)")
    ap.add_argument("--crop", default="", help="measure only this box, ffmpeg crop w:h:x:y (a film inside a post)")
    a = ap.parse_args()
    print(analyze(a.video, a.out, a.cut, a.sheet_fps, a.crop)["_report"])


if __name__ == "__main__":
    if "--check" in sys.argv:
        self_check()
    else:
        main()
