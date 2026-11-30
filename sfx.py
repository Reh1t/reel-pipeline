#!/usr/bin/env python3
"""Generate a zero-cost, 100% local procedural WAV sound-effects pack in public/sfx/."""

from __future__ import annotations

from pathlib import Path
import numpy as np
import soundfile as sf

SR = 24000
BASE_DIR = Path(__file__).resolve().parent
SFX_DIR = BASE_DIR / "public" / "sfx"


def _write_wav(path: Path, samples: np.ndarray) -> None:
    clipped = np.clip(samples.astype(np.float32), -0.95, 0.95)
    sf.write(str(path), clipped, SR, subtype="PCM_16")


def _make_whoosh() -> np.ndarray:
    rng = np.random.default_rng(42)
    dur = 0.24
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    noise = rng.normal(0.0, 1.0, n)
    # Smooth two-stage moving-average low-pass + swept modulation for airy whoosh
    win1 = np.ones(18) / 18.0
    win2 = np.ones(9) / 9.0
    filtered = np.convolve(np.convolve(noise, win1, mode="same"), win2, mode="same")
    env = np.sin(np.pi * (t / dur)) ** 1.7
    sub = 0.18 * np.sin(2.0 * np.pi * (160.0 - 95.0 * (t / dur)) * t) * env
    return (filtered * 0.55 * env + sub) * 0.7


def _make_pop() -> np.ndarray:
    dur = 0.085
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    freq = 280.0 + 460.0 * np.exp(-t * 48.0)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    env = np.exp(-t * 46.0) * (1.0 - np.exp(-t * 600.0))
    return np.sin(phase) * env * 0.65


def _make_click() -> np.ndarray:
    rng = np.random.default_rng(7)
    dur = 0.04
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    body = np.sin(2.0 * np.pi * (1350.0 * np.exp(-t * 90.0)) * t) * np.exp(-t * 150.0)
    snap = rng.normal(0.0, 0.35, n) * np.exp(-t * 280.0)
    return (body * 0.6 + snap) * 0.7


def _make_key() -> np.ndarray:
    rng = np.random.default_rng(13)
    dur = 0.032
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    thock = np.sin(2.0 * np.pi * 420.0 * t) * np.exp(-t * 140.0)
    tick = rng.normal(0.0, 0.25, n) * np.exp(-t * 320.0)
    return (thock * 0.45 + tick) * 0.55


def _make_stamp() -> np.ndarray:
    rng = np.random.default_rng(99)
    dur = 0.18
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    thump = np.sin(2.0 * np.pi * (145.0 * np.exp(-t * 14.0) + 48.0) * t) * np.exp(-t * 19.0)
    paper = rng.normal(0.0, 0.3, n) * np.exp(-t * 110.0)
    return (thump * 0.78 + paper * 0.4) * 0.85


def _make_chime() -> np.ndarray:
    dur = 0.36
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    n1 = np.sin(2.0 * np.pi * 587.33 * t) * np.exp(-t * 8.5)
    t2 = np.maximum(0.0, t - 0.06)
    n2 = np.sin(2.0 * np.pi * 880.0 * t2) * np.exp(-t2 * 7.5) * (t >= 0.06)
    attack = 1.0 - np.exp(-t * 300.0)
    return (n1 * 0.45 + n2 * 0.55) * attack * 0.6


def ensure_sfx_pack(force: bool = False) -> list[Path]:
    SFX_DIR.mkdir(parents=True, exist_ok=True)
    builders = {
        "whoosh.wav": _make_whoosh,
        "pop.wav": _make_pop,
        "click.wav": _make_click,
        "key.wav": _make_key,
        "stamp.wav": _make_stamp,
        "chime.wav": _make_chime,
    }
    written: list[Path] = []
    for filename, fn in builders.items():
        out_path = SFX_DIR / filename
        if force or not out_path.exists():
            _write_wav(out_path, fn())
            written.append(out_path)
    return written


if __name__ == "__main__":
    created = ensure_sfx_pack(force=True)
    print(f"Generated {len(created)} SFX files in {SFX_DIR}")
