#!/usr/bin/env python3
"""Generate $0, 100% local stereo studio foley SFX packs and 120 BPM music beds."""

from __future__ import annotations

import os
from pathlib import Path
import numpy as np
from scipy import signal as scipy_signal
import soundfile as sf

SR = 48000
BASE_DIR = Path(__file__).resolve().parents[1]  # repo root (this file lives in pipeline/)
SFX_DIR = BASE_DIR / "public" / "library" / "sfx"
MUSIC_DIR = BASE_DIR / "public" / "library" / "music"


def _stereoize(mono: np.ndarray, spread_ms: float = 7.0, tilt: float = 0.0) -> np.ndarray:
    """Create rich wide stereo imaging via Haas micro-offset and complementary harmonic shimmer."""
    arr = mono.astype(np.float64)
    delay = max(1, int(round(SR * (spread_ms / 1000.0))))
    left = arr.copy()
    right = np.concatenate([np.zeros(delay, dtype=np.float64), arr[:-delay]])
    if abs(tilt) > 1e-4:
        t_norm = np.linspace(0.0, 1.0, len(arr))
        pan_l = np.clip(1.0 - tilt * (t_norm - 0.5), 0.35, 1.25)
        pan_r = np.clip(1.0 + tilt * (t_norm - 0.5), 0.35, 1.25)
        left *= pan_l
        right *= pan_r
    return np.stack([left, right], axis=-1).astype(np.float32)


def _write_wav(path: Path, samples: np.ndarray, peak: float = 0.94, drive: float = 1.4) -> None:
    """Saturate softly for analog body, peak normalize, and write 48 kHz PCM_16 WAV."""
    path.parent.mkdir(parents=True, exist_ok=True)
    arr = samples.astype(np.float64)
    if arr.ndim == 1:
        arr = _stereoize(arr)
    if drive > 1.0:
        arr = np.tanh(arr * drive) / np.tanh(drive)
    max_val = float(np.max(np.abs(arr))) if arr.size > 0 else 0.0
    if max_val > 0.0:
        arr = arr * (peak / max_val)
    # written whole, then renamed: a killed run never leaves a half file that --missing would count as made
    part = path.with_name(f".{path.name}.{os.getpid()}.part")
    try:
        sf.write(str(part), arr.astype(np.float32), SR, subtype="PCM_16", format="WAV")
        os.replace(part, path)
    finally:
        part.unlink(missing_ok=True)  # a failed write leaves no .part behind


def _box_smooth(arr: np.ndarray, width: int) -> np.ndarray:
    if width <= 1:
        return arr
    win = np.ones(width, dtype=np.float64) / float(width)
    return np.convolve(arr, win, mode="same")


def _band_noise(rng: np.random.Generator, n: int, lo_win: int, hi_win: int) -> np.ndarray:
    raw = rng.normal(0.0, 1.0, n)
    return _box_smooth(raw, lo_win) - _box_smooth(raw, hi_win)


def _butter_lp(arr: np.ndarray, cutoff_hz: float, order: int = 4) -> np.ndarray:
    nyq = 0.5 * SR
    wn = min(0.95, max(0.002, cutoff_hz / nyq))
    sos = scipy_signal.butter(order, wn, btype="low", output="sos")
    return scipy_signal.sosfiltfilt(sos, arr.astype(np.float64))


def _butter_bp(arr: np.ndarray, lo_hz: float, hi_hz: float, order: int = 3) -> np.ndarray:
    nyq = 0.5 * SR
    lo = min(0.9, max(0.002, lo_hz / nyq))
    hi = min(0.95, max(lo + 0.01, hi_hz / nyq))
    sos = scipy_signal.butter(order, [lo, hi], btype="bandpass", output="sos")
    return scipy_signal.sosfiltfilt(sos, arr.astype(np.float64))


