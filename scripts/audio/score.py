"""Arrange the music bed to the video's story, from the scene timings in a resolved video script.

    score.py public/build/video.resolved.json      (writes public/build/music/score-<hash>.wav, points the script at it)

Runs only when the script asks for it: "music": {"track": "music/space-120bpm.wav", "arrange": true}.
The arrangement (all local, procedural, $0):
  hook      filtered pad + air, a riser into the next scene
  drop      on the 2nd scene: downbeat-aligned groove (pad, bass, drums) + a soft impact
  body      full groove
  break     drums and bass drop out one beat before the last scene
  close     the pad rings out under the end card and fades with the video
"""
from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "pipeline"))
import sfx  # noqa: E402

SR = sfx.SR
BEDS = {
    "music/space-120bpm.wav": dict(bars_spec=sfx._SPACE_BARS, seed=2031),
    "music/launch-120bpm.wav": dict(bars_spec=None, seed=2027),
}


def _loop_at(part: np.ndarray, n: int, anchor: int) -> np.ndarray:
    """Tile a loop over n samples so that the loop's start (a downbeat, first chord) lands on `anchor`."""
    idx = (np.arange(n) - anchor) % len(part)
    return part[idx]


def _ramp(n: int, points: list[tuple[float, float]]) -> np.ndarray:
    """Piecewise-linear gain envelope over n samples from (seconds, gain) points."""
    t = np.arange(n) / SR
    xs, ys = zip(*sorted(points))
    return np.interp(t, xs, ys)[:, None]


def arrange(bounds: list[float], total: float, bed: dict) -> np.ndarray:
    st = sfx._make_launch_120bpm_bed(stems=True, **bed)
    beat = st["beat_sec"]
    n = int(round(total * SR))
    drop = bounds[1] if len(bounds) > 2 else 0.0
    close = bounds[-1] if len(bounds) > 2 else total
    a = int(round(drop * SR))
    pad, bass, drums, air = (_loop_at(st[k], n, a) for k in ("pad", "bass", "drums", "air"))

    # Hook: the pad is muffled (low-pass) and opens into the drop.
    muffled = np.stack([sfx._butter_lp(pad[:, c], 700.0, order=2) for c in (0, 1)], axis=-1)
    open_g = _ramp(n, [(0, 0.0), (max(0.0, drop - 0.9), 0.0), (drop, 1.0), (total, 1.0)])
    pad_mix = muffled * (1 - open_g) * 1.25 + pad * open_g

    x = 0.08  # crossfade seconds
    brk = max(drop + beat, close - beat)
    groove = _ramp(n, [(0, 0.0), (max(0.0, drop - x), 0.0), (drop, 1.0), (brk - x, 1.0), (brk, 0.0), (total, 0.0)])
    pad_g = _ramp(n, [(0, 0.85), (drop, 1.0), (close, 1.0), (max(close, total - 1.6), 0.9), (total, 0.0)])
    mix = pad_mix * pad_g + (bass * 1.0 + drums) * groove + air * 1.2

    # Riser into the drop (filtered noise swelling for 1.2 s) and a soft impact on it.
    rng = np.random.default_rng(7)
    if drop > 0.6:
        r_len = int(min(1.2, drop) * SR)
        noise = sfx._butter_bp(rng.normal(0, 1, r_len), 900.0, 6000.0, order=2)
        swell = (np.linspace(0, 1, r_len) ** 2.2) * 0.09
        s0 = a - r_len
        mix[s0:a] += np.stack([noise * swell, np.roll(noise, 23) * swell], axis=-1)
        i_len = min(int(0.9 * SR), n - a)
        ti = np.arange(i_len) / SR
        boom = np.sin(2 * np.pi * (46 + 40 * np.exp(-ti * 18)) * ti) * np.exp(-ti * 5.5) * 0.5
        mix[a:a + i_len] += np.stack([boom, boom], axis=-1)
    return mix


def main() -> int:
    resolved = Path(sys.argv[1])
    data = json.loads(resolved.read_text(encoding="utf-8"))
    music = data.get("music")
    if not isinstance(music, dict) or not music.get("arrange"):
        print("[score] music.arrange is off; keeping the looped bed")
        return 0
    # Beds live in public/library/music; older scripts say "music/<bed>.wav". Both name the same bed.
    track = str(music.get("source") or music.get("track") or "music/space-120bpm.wav").removeprefix("library/")
    bed = BEDS.get(track)
    if bed is None:
        print(f"[score] no stems for {track}; keeping the looped bed")
        return 0
    secs = [float(s.get("seconds") or 0) for s in data["scenes"]]
    bounds = [float(np.sum(secs[:i])) for i in range(len(secs))]
    total = float(np.sum(secs))
    key = hashlib.sha1(json.dumps([track, [round(b, 3) for b in bounds], round(total, 3)]).encode()).hexdigest()[:10]
    out = ROOT / "public" / "build" / "music" / f"score-{key}.wav"
    if not out.exists():
        sfx._write_wav(out, arrange(bounds, total, bed), peak=0.78, drive=1.1)
    music["source"] = music.get("source") or track
    music["track"] = f"build/music/{out.name}"
    resolved.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"[score] arranged {len(secs)} scenes, {total:.1f}s -> {music['track']} (drop at {bounds[1] if len(bounds) > 1 else 0:.2f}s)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
