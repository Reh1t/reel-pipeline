"""Consecutive frames of a rendered film around a moment, in one image: to judge a join or an action frame by frame.

    .venv/Scripts/python.exe scripts/motion/strip.py <film.mp4> <out.jpg> --at 4.2 [--len 24] [--step 2] [--width 270]

--at     start time in seconds (a join's first frame: beat start minus half the transition)
--len    how many source frames to cover (default 24 = 0.8 s at 30 fps)
--step   take every n-th frame (default 2)
--width  width of each cell in px (default 270, about phone size for 1080-wide video)

Look for: a pop (something appears or jumps in one frame), a dead stop, the old scene left around
the new one, text cut by a mask, an empty frame at the switch.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw


def fps_of(video: Path) -> float:
    out = subprocess.run(
        ["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate", "-of", "json", str(video)],
        capture_output=True, text=True, check=True,
    ).stdout
    num, den = json.loads(out)["streams"][0]["r_frame_rate"].split("/")
    return float(num) / float(den)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("video", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--at", type=float, required=True)
    ap.add_argument("--len", type=int, default=24)
    ap.add_argument("--step", type=int, default=2)
    ap.add_argument("--width", type=int, default=270)
    a = ap.parse_args()

    fps = fps_of(a.video)
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(
            ["ffmpeg", "-v", "error", "-ss", f"{a.at:.3f}", "-i", str(a.video), "-t", f"{a.len / fps:.4f}",
             "-vf", f"select='not(mod(n\\,{a.step}))',scale={a.width}:-2", "-vsync", "vfr", str(Path(tmp) / "f_%04d.png")],
            check=True,
        )
        frames = sorted(Path(tmp).glob("f_*.png"))
        if not frames:
            print("no frames: is --at inside the video?")
            return 1
        ims = [Image.open(f).convert("RGB") for f in frames]
        w, h = ims[0].size
        cols = min(len(ims), 6)
        rows = (len(ims) + cols - 1) // cols
        pad = 4
        sheet = Image.new("RGB", (cols * (w + pad) + pad, rows * (h + pad + 18) + pad), (24, 24, 28))
        draw = ImageDraw.Draw(sheet)
        for i, im in enumerate(ims):
            x = pad + (i % cols) * (w + pad)
            y = pad + (i // cols) * (h + pad + 18)
            sheet.paste(im, (x, y + 18))
            t = a.at + i * a.step / fps
            draw.text((x + 4, y + 3), f"{t:.2f}s  f{round(t * fps)}", fill=(220, 220, 220))
        a.out.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(a.out, quality=88)
    print(f"{a.out}  ({len(ims)} frames from {a.at:.2f}s, every {a.step})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
