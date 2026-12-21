"""Scene timing that needs the voice lengths: runs inside voice.py once each scene's seconds are known.

  python pipeline/timing.py --check   (self-check, no media)
"""
from __future__ import annotations

import sys
from typing import Any, Callable


def continue_clips(scenes: list[dict[str, Any]]) -> None:
    """A scene marked `continues` plays on from where the scene before it stopped in the same clip,
    so a result's follow-up never replays frames the viewer just saw."""
    for prev, scene in zip(scenes, scenes[1:]):
        stop = round(float(prev.get("startAtSec") or 0) + float(prev.get("seconds") or 0)
                     * float(prev.get("playbackRate") or 1), 3)
        if scene.get("continues") and prev.get("src") and prev.get("src") == scene.get("src"):
            scene["startAtSec"] = stop
        over = scene.get("over")
        if isinstance(over, dict) and prev.get("src") and over.get("src") == prev.get("src"):
            # The end card's background holds the last clip's last frame, never past the moment's end (menus follow).
            end = prev.get("momentEndSec")
            over["atSec"] = min(stop, float(end)) if end is not None else stop


LEAD_SEC = 0.25  # "during": the voice starts this long into the clip
PRE_PEAK_SEC = 1.0  # "on-peak": the clip starts this long before the hit (the build-up)
CALL_AFTER_SEC = 0.25  # the call comes just after the hit: the footage duck (6 frames before speech) never mutes it
BEFORE_GAP_SEC = 0.2  # "before": the line ends this long before the hit
FIRST_PAYOFF_SEC = 3.0  # short-form: the first hit lands by ~3 s, so the first on-peak build-up shrinks to fit
MIN_PRE_PEAK_SEC = 0.4  # the shortest build-up that still shows the swing before the hit


def place_voice(lands: str, at: float, peak: float | None, end: float | None, duration: float,
                rec_len: float, pause_after: float = 0.0, pre_peak: float = PRE_PEAK_SEC) -> dict[str, float]:
    """Where the clip starts (startAtSec, in the recording), when the voice starts in the scene (voiceLeadSec)
    and how long the scene runs, so the line lands during, on or just before the evidence's peak."""
    if lands == "on-peak" and peak is not None:
        start = max(0.0, peak - pre_peak)
        lead = peak - start + CALL_AFTER_SEC
    elif lands == "before" and peak is not None:
        start = at
        lead = max(0.0, peak - at - duration - BEFORE_GAP_SEC)
    else:
        start, lead = at, LEAD_SEC
    seconds = max(lead + duration + pause_after, (end if end is not None else start + 2.0) - start)
    over = start + seconds - rec_len
    if over > 0 and lands not in ("on-peak", "before"):
        # Past the recording's end: start the clip (and the line with it) earlier.
        start -= min(over, start)
    # shortcut: a line tied to a peak in the last second may run past the recording (the last frame holds);
    # record a little longer after the moment if that shows.
    return {"startAtSec": round(start, 3), "voiceLeadSec": round(max(0.0, lead), 3), "seconds": round(seconds, 3)}


def place_scenes(scenes: list[dict[str, Any]], rec_len: Callable[[str], float]) -> None:
    """Apply place_voice to scenes that say how their line lands (set by the studio from the story format).
    Word timings move with the voice; rec_len(src) is the recording's length in seconds.
    Each placed scene keeps to its maxSec here, so the first hit's build-up can be cut to land by FIRST_PAYOFF_SEC."""
    t, first = 0.0, True
    for s in scenes:
        if s.get("lands") and not s.get("continues") and s.get("src"):
            pre = PRE_PEAK_SEC
            if s["lands"] == "on-peak" and s.get("peakAtSec") is not None and first:
                pre, first = max(MIN_PRE_PEAK_SEC, min(PRE_PEAK_SEC, FIRST_PAYOFF_SEC - t)), False
            dur = float(s.get("audioDuration") or 0)
            pause = max(0.0, float(s["seconds"]) - dur)
            p = place_voice(s["lands"], float(s.get("startAtSec") or 0), s.get("peakAtSec"), s.get("momentEndSec"),
                            dur, rec_len(s["src"]), pause, pre)
            s.update(p)
            cap_scenes([s])
            lead = p["voiceLeadSec"]
            if s.get("wordTimings"):
                s["wordTimings"] = [{**w, "start": w["start"] + lead, "end": w["end"] + lead}
                                    for w in s["wordTimings"]]
        t += float(s.get("seconds") or 0)