def _stereo_room_reverb(stereo: np.ndarray, wet: float = 0.24) -> np.ndarray:
    """Apply clean multi-tap diffused acoustic room decay across stereo channels."""
    arr = stereo.astype(np.float64)
    if arr.ndim == 1:
        arr = np.stack([arr, arr], axis=-1)
    left, right = arr[:, 0].copy(), arr[:, 1].copy()
    taps = [
        (0.017, 0.34, 0.22),
        (0.029, 0.18, 0.31),
        (0.043, 0.24, 0.15),
        (0.067, 0.12, 0.19),
        (0.097, 0.15, 0.10),
        (0.141, 0.08, 0.12),
    ]
    rev_l = np.zeros_like(left)
    rev_r = np.zeros_like(right)
    for sec, gl, gr in taps:
        d = int(round(sec * SR))
        if d < len(left):
            rev_l[d:] += left[:-d] * gl + right[:-d] * (gr * 0.45)
            rev_r[d:] += right[:-d] * gr + left[:-d] * (gl * 0.45)
    rev_l = _butter_lp(rev_l, 4200.0, order=2)
    rev_r = _butter_lp(rev_r, 4200.0, order=2)
    out = np.stack([left + rev_l * wet, right + rev_r * wet], axis=-1)
    return out.astype(np.float32)


def _rhodes_chord_stereo(freqs: list[float], t_seg: np.ndarray, env: np.ndarray) -> np.ndarray:
    """Warm analog Rhodes / felt electric-piano chord cushion with subtle stereo chorus."""
    n = len(t_seg)
    l_ch = np.zeros(n, dtype=np.float64)
    r_ch = np.zeros(n, dtype=np.float64)
    tine_env = np.exp(-t_seg * 18.0)
    body_env = 1.0 - np.exp(-t_seg * 90.0)
    for idx, f in enumerate(freqs):
        phase = idx * 0.65
        fl = f * 0.9985
        fr = f * 1.0015
        wl = (
            np.sin(2.0 * np.pi * fl * t_seg + phase) * 0.78
            + np.sin(2.0 * np.pi * fl * 2.0 * t_seg + phase) * 0.18 * np.exp(-t_seg * 1.8)
            + np.sin(2.0 * np.pi * fl * 3.0 * t_seg) * 0.06 * tine_env
        )
        wr = (
            np.sin(2.0 * np.pi * fr * t_seg + phase + 0.3) * 0.78
            + np.sin(2.0 * np.pi * fr * 2.0 * t_seg + phase) * 0.18 * np.exp(-t_seg * 1.8)
            + np.sin(2.0 * np.pi * fr * 3.0 * t_seg) * 0.06 * tine_env
        )
        l_ch += wl * body_env
        r_ch += wr * body_env
    scale = 0.22 / max(1.0, np.sqrt(len(freqs)))
    l_ch = np.tanh(_butter_lp(l_ch * scale * env, 1350.0, order=3) * 1.35)
    r_ch = np.tanh(_butter_lp(r_ch * scale * env, 1350.0, order=3) * 1.35)
    return np.stack([l_ch, r_ch], axis=-1)


def _make_whoosh() -> np.ndarray:
    """Crisp wide-stereo camera glide air whoosh with punchy sub weight."""
    rng = np.random.default_rng(42)
    dur = 0.28
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    air = _band_noise(rng, n, 12, 72) * 1.15
    env = np.sin(np.pi * (t / dur)) ** 1.35
    sub = 0.55 * np.sin(2.0 * np.pi * (145.0 * np.exp(-t * 8.0) + 46.0) * t) * env
    return _stereoize(air * env + sub, spread_ms=11.0, tilt=0.75)


def _make_blur_swipe() -> np.ndarray:
    """High-velocity L->R film whip-pan swoosh for fast blur-swipe transitions."""
    rng = np.random.default_rng(108)
    dur = 0.22
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    air = _band_noise(rng, n, 6, 44) * 1.35
    env = (np.sin(np.pi * (t / dur)) ** 0.9) * np.exp(-t * 3.5)
    body = np.sin(2.0 * np.pi * (240.0 * np.exp(-t * 14.0) + 60.0) * t) * env * 0.6
    return _stereoize(air * env + body, spread_ms=14.0, tilt=1.15)


def _make_macro_pull() -> np.ndarray:
    """Elastic suction riser settling onto a deep tactile paper-card impact."""
    rng = np.random.default_rng(256)
    dur = 0.36
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    riser_noise = _band_noise(rng, n, 10, 56) * np.exp((t / dur - 0.65) * 4.2) * (t < 0.26)
    sweep = np.sin(2.0 * np.pi * (110.0 + 380.0 * (t / 0.25) ** 2) * t) * (t < 0.25) * 0.35
    dt = np.maximum(0.0, t - 0.22)
    thump = (
        np.sin(2.0 * np.pi * (120.0 * np.exp(-dt * 22.0) + 48.0) * dt)
        * np.exp(-dt * 18.0)
        * (t >= 0.22)
        * 0.95
    )
    return _stereoize(riser_noise * 0.7 + sweep + thump, spread_ms=9.0, tilt=-0.4)


