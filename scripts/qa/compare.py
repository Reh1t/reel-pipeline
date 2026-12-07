"""Compare a candidate render against a reference (the gold master), frame by frame and second by second.

  .venv/Scripts/python.exe scripts/qa/compare.py <reference.mp4> <candidate.mp4> <out_dir> [--fps 5]

Picture: both videos are sampled at --fps (grayscale 320x180). For every reference frame the best
matching candidate frame within +/-MAX_SHIFT s is found (timing may drift), scored with SSIM.
Sound: log-mel spectrogram slices of 1 s, cosine similarity, same alignment search.
Writes <out_dir>/compare.json and worst.jpg (reference | candidate pairs for the worst moments).
"""
from __future__ import annotations

import argparse
import json
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import uniform_filter

W, H = 320, 180
MAX_SHIFT = 2.5


def frames(video: Path, fps: float) -> np.ndarray:
    raw = subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-i", str(video), "-vf",
                          f"fps={fps},scale={W}:{H},format=gray", "-f", "rawvideo", "-"],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.uint8).reshape(-1, H, W).astype(np.float32)


def ssim(a: np.ndarray, b: np.ndarray) -> float:
    c1, c2 = (0.01 * 255) ** 2, (0.03 * 255) ** 2
    mu_a, mu_b = uniform_filter(a, 7), uniform_filter(b, 7)
    va = uniform_filter(a * a, 7) - mu_a ** 2
    vb = uniform_filter(b * b, 7) - mu_b ** 2
    cov = uniform_filter(a * b, 7) - mu_a * mu_b
    s = ((2 * mu_a * mu_b + c1) * (2 * cov + c2)) / ((mu_a ** 2 + mu_b ** 2 + c1) * (va + vb + c2))
    return float(s.mean())


def mel(video: Path) -> tuple[np.ndarray, float]:
    import librosa
    with tempfile.TemporaryDirectory() as td:
        wav = Path(td) / "a.wav"
        subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(video), "-vn",
                        "-ac", "1", "-ar", "22050", str(wav)], check=True)
        y, sr = librosa.load(str(wav), sr=22050)
    hop = 441  # 20 ms
    m = librosa.power_to_db(librosa.feature.melspectrogram(y=y, sr=sr, n_fft=2048, hop_length=hop, n_mels=64))
    return m, sr / hop


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("reference", type=Path)
    ap.add_argument("candidate", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--fps", type=float, default=5.0)
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)

    R, C = frames(a.reference, a.fps), frames(a.candidate, a.fps)
    k = int(MAX_SHIFT * a.fps)
    vis = []
    for i in range(len(R)):
        lo, hi = max(0, i - k), min(len(C), i + k + 1)
        scores = [ssim(R[i], C[j]) for j in range(lo, hi)]
        j = lo + int(np.argmax(scores))
        vis.append({"t": round(i / a.fps, 2), "ssim": round(max(scores), 3), "cand_t": round(j / a.fps, 2)})

    mr, fr = mel(a.reference)
    mc, _ = mel(a.candidate)
    win, step = int(fr), int(fr)  # 1 s slices
    kk = int(MAX_SHIFT * fr)
    aud = []
    for s in range(0, mr.shape[1] - win, step):
        ref = mr[:, s:s + win].ravel()
        ref = ref - ref.mean()
        best, best_off = -1.0, 0
        for off in range(-kk, kk + 1, 5):
            c0 = s + off
            if c0 < 0 or c0 + win > mc.shape[1]:
                continue
            cand = mc[:, c0:c0 + win].ravel()
            cand = cand - cand.mean()
            sim = float(ref @ cand / (np.linalg.norm(ref) * np.linalg.norm(cand) + 1e-9))
            if sim > best:
                best, best_off = sim, off
        aud.append({"t": round(s / fr, 1), "sim": round(best, 3), "shift_s": round(best_off / fr, 2)})

    v = np.array([x["ssim"] for x in vis])
    au = np.array([x["sim"] for x in aud])
    summary = {
        "reference": str(a.reference), "candidate": str(a.candidate),
        "duration_ref": round(len(R) / a.fps, 2), "duration_cand": round(len(C) / a.fps, 2),
        "visual_ssim_mean": round(float(v.mean()), 3), "visual_ssim_p10": round(float(np.percentile(v, 10)), 3),
        "visual_share_ge_0_9": round(float((v >= 0.9).mean()), 3),
        "audio_sim_mean": round(float(au.mean()), 3), "audio_sim_p10": round(float(np.percentile(au, 10)), 3),
        "worst_visual": sorted(vis, key=lambda x: x["ssim"])[:8],
        "worst_audio": sorted(aud, key=lambda x: x["sim"])[:6],
        "visual": vis, "audio": aud,
    }
    (a.out / "compare.json").write_text(json.dumps(summary, indent=1), encoding="utf-8")

    # side-by-side strip of the worst visual moments (full colour, reference left)
    tiles = []
    with tempfile.TemporaryDirectory() as td:
        for n, w in enumerate(sorted(summary["worst_visual"], key=lambda x: x["t"])):
            pair = []
            for vid, t in ((a.reference, w["t"]), (a.candidate, w["cand_t"])):
                fp = Path(td) / f"{n}_{len(pair)}.png"
                subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-ss", str(t), "-i",
                                str(vid), "-frames:v", "1", "-vf", "scale=480:270", str(fp)], check=True)
                pair.append(Image.open(fp).convert("RGB"))
            row = Image.new("RGB", (960, 270))
            row.paste(pair[0], (0, 0))
            row.paste(pair[1], (480, 0))
            tiles.append(row)
    if tiles:
        sheet = Image.new("RGB", (960, 270 * len(tiles)))
        for n, t in enumerate(tiles):
            sheet.paste(t, (0, 270 * n))
        sheet.save(a.out / "worst.jpg", quality=85)

    print(f"visual SSIM mean {summary['visual_ssim_mean']} (p10 {summary['visual_ssim_p10']}, "
          f"{summary['visual_share_ge_0_9']:.0%} of frames >= 0.9) | audio sim mean "
          f"{summary['audio_sim_mean']} (p10 {summary['audio_sim_p10']}) | "
          f"duration {summary['duration_ref']}s vs {summary['duration_cand']}s")
    print("worst visual:", [(w["t"], w["ssim"]) for w in summary["worst_visual"]])
    print("worst audio:", [(w["t"], w["sim"]) for w in summary["worst_audio"]])


if __name__ == "__main__":
    main()
