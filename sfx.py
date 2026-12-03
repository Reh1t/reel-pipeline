#!/usr/bin/env python3
"""Generate $0, 100% local procedural SFX packs and beat-locked loopable music beds."""

from __future__ import annotations

from pathlib import Path
import numpy as np
import soundfile as sf

SR = 48000
BASE_DIR = Path(__file__).resolve().parent
SFX_DIR = BASE_DIR / "public" / "sfx"
MUSIC_DIR = BASE_DIR / "public" / "music"


def _write_wav(path: Path, samples: np.ndarray, peak: float = 0.92) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    arr = samples.astype(np.float32)
    max_val = float(np.max(np.abs(arr))) if len(arr) > 0 else 0.0
    if max_val > peak and max_val > 0.0:
        arr = arr * (peak / max_val)
    sf.write(str(path), arr, SR, subtype="PCM_16")


def _box_smooth(arr: np.ndarray, width: int) -> np.ndarray:
    if width <= 1:
        return arr
    win = np.ones(width, dtype=np.float64) / float(width)
    return np.convolve(arr, win, mode="same")


def _make_whoosh() -> np.ndarray:
    rng = np.random.default_rng(42)
    dur = 0.24
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    noise = rng.normal(0.0, 1.0, n)
    filtered = _box_smooth(_box_smooth(noise, 36), 18)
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


def _make_droplet_pop() -> np.ndarray:
    """Bubbly upward liquid pop for mascots, cartoon heads, and dialogue pills."""
    dur = 0.105
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    freq = 360.0 + 520.0 * (1.0 - np.exp(-t * 42.0))
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    env = np.exp(-t * 34.0) * (1.0 - np.exp(-t * 500.0))
    overtone = np.sin(phase * 2.0) * np.exp(-t * 55.0) * 0.22
    return (np.sin(phase) * env + overtone) * 0.68


def _make_daw_kick() -> np.ndarray:
    """Tight punchy 808 sequencer step kick drum."""
    dur = 0.20
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    freq = 50.0 + 135.0 * np.exp(-t * 44.0)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    body = np.sin(phase) * np.exp(-t * 15.0)
    click = np.sin(2.0 * np.pi * 1600.0 * t) * np.exp(-t * 280.0) * 0.25
    env_in = 1.0 - np.exp(-t * 1200.0)
    return (body + click) * env_in * 0.86


def _make_marker_zip() -> np.ndarray:
    """Subtle crisp dry felt-marker sweep for highlighter animations."""
    rng = np.random.default_rng(314)
    dur = 0.42
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    noise = rng.normal(0.0, 1.0, n)
    # Band-limited silky texture with subtle rising resonance
    smooth1 = _box_smooth(noise, 14) - _box_smooth(noise, 56)
    res_freq = 1100.0 + 900.0 * (t / dur)
    harmonic = np.sin(2.0 * np.pi * res_freq * t) * 0.08
    env = np.sin(np.pi * (t / dur)) ** 0.75 * (1.0 - 0.3 * (t / dur))
    return (smooth1 * 0.85 + harmonic) * env * 0.55


def _make_lens_swell() -> np.ndarray:
    """Airy liquid-glass optical zoom swoop for orb portal wipes."""
    rng = np.random.default_rng(777)
    dur = 0.54
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    noise = rng.normal(0.0, 1.0, n)
    airy = _box_smooth(_box_smooth(noise, 24), 12)
    sweep_freq = 220.0 + 620.0 * np.sin(np.pi * 0.65 * (t / dur))
    glass = np.sin(2.0 * np.pi * np.cumsum(sweep_freq) / SR) * 0.34
    harmonic = np.sin(2.0 * np.pi * np.cumsum(sweep_freq * 1.5) / SR) * 0.16
    env = np.sin(np.pi * (t / dur)) ** 1.35
    return (airy * 0.52 + glass + harmonic) * env * 0.72


def _make_white_flash() -> np.ndarray:
    """Silky bright air-whip transition."""
    rng = np.random.default_rng(512)
    dur = 0.22
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    noise = rng.normal(0.0, 1.0, n)
    band = _box_smooth(noise, 12) - _box_smooth(noise, 80)
    shimmer = np.sin(2.0 * np.pi * 1046.5 * t) * np.exp(-t * 16.0) * 0.15
    env = np.sin(np.pi * (t / dur)) ** 1.1
    return (band * 0.7 + shimmer) * env * 0.6


def _make_ui_tick() -> np.ndarray:
    """Warm clean marimba/woodblock tap for orbital dot morph & OS cursor snaps."""
    dur = 0.055
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    f1 = np.sin(2.0 * np.pi * 920.0 * t) * np.exp(-t * 85.0)
    f2 = np.sin(2.0 * np.pi * 1840.0 * t) * np.exp(-t * 140.0) * 0.28
    attack = 1.0 - np.exp(-t * 1400.0)
    return (f1 * 0.75 + f2) * attack * 0.68