def _make_pop() -> np.ndarray:
    dur = 0.095
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    freq = 290.0 + 540.0 * np.exp(-t * 48.0)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    env = np.exp(-t * 42.0) * (1.0 - np.exp(-t * 700.0))
    return _stereoize(np.sin(phase) * env * 0.85, spread_ms=5.0)


def _make_click() -> np.ndarray:
    rng = np.random.default_rng(7)
    dur = 0.048
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    body = np.sin(2.0 * np.pi * (1150.0 * np.exp(-t * 85.0)) * t) * np.exp(-t * 130.0)
    snap = rng.normal(0.0, 0.45, n) * np.exp(-t * 240.0)
    return _stereoize(body * 0.75 + snap, spread_ms=4.0)


def _make_key() -> np.ndarray:
    rng = np.random.default_rng(13)
    dur = 0.036
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    thock = np.sin(2.0 * np.pi * 460.0 * t) * np.exp(-t * 125.0)
    tick = rng.normal(0.0, 0.35, n) * np.exp(-t * 280.0)
    return _stereoize(thock * 0.6 + tick, spread_ms=3.5)


def _make_stamp() -> np.ndarray:
    rng = np.random.default_rng(99)
    dur = 0.20
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    thump = np.sin(2.0 * np.pi * (155.0 * np.exp(-t * 16.0) + 46.0) * t) * np.exp(-t * 16.0)
    paper = rng.normal(0.0, 0.38, n) * np.exp(-t * 100.0)
    return _stereoize(thump * 0.9 + paper * 0.45, spread_ms=6.0)


def _make_chime() -> np.ndarray:
    dur = 0.44
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    n1 = np.sin(2.0 * np.pi * 587.33 * t) * np.exp(-t * 7.5)
    t2 = np.maximum(0.0, t - 0.055)
    n2 = np.sin(2.0 * np.pi * 880.0 * t2) * np.exp(-t2 * 6.8) * (t >= 0.055)
    attack = 1.0 - np.exp(-t * 340.0)
    return _stereoize((n1 * 0.55 + n2 * 0.65) * attack, spread_ms=10.0)


def _make_droplet_pop() -> np.ndarray:
    """Rich bubbly water-drop mouth pop with harmonic snap for mascot/pills."""
    dur = 0.12
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    freq = 390.0 + 680.0 * (1.0 - np.exp(-t * 46.0))
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    env = np.exp(-t * 30.0) * (1.0 - np.exp(-t * 620.0))
    snap = np.sin(phase * 2.0) * np.exp(-t * 52.0) * 0.32
    sub = np.sin(2.0 * np.pi * 160.0 * t) * np.exp(-t * 48.0) * 0.35
    return _stereoize((np.sin(phase) * env + snap + sub) * 0.9, spread_ms=6.5)


def _make_daw_kick() -> np.ndarray:
    """Fat crisp 808 sequencer kick drum with snap click + punchy sub body."""
    dur = 0.24
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    freq = 48.0 + 165.0 * np.exp(-t * 46.0)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    body = np.sin(phase) * np.exp(-t * 13.0)
    click = np.sin(2.0 * np.pi * 2100.0 * t) * np.exp(-t * 260.0) * 0.35
    env_in = 1.0 - np.exp(-t * 1400.0)
    return _stereoize((body + click) * env_in, spread_ms=3.0)


def _make_marker_zip() -> np.ndarray:
    """Tactile dry felt-marker & paper swipe across notes copy."""
    rng = np.random.default_rng(314)
    dur = 0.44
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    grain = _band_noise(rng, n, 8, 34) * 1.45
    res_freq = 1250.0 + 1050.0 * (t / dur)
    harmonic = np.sin(2.0 * np.pi * np.cumsum(res_freq) / SR) * 0.16
    env = np.sin(np.pi * (t / dur)) ** 0.72 * (1.0 - 0.2 * (t / dur))
    return _stereoize((grain + harmonic) * env, spread_ms=10.5, tilt=0.95)


