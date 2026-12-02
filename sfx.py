#!/usr/bin/env python3
"""Generate a zero-cost, 100% local procedural SFX pack and loopable music bed."""

from __future__ import annotations

from pathlib import Path
import numpy as np
import soundfile as sf

SR = 24000
BASE_DIR = Path(__file__).resolve().parent
SFX_DIR = BASE_DIR / "public" / "sfx"
MUSIC_DIR = BASE_DIR / "public" / "music"


def _write_wav(path: Path, samples: np.ndarray, peak: float = 0.95) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    clipped = np.clip(samples.astype(np.float32), -peak, peak)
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


def _make_minimal_pulse_bed() -> np.ndarray:
    """Generate a seamless 16-beat (112 BPM) warm minimalist background bed."""
    rng = np.random.default_rng(2026)
    bpm = 112.0
    beat_sec = 60.0 / bpm
    beats_per_bar = 4
    bars = 4
    total_beats = beats_per_bar * bars
    dur = total_beats * beat_sec
    n = int(round(SR * dur))
    t = np.linspace(0.0, dur, n, endpoint=False)

    # 4-bar minor progression (Am9 -> Fmaj7 -> Cadd9 -> G6) with integer loop cycles
    chords = [
        (110.0, 220.0, 261.63, 329.63, 493.88),
        (87.31, 174.61, 220.0, 261.63, 329.63),
        (130.81, 261.63, 329.63, 392.0, 587.33),
        (98.0, 196.0, 246.94, 329.63, 440.0),
    ]
    bar_samples = int(round(n / bars))
    pad = np.zeros(n, dtype=np.float64)
    drums = np.zeros(n, dtype=np.float64)

    for b_idx, freqs in enumerate(chords):
        start = b_idx * bar_samples
        end = n if b_idx == bars - 1 else (b_idx + 1) * bar_samples
        seg_len = end - start
        t_seg = np.linspace(0.0, seg_len / SR, seg_len, endpoint=False)
        env = np.sin(np.pi * np.linspace(0.0, 1.0, seg_len, endpoint=False)) ** 0.35

        bass = np.sin(2.0 * np.pi * freqs[0] * t_seg) * 0.35
        chord_sum = np.zeros(seg_len, dtype=np.float64)
        for harmonic_idx, f in enumerate(freqs[1:]):
            # Snap cycles softly and avoid harsh high partials so voice stays crisp
            chord_sum += np.sin(2.0 * np.pi * f * t_seg + harmonic_idx * 0.4) * 0.14
        pad[start:end] += (bass + chord_sum) * env

    # Soft muted pulse kick on beats + gentle closed hat on eighth off-beats
    step_sec = beat_sec / 2.0
    step_count = total_beats * 2
    for step in range(step_count):
        pos = int(round(step * step_sec * SR))
        if step % 2 == 0:
            k_len = min(int(SR * 0.16), n - pos)
            tk = np.linspace(0.0, k_len / SR, k_len, endpoint=False)
            k_freq = 54.0 + 68.0 * np.exp(-tk * 38.0)
            k_phase = 2.0 * np.pi * np.cumsum(k_freq) / SR
            drums[pos : pos + k_len] += np.sin(k_phase) * np.exp(-tk * 22.0) * 0.42
        else:
            h_len = min(int(SR * 0.045), n - pos)
            th = np.linspace(0.0, h_len / SR, h_len, endpoint=False)
            hat_noise = rng.normal(0.0, 1.0, h_len)
            hat_hp = np.diff(hat_noise, prepend=hat_noise[0])
            drums[pos : pos + h_len] += hat_hp * np.exp(-th * 95.0) * 0.09

    # Gentle low-pass smoothing for warm bed + tiny seamless loop crossfade
    mix = pad * 0.42 + drums * 0.55
    win = np.ones(6) / 6.0
    warm = np.convolve(mix, win, mode="same") * 0.48
    fade = int(SR * 0.025)
    if fade > 0 and n > fade * 4:
        alpha = np.linspace(0.0, 1.0, fade)
        warm[:fade] = warm[:fade] * alpha + warm[-fade:] * (1.0 - alpha)
        warm[-fade:] = warm[-fade:] * np.linspace(1.0, 0.0, fade)
    return warm.astype(np.float32)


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


def ensure_music_pack(force: bool = False) -> list[Path]:
    MUSIC_DIR.mkdir(parents=True, exist_ok=True)
    out_path = MUSIC_DIR / "minimal-pulse.wav"
    if force or not out_path.exists():
        _write_wav(out_path, _make_minimal_pulse_bed(), peak=0.75)
        return [out_path]
    return []


if __name__ == "__main__":
    created = ensure_sfx_pack(force=True)
    music = ensure_music_pack(force=True)
    print(f"Generated {len(created)} SFX files in {SFX_DIR} and {len(music)} music bed(s) in {MUSIC_DIR}")
