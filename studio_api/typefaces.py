"""Which characters the vendored fonts can draw, so a plan fails its check instead of its render."""

from __future__ import annotations

import re
import unicodedata
from pathlib import Path

from studio_api.models import Layer, Shot
from studio_api.policy import strings

MANIFEST = Path(__file__).parents[1] / "src" / "fontManifest.ts"  # what the renderer loads (src/fonts.ts)
# Every face's unicode-range. A text gets Inter and the font of each script in it (scriptFonts in karaoke.ts),
# and the other families cover no more than Inter: together they are what a caption or a label can draw.
RANGES = [
    (int(lo, 16), int(hi or lo, 16))
    for lo, hi in re.findall(r"U\+([0-9A-F]+)(?:-([0-9A-F]+))?", MANIFEST.read_text("utf8"))
]


def undrawable(shot: Shot) -> list[str]:
    """The characters that fail a shot's render, each once: emoji, picture symbols and letters of other
    scripts that no vendored font has. Latin letters and maths signs may fall back to a system font: the
    same rule as noFallback in src/plan/karaoke.ts, tested on the same lines."""
    text = "\n".join(_drawn_text(x, shot.say) for x in shot.layers)
    return [c for c in dict.fromkeys(text) if _no_fallback(c) and not _covered(ord(c))]


def _drawn_text(layer: Layer, say: str) -> str:
    """What a block that refuses a missing character writes: the voice line, or a diagram's labels."""
    if layer.block == "caption.karaoke":
        return say
    return "\n".join(strings(layer.params)) if layer.block.startswith("diagram.") else ""


def _covered(code: int) -> bool:
    return any(lo <= code <= hi for lo, hi in RANGES)


def _no_fallback(char: str) -> bool:
    kind = unicodedata.category(char)
    return kind == "So" or (kind[0] == "L" and "LATIN" not in unicodedata.name(char, ""))