def _make_lens_swell() -> np.ndarray:
    """Cinematic 3D refractive glass orb zoom + warm deep sub impact."""
    rng = np.random.default_rng(777)
    dur = 0.62
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    air = _band_noise(rng, n, 14, 70) * 0.85
    sweep_freq = 180.0 + 760.0 * (np.sin(np.pi * 0.6 * (t / dur)) ** 1.15)
    glass = np.sin(2.0 * np.pi * np.cumsum(sweep_freq) / SR) * 0.48
    shimmer = np.sin(2.0 * np.pi * np.cumsum(sweep_freq * 1.5) / SR) * 0.22
    sub = np.sin(2.0 * np.pi * (92.0 - 38.0 * (t / dur)) * t) * 0.55
    env = np.sin(np.pi * (t / dur)) ** 1.1
    return _stereoize((air + glass + shimmer + sub) * env, spread_ms=13.0, tilt=0.5)


def _make_white_flash() -> np.ndarray:
    """Bright airy camera shutter flash + silky shimmer transient."""
    rng = np.random.default_rng(512)
    dur = 0.25
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    air = _band_noise(rng, n, 8, 52) * 1.25
    shimmer = np.sin(2.0 * np.pi * 1174.66 * t) * np.exp(-t * 14.0) * 0.26
    thump = np.sin(2.0 * np.pi * 140.0 * np.exp(-t * 28.0) * t) * np.exp(-t * 22.0) * 0.45
    env = np.sin(np.pi * (t / dur)) ** 0.95
    return _stereoize((air + shimmer + thump) * env, spread_ms=10.0)


def _make_ui_tick() -> np.ndarray:
    """Crisp precision aluminum trackpad / mechanical switch tap."""
    rng = np.random.default_rng(64)
    dur = 0.062
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    f1 = np.sin(2.0 * np.pi * 880.0 * t) * np.exp(-t * 78.0)
    f2 = np.sin(2.0 * np.pi * 2340.0 * t) * np.exp(-t * 135.0) * 0.4
    click = rng.normal(0.0, 0.22, n) * np.exp(-t * 280.0)
    attack = 1.0 - np.exp(-t * 1500.0)
    return _stereoize((f1 * 0.8 + f2 + click) * attack, spread_ms=4.5)


def _make_sky_chime() -> np.ndarray:
    """Warm felt-piano & wood-marimba bloom with stereo studio room tail."""
    dur = 0.78
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    notes = [(0.0, 329.63), (0.045, 493.88), (0.09, 659.25), (0.14, 987.77)]
    sig = np.zeros(n, dtype=np.float64)
    for delay, freq in notes:
        dt = np.maximum(0.0, t - delay)
        active = (t >= delay).astype(np.float64)
        tone = (
            np.sin(2.0 * np.pi * freq * dt) * 0.78
            + np.sin(2.0 * np.pi * freq * 2.0 * dt) * 0.16 * np.exp(-dt * 12.0)
        )
        sig += tone * np.exp(-dt * 5.2) * (1.0 - np.exp(-dt * 160.0)) * active * 0.34
    stereo = _stereoize(_butter_lp(sig, 4400.0, order=2), spread_ms=10.0)
    return _stereo_room_reverb(stereo, wet=0.32)


def _make_lockup_chime() -> np.ndarray:
    """Signature obsidian sub-bloom + magnetic fifth chime triad for the logo-draw lockup outro."""
    dur = 0.96
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    sub = np.sin(2.0 * np.pi * (110.0 * np.exp(-t * 8.0) + 48.0) * t) * np.exp(-t * 3.8) * 0.72
    arpeggio = [(0.02, 523.25), (0.10, 783.99), (0.19, 1046.50), (0.28, 1567.98)]
    chime = np.zeros(n, dtype=np.float64)
    for delay, freq in arpeggio:
        dt = np.maximum(0.0, t - delay)
        active = (t >= delay).astype(np.float64)
        tone = (
            np.sin(2.0 * np.pi * freq * dt) * 0.8
            + np.sin(2.0 * np.pi * freq * 2.0 * dt) * 0.18
        )
        chime += tone * np.exp(-dt * 4.4) * (1.0 - np.exp(-dt * 520.0)) * active * 0.32
    attack = 1.0 - np.exp(-t * 180.0)
    return _stereoize((sub + chime) * attack, spread_ms=14.0)