def _make_sky_chime() -> np.ndarray:
    """Bright crystalline major-9th chime sparkle for sky cards and lockups."""
    dur = 0.52
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    notes = [(0.0, 659.25), (0.045, 783.99), (0.09, 987.77), (0.14, 1318.51)]
    sig = np.zeros(n, dtype=np.float64)
    for delay, freq in notes:
        dt = np.maximum(0.0, t - delay)
        active = (t >= delay).astype(np.float64)
        tone = (np.sin(2.0 * np.pi * freq * dt) + 0.2 * np.sin(2.0 * np.pi * freq * 2.0 * dt))
        sig += tone * np.exp(-dt * 7.2) * (1.0 - np.exp(-dt * 420.0)) * active * 0.26
    return sig.astype(np.float32)


def _make_nollaframe_lockup() -> np.ndarray:
    """Warm cobalt sub-bloom + synchronized clean ascending C5->G5->D6 fifth chime."""
    dur = 0.72
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, endpoint=False)
    sub = np.sin(2.0 * np.pi * (98.0 + 32.0 * np.exp(-t * 12.0)) * t) * np.exp(-t * 4.5) * 0.42
    arpeggio = [(0.02, 523.25), (0.11, 783.99), (0.20, 1174.66)]
    chime = np.zeros(n, dtype=np.float64)
    for delay, freq in arpeggio:
        dt = np.maximum(0.0, t - delay)
        active = (t >= delay).astype(np.float64)
        tone = np.sin(2.0 * np.pi * freq * dt) * 0.75 + np.sin(2.0 * np.pi * freq * 2.0 * dt) * 0.14
        chime += tone * np.exp(-dt * 5.2) * (1.0 - np.exp(-dt * 450.0)) * active * 0.28
    attack = 1.0 - np.exp(-t * 120.0)
    return ((sub + chime) * attack * 0.85).astype(np.float32)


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
            chord_sum += np.sin(2.0 * np.pi * f * t_seg + harmonic_idx * 0.4) * 0.14
        pad[start:end] += (bass + chord_sum) * env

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

    mix = pad * 0.42 + drums * 0.55
    warm = _box_smooth(mix, 12) * 0.48
    fade = int(SR * 0.025)
    if fade > 0 and n > fade * 4:
        alpha = np.linspace(0.0, 1.0, fade)
        warm[:fade] = warm[:fade] * alpha + warm[-fade:] * (1.0 - alpha)
        warm[-fade:] = warm[-fade:] * np.linspace(1.0, 0.0, fade)
    return warm.astype(np.float32)


