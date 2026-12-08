#!/usr/bin/env python3
"""Pixel work for the brand kit (scripts/brand/brand-kit.mjs). Prints one JSON object.

  pixels.py palette <img> [<img> ...]   main colours of screenshots / app screens / a logo
  pixels.py logo <in> <out.png>         a single-colour-ready mark: keeps transparency, or keys out a
                                        plain background (an app icon's square), then trims
"""
from __future__ import annotations

import colorsys
import json
import sys
from pathlib import Path

from PIL import Image


def hexc(rgb) -> str:
    return "#{:02X}{:02X}{:02X}".format(*[int(v) for v in rgb[:3]])


def describe(rgb) -> dict:
    r, g, b = (v / 255 for v in rgb[:3])
    h, light, s = colorsys.rgb_to_hls(r, g, b)
    return {"hex": hexc(rgb), "hue": round(h * 360), "sat": round(s, 3), "light": round(light, 3)}


def palette(files: list[str]) -> dict:
    """Main colours over all images, weighted by area; transparent pixels are ignored."""
    counts: dict[tuple, float] = {}
    for f in files:
        im = Image.open(f).convert("RGBA")
        im.thumbnail((240, 240))
        rgb = Image.new("RGB", im.size, (255, 255, 255))
        rgb.paste(im, mask=im.split()[3])
        alpha = im.split()[3]
        q = rgb.quantize(colors=10, method=Image.Quantize.MEDIANCUT)
        pal = q.getpalette()
        px, ap = list(q.tobytes()), list(alpha.tobytes())
        total = sum(1 for a in ap if a > 128) or 1
        for idx, a in zip(px, ap):
            if a <= 128:
                continue
            c = tuple(pal[idx * 3: idx * 3 + 3])
            counts[c] = counts.get(c, 0) + 1 / total / len(files)
    colors = [{**describe(c), "share": round(w, 4)} for c, w in sorted(counts.items(), key=lambda kv: -kv[1]) if w >= 0.004]
    return {"colors": colors[:12]}


def _key_out(im: Image.Image, colour) -> None:
    """Make pixels close to `colour` transparent (soft edge), in place."""
    px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            d = max(abs(r - colour[0]), abs(g - colour[1]), abs(b - colour[2]))
            px[x, y] = (r, g, b, int(a * min(1.0, max(0.0, (d - 14) / 46))))


def _plate_colour(im: Image.Image):
    """The plate's colour when the image is a mark on a filled shape that reaches all four sides."""
    w, h = im.size
    p = max(2, min(w, h) // 30)
    spots = [(w // 2, p), (w // 2, h - 1 - p), (p, h // 2), (w - 1 - p, h // 2)]
    px = im.load()
    cols = [px[x, y] for x, y in spots]
    if any(c[3] < 200 for c in cols):
        return None
    mean = tuple(sum(c[i] for c in cols) / 4 for i in range(3))
    if max(max(abs(c[i] - mean[i]) for i in range(3)) for c in cols) > 24:
        return None
    # The plate must cover most of the picture, with something different (the mark) inside it.
    small = im.resize((64, 64), Image.Resampling.BOX)
    raw = small.tobytes()
    pixels = [tuple(raw[i:i + 4]) for i in range(0, len(raw), 4)]
    near = sum(1 for r, g, b, a in pixels if a > 200 and max(abs(r - mean[0]), abs(g - mean[1]), abs(b - mean[2])) <= 30)
    other = sum(1 for r, g, b, a in pixels if a > 200 and max(abs(r - mean[0]), abs(g - mean[1]), abs(b - mean[2])) > 60)
    return mean if near > 64 * 64 * 0.4 and other > 64 * 64 * 0.02 else None


def logo(src: str, out: str) -> dict:
    im = Image.open(src).convert("RGBA")
    alpha = im.split()[3]
    see_through = sum(1 for a in alpha.tobytes() if a < 20) / (im.width * im.height)
    keyed = False
    w0, h0 = im.size
    corners_clear = all(im.getpixel(pt)[3] < 20 for pt in [(0, 0), (w0 - 1, 0), (0, h0 - 1), (w0 - 1, h0 - 1)])
    if see_through < 0.05 and not corners_clear:
        # Opaque: an app icon or a logo on a plain background. Key out the background when all four
        # corners share one colour; otherwise the mark can't be separated safely.
        w, h = im.size
        p = max(2, min(w, h) // 40)
        corners = [im.crop(box).convert("RGB").resize((1, 1), Image.Resampling.BOX).getpixel((0, 0))
                   for box in [(0, 0, p, p), (w - p, 0, w, p), (0, h - p, p, h), (w - p, h - p, w, h)]]
        bg = tuple(sum(c[i] for c in corners) / 4 for i in range(3))
        spread = max(max(abs(c[i] - bg[i]) for i in range(3)) for c in corners)
        if spread > 24:
            return {"ok": False, "why": "the logo has no transparency and no plain background to remove; give an SVG or a transparent PNG"}
        _key_out(im, bg)
        keyed = True
    box = im.split()[3].point(lambda a: 255 if a > 24 else 0).getbbox()
    if not box:
        return {"ok": False, "why": "nothing left after removing the background"}
    im = im.crop(box)
    # An app icon is a mark on a plate (a filled, often rounded square). The video draws the logo as a
    # single-colour mask, so the plate would show as a solid block: remove it and keep the mark.
    plate = _plate_colour(im)
    if plate is not None:
        _key_out(im, plate)
        keyed = True
        box = im.split()[3].point(lambda a: 255 if a > 24 else 0).getbbox()
        if not box:
            return {"ok": False, "why": "the icon is a plain plate with no mark on it"}
        im = im.crop(box)
    im.thumbnail((1024, 1024))
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    im.save(out, "PNG", optimize=True)
    return {"ok": True, "keyed": keyed, "aspect": round(im.width / im.height, 4), "size": list(im.size), **palette([out])}


if __name__ == "__main__":
    cmd, *rest = sys.argv[1:]
    if cmd == "palette":
        print(json.dumps(palette(rest)))
    elif cmd == "logo":
        print(json.dumps(logo(rest[0], rest[1])))
    else:
        sys.exit(__doc__)