def _make_minimal_pulse_bed() -> np.ndarray:
    """Warm organic minimalist Fender Rhodes + sub-pulse underscore (112 BPM, 4 bars)."""
    rng = np.random.default_rng(2026)
    bpm = 112.0
    beat_sec = 60.0 / bpm
    beats_per_bar = 4
    bars = 4
    total_beats = beats_per_bar * bars
    dur = total_beats * beat_sec
    n = int(round(SR * dur))

    chords = [
        (55.00, [220.0, 261.63, 329.63, 493.88]),
        (43.65, [174.61, 220.0, 261.63, 392.00]),
        (65.41, [261.63, 329.63, 392.00, 493.88]),
        (49.00, [196.0, 246.94, 329.63, 440.00]),
    ]
    bar_samples = n // bars
    pad = np.zeros((n, 2), dtype=np.float64)
    bass = np.zeros(n, dtype=np.float64)
    drums = np.zeros((n, 2), dtype=np.float64)

    for b_idx, (bass_f, chord_fs) in enumerate(chords):
        start = b_idx * bar_samples
        end = n if b_idx == bars - 1 else (b_idx + 1) * bar_samples
        seg_len = end - start
        t_seg = np.linspace(0.0, seg_len / SR, seg_len, endpoint=False)
        beat_phase = (t_seg % beat_sec) / beat_sec
        duck = 0.52 + 0.48 * np.minimum(1.0, beat_phase / 0.42) ** 0.75
        bar_env = (np.sin(np.pi * np.linspace(0.0, 1.0, seg_len, endpoint=False)) ** 0.25) * duck
        pad[start:end] += _rhodes_chord_stereo(chord_fs, t_seg, bar_env)

        sub_wave = (
            np.sin(2.0 * np.pi * bass_f * t_seg) * 0.75
            + np.sin(2.0 * np.pi * (bass_f * 2.0) * t_seg) * 0.22
        ) * bar_env
        bass[start:end] += _butter_lp(sub_wave, 220.0, order=3) * 0.38

    step_sec = beat_sec / 2.0
    for step in range(total_beats * 2):
        pos = int(round(step * step_sec * SR))
        if step % 2 == 0:
            k_len = min(int(SR * 0.18), n - pos)
            tk = np.linspace(0.0, k_len / SR, k_len, endpoint=False)
            kf = 45.0 + 74.0 * np.exp(-tk * 42.0)
            kick = np.sin(2.0 * np.pi * np.cumsum(kf) / SR) * np.exp(-tk * 19.0) * 0.46
            drums[pos : pos + k_len, 0] += kick
            drums[pos : pos + k_len, 1] += kick
        else:
            h_len = min(int(SR * 0.055), n - pos)
            th = np.linspace(0.0, h_len / SR, h_len, endpoint=False)
            brushed = _butter_bp(rng.normal(0.0, 1.0, h_len), 4800.0, 9200.0, order=2)
            hat = brushed * np.exp(-th * 55.0) * 0.08
            drums[pos : pos + h_len, 0] += hat * 0.85
            drums[pos : pos + h_len, 1] += hat * 1.1

    bass_st = np.stack([bass, bass], axis=-1)
    mix = _stereo_room_reverb(pad * 0.55 + drums * 0.58, wet=0.22) + bass_st * 0.62
    fade = int(SR * 0.03)
    if fade > 0 and n > fade * 4:
        a = np.linspace(0.0, 1.0, fade)[:, None]
        mix[:fade] = mix[:fade] * a + mix[-fade:] * (1.0 - a)
    return mix.astype(np.float32)


_LAUNCH_BARS = [
    (43.65, [261.63, 329.63, 392.00, 440.00], [0, 3, 6]),
    (49.00, [246.94, 329.63, 392.00, 493.88], [0, 3, 6]),
    (41.20, [246.94, 293.66, 392.00, 493.88], [0, 3, 6]),
    (55.00, [261.63, 329.63, 392.00, 523.25], [0, 3, 5, 7]),
]

# Same groove, brighter and more open: Dmaj7 -> F#m7 -> Gmaj7 -> A6/9 (used by space-120bpm.wav).
_SPACE_BARS = [
    (36.71, [293.66, 369.99, 440.00, 554.37], [0, 3, 6]),
    (46.25, [220.00, 277.18, 329.63, 369.99], [0, 3, 6]),
    (49.00, [246.94, 293.66, 369.99, 440.00], [0, 3, 6]),
    (55.00, [277.18, 329.63, 440.00, 493.88], [0, 3, 5, 7]),
]