def _make_launch_120bpm_bed() -> np.ndarray:
    """Bright upbeat 120 BPM (15 frames/beat) major launch groove (4 bars = 8.00s loop)."""
    rng = np.random.default_rng(2027)
    bpm = 120.0
    beat_sec = 60.0 / bpm  # 0.500s exact -> 15 frames @ 30fps
    bars = 4
    total_beats = 16
    dur = total_beats * beat_sec  # 8.000s exact loop
    n = int(round(SR * dur))

    # Uplifting progression: Fmaj9 -> G6 -> Em7 -> Am9 (bright sunlit indie-tech vibe)
    bars_spec = [
        (87.31, [261.63, 329.63, 392.00, 440.00], [523.25, 659.25, 783.99, 659.25]),
        (98.00, [293.66, 392.00, 493.88, 587.33], [587.33, 783.99, 880.00, 783.99]),
        (82.41, [246.94, 329.63, 392.00, 493.88], [493.88, 659.25, 783.99, 987.77]),
        (110.00, [261.63, 329.63, 392.00, 493.88], [523.25, 659.25, 880.00, 783.99]),
    ]

    pad = np.zeros(n, dtype=np.float64)
    bass = np.zeros(n, dtype=np.float64)
    plucks = np.zeros(n, dtype=np.float64)
    drums = np.zeros(n, dtype=np.float64)

    sixteenth_sec = beat_sec / 4.0
    bar_samples = n // bars

    for b_idx, (bass_f, chord_fs, arp_fs) in enumerate(bars_spec):
        start = b_idx * bar_samples
        end = n if b_idx == bars - 1 else (b_idx + 1) * bar_samples
        seg_len = end - start
        t_seg = np.linspace(0.0, seg_len / SR, seg_len, endpoint=False)

        # Warm electric pad with beat sidechain breath
        beat_phase = (t_seg % beat_sec) / beat_sec
        duck = 0.45 + 0.55 * np.minimum(1.0, beat_phase / 0.45) ** 0.8
        chord_wave = np.zeros(seg_len, dtype=np.float64)
        for idx_f, cf in enumerate(chord_fs):
            chord_wave += np.sin(2.0 * np.pi * cf * t_seg + idx_f * 0.25) * 0.16
            chord_wave += np.sin(2.0 * np.pi * (cf * 2.0) * t_seg) * 0.03
        pad_env = np.sin(np.pi * np.linspace(0.0, 1.0, seg_len, endpoint=False)) ** 0.22
        pad[start:end] += chord_wave * duck * pad_env

        # Syncopated bouncy bass guitar/synth line on eighth offsets
        for step8 in range(8):
            pos = start + int(round(step8 * (beat_sec / 2.0) * SR))
            vel = 0.9 if step8 in (0, 3, 6) else 0.55
            b_len = min(int(SR * 0.21), n - pos)
            tb = np.linspace(0.0, b_len / SR, b_len, endpoint=False)
            b_tone = np.sin(2.0 * np.pi * bass_f * tb) + 0.28 * np.sin(2.0 * np.pi * bass_f * 2.0 * tb)
            bass[pos : pos + b_len] += b_tone * np.exp(-tb * 11.0) * (1.0 - np.exp(-tb * 280.0)) * vel * 0.45

        # Crisp marimba/kalimba top arpeggio plucks on dotted 16ths
        arp_pattern = [0, 3, 6, 8, 11, 14]
        for s_idx, step16 in enumerate(arp_pattern):
            pos = start + int(round(step16 * sixteenth_sec * SR))
            af = arp_fs[s_idx % len(arp_fs)]
            p_len = min(int(SR * 0.24), n - pos)
            tp = np.linspace(0.0, p_len / SR, p_len, endpoint=False)
            p_wave = np.sin(2.0 * np.pi * af * tp) + 0.22 * np.sin(2.0 * np.pi * af * 2.0 * tp) * np.exp(-tp * 22.0)
            plucks[pos : pos + p_len] += p_wave * np.exp(-tp * 14.0) * (1.0 - np.exp(-tp * 600.0)) * 0.30

    # Four-on-the-floor kick, clean tight snare/clap on 2 & 4, and silky 8th closed hat
    for beat in range(total_beats):
        pos = int(round(beat * beat_sec * SR))
        k_len = min(int(SR * 0.16), n - pos)
        tk = np.linspace(0.0, k_len / SR, k_len, endpoint=False)
        kf = 52.0 + 98.0 * np.exp(-tk * 42.0)
        drums[pos : pos + k_len] += np.sin(2.0 * np.pi * np.cumsum(kf) / SR) * np.exp(-tk * 19.0) * (1.0 - np.exp(-tk * 900.0)) * 0.56

        if beat % 2 == 1:
            # Tight soft finger snap / clap
            c_len = min(int(SR * 0.11), n - pos)
            tc = np.linspace(0.0, c_len / SR, c_len, endpoint=False)
            cn = rng.normal(0.0, 1.0, c_len)
            c_band = _box_smooth(cn, 6) - _box_smooth(cn, 36)
            snap = np.sin(2.0 * np.pi * 240.0 * tc) * np.exp(-tc * 34.0) * 0.28
            drums[pos : pos + c_len] += (c_band * 0.42 + snap) * np.exp(-tc * 28.0) * 0.42

        # Soft off-beat shaker/hat
        off_pos = int(round((beat + 0.5) * beat_sec * SR))
        h_len = min(int(SR * 0.045), n - off_pos)
        th = np.linspace(0.0, h_len / SR, h_len, endpoint=False)
        hn = rng.normal(0.0, 1.0, h_len)
        h_hp = np.diff(hn, prepend=hn[0])
        drums[off_pos : off_pos + h_len] += h_hp * np.exp(-th * 95.0) * 0.12

    mix = pad * 0.44 + bass * 0.50 + plucks * 0.55 + drums * 0.52
    # Gentle air smoothing so mix sits comfortably underneath narration
    polished = _box_smooth(mix, 3) * 0.65
    fade = int(SR * 0.02)
    if fade > 0 and n > fade * 4:
        alpha = np.linspace(0.0, 1.0, fade)
        polished[:fade] = polished[:fade] * alpha + polished[-fade:] * (1.0 - alpha)
        polished[-fade:] = polished[-fade:] * np.linspace(1.0, 0.0, fade)
    return polished.astype(np.float32)


def ensure_sfx_pack(force: bool = False) -> list[Path]:
    SFX_DIR.mkdir(parents=True, exist_ok=True)
    builders = {
        "whoosh.wav": _make_whoosh,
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
        "nollaframe-lockup.wav": _make_nollaframe_lockup,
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
    builders = {
        "minimal-pulse.wav": _make_minimal_pulse_bed,
        "launch-120bpm.wav": _make_launch_120bpm_bed,
    }
    written: list[Path] = []
    for filename, fn in builders.items():
        out_path = MUSIC_DIR / filename
        if force or not out_path.exists():
            _write_wav(out_path, fn(), peak=0.78)
            written.append(out_path)
    return written


if __name__ == "__main__":
    created = ensure_sfx_pack(force=True)
    music = ensure_music_pack(force=True)
    print(f"Generated {len(created)} SFX files in {SFX_DIR} and {len(music)} music bed(s) in {MUSIC_DIR}")