def cap_scenes(scenes: list[dict[str, Any]]) -> None:
    """A scene with maxSec (a story format's end card) keeps to it: the tail after the real voice gives way,
    the spoken line is never cut."""
    for s in scenes:
        if s.get("maxSec"):
            said = float(s.get("voiceLeadSec") or 0) + float(s.get("audioDuration") or 0)
            s["seconds"] = round(min(float(s["seconds"]), max(float(s["maxSec"]), said)), 3)


def media_seconds(path: str) -> float:
    """A media file's length (ffprobe); 0 when it can't be read."""
    import subprocess

    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                       capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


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
    e = [{"src": "a.mp4", "startAtSec": 16.4, "seconds": 2.5}, {"type": "end-card", "over": {"src": "a.mp4"}}]
    continue_clips(e)
    assert e[1]["over"]["atSec"] == 18.9, e[1]
    e[0]["momentEndSec"] = 18.0
    continue_clips(e)
    assert e[1]["over"]["atSec"] == 18.0, "holds at the moment's end"
    # maxSec: the tail gives way so the scene keeps to its beat's length; the spoken line is never cut.
    m = [{"seconds": 2.8, "audioDuration": 2.3, "maxSec": 2.5}, {"seconds": 2.9, "audioDuration": 2.7, "maxSec": 2.5},
         {"seconds": 4.0, "audioDuration": 1.0}]
    cap_scenes(m)
    assert [x["seconds"] for x in m] == [2.5, 2.7, 4.0], m
    # on-peak: the call lands on the hit, the clip starts 1 s before it.
    p = place_voice("on-peak", at=11, peak=17.4, end=19.5, duration=0.6, rec_len=30, pause_after=0.8)
    assert p["startAtSec"] == 16.4 and abs(p["voiceLeadSec"] - 1.25) < 1e-6 and p["seconds"] >= 2.55, p
    # clamps at recording edges: never before 0, never past the end, and the call still lands on the hit.
    p = place_voice("on-peak", at=0, peak=0.2, end=1.0, duration=0.5, rec_len=30)
    assert p["startAtSec"] == 0 and abs(p["voiceLeadSec"] - 0.45) < 1e-6, p
    p = place_voice("on-peak", at=28, peak=29.9, end=30, duration=0.6, rec_len=30, pause_after=0.8)
    assert abs(p["startAtSec"] + p["voiceLeadSec"] - 30.15) < 1e-6, "the call stays on the hit"
    p = place_voice("during", at=28, peak=None, end=30, duration=3.0, rec_len=30)
    assert p["startAtSec"] + p["seconds"] <= 30 + 1e-6 and p["startAtSec"] < 28, p
    # a long line on a short moment: the scene lasts for the whole line.
    p = place_voice("during", at=5, peak=None, end=6.5, duration=4.0, rec_len=30)
    assert p["seconds"] >= 4.25 and p["startAtSec"] == 5, p
    # before: the line ends just before the peak.
    p = place_voice("before", at=10, peak=14, end=16, duration=2.0, rec_len=30)
    assert abs(p["startAtSec"] + p["voiceLeadSec"] + 2.0 - 13.8) < 1e-6, p
    # first payoff by 3 s: the stakes scene keeps to its cap (not the idle moment), the first hit gets a short build-up.
    g = [{"src": "a.mp4", "lands": "during", "startAtSec": 0.68, "momentEndSec": 5.18, "audioDuration": 2.2,
          "seconds": 2.6, "maxSec": 2.6},
         {"src": "a.mp4", "lands": "on-peak", "startAtSec": 3.84, "peakAtSec": 5.34, "momentEndSec": 8.34,
          "audioDuration": 0.6, "seconds": 1.4},
         {"src": "a.mp4", "lands": "on-peak", "startAtSec": 14.94, "peakAtSec": 16.44, "audioDuration": 0.6,
          "seconds": 1.4}]
    place_scenes(g, lambda _: 30.0)
    assert g[0]["seconds"] == 2.6 and g[0]["seconds"] >= g[0]["voiceLeadSec"] + 2.2, g[0]
    payoff = g[0]["seconds"] + g[1]["peakAtSec"] - g[1]["startAtSec"]
    assert payoff <= FIRST_PAYOFF_SEC + 1e-6 and g[1]["peakAtSec"] - g[1]["startAtSec"] >= MIN_PRE_PEAK_SEC - 1e-6, g[1]
    assert g[2]["startAtSec"] == 15.44, "later hits keep the full build-up"
    # a long line is never cut by the cap, even with its lead-in.
    c = [{"seconds": 3.0, "audioDuration": 2.5, "voiceLeadSec": 0.25, "maxSec": 2.0}]
    cap_scenes(c)
    assert c[0]["seconds"] == 2.75, c
    print("timing check ok")


if __name__ == "__main__":
    if "--check" in sys.argv:
        check()