def _make_launch_120bpm_bed(bars_spec=None, seed: int = 2027, stems: bool = False):
    """Modern Apple/Stripe-style warm Rhodes + Moog sub + organic brushed groove (120 BPM, 8.00s loop)."""
    rng = np.random.default_rng(seed)
    bpm = 120.0
    beat_sec = 60.0 / bpm
    bars = 4
    total_beats = 16
    dur = total_beats * beat_sec
    n = int(round(SR * dur))

    bars_spec = bars_spec or _LAUNCH_BARS

    pad = np.zeros((n, 2), dtype=np.float64)
    bass = np.zeros(n, dtype=np.float64)
    drums = np.zeros((n, 2), dtype=np.float64)
    bar_samples = n // bars
    step8_sec = beat_sec / 2.0

    for b_idx, (bass_f, chord_fs, sub_steps) in enumerate(bars_spec):
        start = b_idx * bar_samples
        end = n if b_idx == bars - 1 else (b_idx + 1) * bar_samples
        seg_len = end - start
        t_seg = np.linspace(0.0, seg_len / SR, seg_len, endpoint=False)

        # Gentle pulse sidechain ducking on the lush warm Rhodes pad (kept warm below 1.35 kHz)
        beat_phase = (t_seg % beat_sec) / beat_sec
        duck = 0.36 + 0.64 * np.minimum(1.0, beat_phase / 0.44) ** 0.72
        bar_env = (np.sin(np.pi * np.linspace(0.0, 1.0, seg_len, endpoint=False)) ** 0.18) * duck
        pad[start:end] += _rhodes_chord_stereo(chord_fs, t_seg, bar_env)

        # Warm muted analog sub-bass pocket notes (clean, zero buzzing)
        for s_idx, step8 in enumerate(sub_steps):
            pos = start + int(round(step8 * step8_sec * SR))
            vel = 1.0 if step8 == 0 else 0.78
            note_len = min(int(SR * (0.48 if s_idx == 0 else 0.32)), n - pos)
            tb = np.linspace(0.0, note_len / SR, note_len, endpoint=False)
            attack = 1.0 - np.exp(-tb * 140.0)
            decay = np.exp(-tb * (4.2 if s_idx == 0 else 6.8))
            sub_tone = (
                np.sin(2.0 * np.pi * bass_f * tb) * 0.82
                + np.sin(2.0 * np.pi * (bass_f * 2.0) * tb) * 0.24
            ) * attack * decay * vel * 0.44
            bass[pos : pos + note_len] += _butter_lp(sub_tone, 240.0, order=3)

    # Acoustic felt kick + woody rim-clap + delicate brushed air shaker
    for beat in range(total_beats):
        pos = int(round(beat * beat_sec * SR))
        k_len = min(int(SR * 0.19), n - pos)
        tk = np.linspace(0.0, k_len / SR, k_len, endpoint=False)
        kf = 44.0 + 82.0 * np.exp(-tk * 45.0)
        kick_thump = (
            np.sin(2.0 * np.pi * np.cumsum(kf) / SR) * np.exp(-tk * 17.5) * 0.56
            + _butter_lp(rng.normal(0.0, 1.0, k_len), 1400.0, order=2) * np.exp(-tk * 120.0) * 0.08
        )
        drums[pos : pos + k_len, 0] += kick_thump
        drums[pos : pos + k_len, 1] += kick_thump

        if beat % 2 == 1:
            # Soft woody rimshot & brushed snap
            c_len = min(int(SR * 0.12), n - pos)
            tc = np.linspace(0.0, c_len / SR, c_len, endpoint=False)
            cn = _butter_bp(rng.normal(0.0, 1.0, c_len), 750.0, 3200.0, order=2)
            wood = np.sin(2.0 * np.pi * 390.0 * tc) * np.exp(-tc * 48.0) * 0.22
            rim = (cn * 0.34 + wood) * np.exp(-tc * 34.0) * 0.36
            drums[pos : pos + c_len, 0] += rim * 0.92
            drums[pos : pos + c_len, 1] += rim * 1.05

        for sub_16 in (1, 2, 3):
            sh_pos = int(round((beat + sub_16 * 0.25) * beat_sec * SR))
            if sh_pos >= n:
                continue
            s_len = min(int(SR * 0.048), n - sh_pos)
            ts = np.linspace(0.0, s_len / SR, s_len, endpoint=False)
            air = _butter_bp(rng.normal(0.0, 1.0, s_len), 4600.0, 9600.0, order=2)
            vel = 0.095 if sub_16 == 2 else 0.042
            pan = 0.85 if sub_16 % 2 == 1 else 1.15
            sh = air * np.exp(-ts * 58.0) * vel
            drums[sh_pos : sh_pos + s_len, 0] += sh * pan
            drums[sh_pos : sh_pos + s_len, 1] += sh * (2.0 - pan)

    # Gentle warm studio room air under-bed so transitions sit organically
    room_air = _butter_bp(rng.normal(0.0, 1.0, n), 180.0, 1600.0, order=2) * 0.008
    air_st = np.stack([room_air, np.roll(room_air, 19)], axis=-1)

    drums_rev = _stereo_room_reverb(drums * 0.56, wet=0.26)
    pad_rev = _stereo_room_reverb(pad * 0.72, wet=0.28)
    bass_st = np.stack([bass, bass], axis=-1) * 0.64

    if stems:
        # Separate parts for scripts/audio/score.py (arranged per video); the loop mix below is unchanged.
        return {"pad": pad_rev, "bass": bass_st, "drums": drums_rev, "air": air_st, "loop_sec": dur, "beat_sec": beat_sec}
    mix = pad_rev + bass_st + drums_rev + air_st
    fade = int(SR * 0.025)
    if fade > 0 and n > fade * 4:
        alpha = np.linspace(0.0, 1.0, fade)[:, None]
        mix[:fade] = mix[:fade] * alpha + mix[-fade:] * (1.0 - alpha)
    return mix.astype(np.float32)

