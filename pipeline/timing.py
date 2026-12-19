"""Scene timing that needs the voice lengths: runs inside voice.py once each scene's seconds are known.

  python pipeline/timing.py --check   (self-check, no media)
"""
from __future__ import annotations

import sys
from typing import Any


def continue_clips(scenes: list[dict[str, Any]]) -> None:
    """A scene marked `continues` plays on from where the scene before it stopped in the same clip,
    so a result's follow-up never replays frames the viewer just saw."""
    for prev, scene in zip(scenes, scenes[1:]):
        if scene.get("continues") and prev.get("src") and prev.get("src") == scene.get("src"):
            rate = float(prev.get("playbackRate") or 1)
            scene["startAtSec"] = round(float(prev.get("startAtSec") or 0) + float(prev["seconds"]) * rate, 3)


def check() -> None:
    s = [
        {"src": "a.mp4", "startAtSec": 16.4, "seconds": 1.2},
        {"src": "a.mp4", "startAtSec": 16.4, "seconds": 2.0, "continues": True},
        {"src": "a.mp4", "startAtSec": 3.0, "seconds": 2.0},
        {"src": "b.mp4", "seconds": 2.0, "continues": True},
    ]
    continue_clips(s)
    assert s[1]["startAtSec"] == 17.6, s[1]
    assert s[2]["startAtSec"] == 3.0, "only scenes marked continues move"
    assert "startAtSec" not in s[3], "another clip never continues"
    print("timing check ok")


if __name__ == "__main__":
    if "--check" in sys.argv:
        check()
