"""Master a rendered video's audio to -14 LUFS with true peak <= -1.5 dBTP (video stream copied).

  .venv/Scripts/python.exe scripts/master_audio.py <in.mp4> [<out.mp4>]   (default: in place)

Pass 1 measures loudness. Pass 2 applies the gain to reach the target, then a limiter at 4x
sample rate (so inter-sample "true" peaks are caught), then measures the result and re-aims
(gain for loudness, ceiling for peaks) until both are in spec.
A single loudnorm pass overshoots: it measured -0.7 to +0.1 dBTP on our renders (2026-12-05).
"""
from __future__ import annotations

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

TARGET_I = -14.0
TARGET_TP = -1.5
LRA = 11.0
LIMIT_DB = -2.0  # limiter ceiling, a little under the target to absorb resampling error


def ffmpeg(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(["ffmpeg", "-hide_banner", "-nostats", *args],
                          capture_output=True, text=True, encoding="utf-8", errors="replace")


def measure_loudnorm(src: Path) -> dict:
    p = ffmpeg("-i", str(src), "-vn", "-af",
               f"loudnorm=I={TARGET_I}:TP={TARGET_TP}:LRA={LRA}:print_format=json", "-f", "null", "-")
    m = re.search(r"\{[^{}]*\"input_i\"[^{}]*\}", p.stderr, re.S)
    if not m:
        raise RuntimeError(f"loudnorm measure failed:\n{p.stderr[-800:]}")
    return json.loads(m.group(0))


def measure_final(src: Path) -> tuple[float, float]:
    """Integrated LUFS and true peak (dBTP) via ebur128."""
    p = ffmpeg("-i", str(src), "-vn", "-af", "ebur128=peak=true", "-f", "null", "-")
    summary = p.stderr[p.stderr.rfind("Summary:"):]
    i = float(re.search(r"I:\s+(-?[\d.]+) LUFS", summary).group(1))
    tp = float(re.search(r"Peak:\s+(-?[\d.]+) dBFS", summary).group(1))
    return i, tp


def master(src: Path, dst: Path, tries: int = 4) -> tuple[float, float]:
    """Plain gain to the loudness target, then a 4x-oversampled limiter; re-aim until both hold.

    A plain gain (not loudnorm) in the second pass: linear loudnorm cuts its own gain to honour
    its TP target (landed at -15.3 LUFS on 2026-12-06), and limiting then costs ~0.5-1 LU,
    which the next try adds back.
    """
    m = measure_loudnorm(src)
    gain = TARGET_I - float(m["input_i"])
    ceiling = LIMIT_DB
    tmp = dst.with_suffix(".master.mp4")
    i = tp = 0.0
    for _ in range(tries):
        af = (f"volume={gain:.2f}dB,aresample=192000,"
              f"alimiter=limit={10 ** (ceiling / 20):.4f}:attack=1:release=50:level=false,aresample=48000")
        p = ffmpeg("-y", "-i", str(src), "-map", "0:v?", "-map", "0:a", "-c:v", "copy", "-af", af,
                   "-c:a", "aac", "-b:a", "192k", str(tmp))
        if p.returncode != 0:
            raise RuntimeError(f"mastering failed:\n{p.stderr[-800:]}")
        i, tp = measure_final(tmp)
        if abs(i - TARGET_I) <= 0.3 and tp <= TARGET_TP:
            break
        gain += TARGET_I - i
        if tp > TARGET_TP:
            ceiling -= tp - TARGET_TP + 0.1
    shutil.move(str(tmp), str(dst))
    return i, tp


def main() -> None:
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    src = Path(sys.argv[1])
    dst = Path(sys.argv[2]) if len(sys.argv) == 3 else src
    i, tp = master(src, dst)
    ok = TARGET_I - 1 <= i <= TARGET_I + 1 and tp <= TARGET_TP
    print(f"Mastered {dst.name}: {i:.1f} LUFS, true peak {tp:.1f} dBTP {'OK' if ok else 'OUT OF SPEC'}")
    sys.exit(0 if ok else 1)


if __name__ == "__main__":
    main()