def _make_rumble() -> np.ndarray:
    """A far blast: a dull crack, then a long low rumble that rolls away (1.8 s)."""
    rng = np.random.default_rng(7)
    dur = 1.8
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    rumble = _butter_lp(rng.normal(0.0, 1.0, n), 140.0) * 6.0
    env = (1.0 - np.exp(-t * 40.0)) * np.exp(-t * 1.9)
    crack = _butter_bp(rng.normal(0.0, 1.0, n), 300.0, 2500.0) * np.exp(-t * 30.0) * 0.6
    sub = 0.7 * np.sin(2.0 * np.pi * (38.0 + 30.0 * np.exp(-t * 4.0)) * t) * np.exp(-t * 2.4)
    return _stereoize(rumble * env + crack + sub, spread_ms=14.0)


def _make_crack() -> np.ndarray:
    """Concrete snapping: a sharp split, a burst of crackle and a heavy drop (0.9 s)."""
    rng = np.random.default_rng(11)
    dur = 0.9
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    snap = _butter_bp(rng.normal(0.0, 1.0, n), 900.0, 6000.0) * np.exp(-t * 60.0)
    grains = (rng.random(n) < 0.004) * rng.normal(0.0, 1.0, n) * np.exp(-t * 5.0)
    crackle = _butter_bp(grains, 1500.0, 7000.0) * 9.0
    late = (t - 0.12).clip(0)
    drop = np.sin(2.0 * np.pi * (55.0 + 70.0 * np.exp(-late * 18.0)) * t) * (t > 0.12) * np.exp(-late * 7.0) * 0.8
    return _stereoize(snap + crackle + drop, spread_ms=6.0)


def _make_clang() -> np.ndarray:
    """A heavy steel door or valve slamming: a thud and a metallic ring with uneven partials (1.4 s)."""
    dur = 1.4
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    partials = ((182.0, 0.8, 3.2), (471.0, 0.55, 4.5), (893.0, 0.4, 6.0), (1377.0, 0.25, 8.0), (2210.0, 0.15, 11.0))
    ring = np.zeros(n)
    for f, a, d in partials:
        ring += a * np.sin(2.0 * np.pi * f * t) * np.exp(-t * d)
    thud = np.sin(2.0 * np.pi * (60.0 + 90.0 * np.exp(-t * 30.0)) * t) * np.exp(-t * 14.0)
    return _stereo_room_reverb(_stereoize(ring * 0.6 + thud, spread_ms=5.0), wet=0.2)


def _make_thud() -> np.ndarray:
    """Earth falling in: a soft low thump and a slide of loose dirt (1.1 s)."""
    rng = np.random.default_rng(23)
    dur = 1.1
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    thump = np.sin(2.0 * np.pi * (50.0 + 60.0 * np.exp(-t * 20.0)) * t) * np.exp(-t * 6.0)
    slide = _butter_bp(rng.normal(0.0, 1.0, n), 200.0, 1800.0) * np.sin(np.pi * t / dur) ** 2 * 0.5
    return _stereoize(thump + slide, spread_ms=9.0)



# Wide sweeps whose 1–4 kHz density collides with vocal formants; apply -4 dB notch.
_MID_NOTCH_SFX = frozenset({"whoosh.wav", "blur-swipe.wav", "lens-swell.wav", "macro-pull.wav", "marker-zip.wav"})


def _apply_mid_notch(mono: np.ndarray, lo_hz: float = 1200.0, hi_hz: float = 3500.0, gain_db: float = -4.0) -> np.ndarray:
    """Subtract a portion of the 1.2–3.5 kHz band to reduce vocal-frequency collision."""
    arr = mono.astype(np.float64)
    nyq = 0.5 * SR
    lo = max(0.001, min(0.98, lo_hz / nyq))
    hi = max(lo + 0.01, min(0.99, hi_hz / nyq))
    b, a = scipy_signal.butter(2, [lo, hi], btype="band")
    mid_band = scipy_signal.filtfilt(b, a, arr)
    factor = 1.0 - 10.0 ** (gain_db / 20.0)  # ≈ 0.369 for -4 dB
    return (arr - factor * mid_band).astype(np.float32)


def ensure_sfx_pack(force: bool = False) -> list[Path]:
    SFX_DIR.mkdir(parents=True, exist_ok=True)
    builders = {
        "whoosh.wav": _make_whoosh,
        "blur-swipe.wav": _make_blur_swipe,
        "macro-pull.wav": _make_macro_pull,
        "pop.wav": _make_pop,
        "click.wav": _make_click,
        "key.wav": _make_key,
        "stamp.wav": _make_stamp,
        "chime.wav": _make_chime,
        "droplet-pop.wav": _make_droplet_pop,
        "daw-kick.wav": _make_daw_kick,
        "marker-zip.wav": _make_marker_zip,
        "lens-swell.wav": _make_lens_swell,
        "white-flash.wav": _make_white_flash,
        "ui-tick.wav": _make_ui_tick,
        "sky-chime.wav": _make_sky_chime,
        "lockup-chime.wav": _make_lockup_chime,
        "blast-rumble.wav": _make_rumble,
        "concrete-crack.wav": _make_crack,
        "steel-clang.wav": _make_clang,
        "earth-thud.wav": _make_thud,
    }
    written: list[Path] = []
    for filename, fn in builders.items():
        out_path = SFX_DIR / filename
        if force or not out_path.exists():
            samples = fn()
            if filename in _MID_NOTCH_SFX:
                # Apply vocal-range notch before normalization (mono source)
                samples = _apply_mid_notch(samples if samples.ndim == 1 else samples.mean(axis=-1))
            _write_wav(out_path, samples, peak=0.72, drive=1.1)
            written.append(out_path)
    return written


def ensure_music_pack(force: bool = False) -> list[Path]:
    MUSIC_DIR.mkdir(parents=True, exist_ok=True)
    builders = {
        "minimal-pulse.wav": _make_minimal_pulse_bed,
        "launch-120bpm.wav": _make_launch_120bpm_bed,
        "space-120bpm.wav": lambda: _make_launch_120bpm_bed(_SPACE_BARS, seed=2031),
    }
    written: list[Path] = []
    for filename, fn in builders.items():
        out_path = MUSIC_DIR / filename
        if force or not out_path.exists():
            _write_wav(out_path, fn(), peak=0.78, drive=1.1)
            written.append(out_path)
    return written


if __name__ == "__main__":
    import sys

    # Regenerating overwrites the published library (the noise-based sounds come out different), so ask for it.
    if sys.argv[1:] == ["--missing"]:  # only the files that are not there yet: the published ones stay as they are
        made = [*ensure_sfx_pack(force=False), *ensure_music_pack(force=False)]
        print(f"Made {len(made)} missing file(s): {', '.join(p.name for p in made) or 'none'}")
        sys.exit(0)
    if sys.argv[1:] != ["--write"]:
        sys.exit(
            "usage: python pipeline/sfx.py --write | --missing   (rebuild every SFX and music bed in public/library/,"
            " or make only the missing ones)"
        )
    created = ensure_sfx_pack(force=True)
    music = ensure_music_pack(force=True)
    print(f"Generated {len(created)} SFX files in {SFX_DIR} and {len(music)} music bed(s) in {MUSIC_DIR}")
