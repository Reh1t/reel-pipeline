"""QA measurement kit (Phase 0). Fully local.

Measures a rendered video (ours or a reference) and writes:
  <out>/metrics.json   every number the checks use
  <out>/report.md      human-readable summary
  <out>/contact.jpg, shots.jpg, transitions.jpg, spectrogram.png, transcript.json

Usage:
  .venv/Scripts/python.exe scripts/qa/measure.py <video.mp4> <out_dir> [--script video.json]

Then compare against targets:
  .venv/Scripts/python.exe scripts/qa/check.py <out_dir>/metrics.json [--targets qa/targets.json]
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "refs"))
from breakdown import analyze, run  # noqa: E402
sys.path.insert(0, str(ROOT / "scripts" / "qa"))
from prosody import name_heard, script_match  # noqa: E402

WHISPER_PY = ROOT / ".venv-whisper" / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
SR = 22050
HOP = 441  # 20 ms


# ---------------------------------------------------------------- video extras
def black_and_freeze(video: Path) -> dict:
    p = run(["ffmpeg", "-hide_banner", "-i", str(video), "-an", "-vf",
             "blackdetect=d=0.1:pix_th=0.08,freezedetect=n=0.002:d=1.2", "-f", "null", "-"])
    black = [{"start": float(m[0]), "end": float(m[1])}
             for m in re.findall(r"black_start:([\d.]+) black_end:([\d.]+)", p.stderr)]
    fstart = [float(x) for x in re.findall(r"freeze_start: ([\d.]+)", p.stderr)]
    fdur = [float(x) for x in re.findall(r"freeze_duration: ([\d.]+)", p.stderr)]
    freezes = [{"start": round(s, 2), "dur": round(d, 2)} for s, d in zip(fstart, fdur)]
    if len(fstart) > len(fdur):  # freeze runs to the end of the file
        freezes.append({"start": round(fstart[-1], 2), "dur": None})
    return {"black": black, "freezes": freezes}


def light_dark(luma: list[float]) -> dict:
    """Light/dark rhythm from 10 Hz luma, smoothed over 1 s."""
    x = np.convolve(np.array(luma), np.ones(10) / 10, mode="same")
    state = x > 128
    flips = int(np.count_nonzero(state[1:] != state[:-1]))
    return {"flips": flips, "dark_share": round(float(np.mean(~state)), 2)}


# ---------------------------------------------------------------- audio extras
def load_wav(video: Path, tmp: Path):
    import librosa
    wav = tmp / "_qa.wav"
    run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-i", str(video), "-vn", "-ac", "1",
         "-ar", str(SR), str(wav)])
    y, _ = librosa.load(str(wav), sr=SR)
    wav.unlink(missing_ok=True)
    return y


def band_env_db(y, lo: float, hi: float) -> np.ndarray:
    import librosa
    S = np.abs(librosa.stft(y, n_fft=2048, hop_length=HOP)) ** 2
    f = librosa.fft_frequencies(sr=SR, n_fft=2048)
    e = S[(f >= lo) & (f < hi)].sum(axis=0)
    return 10 * np.log10(e + 1e-10)


def spikes(env_db: np.ndarray, over_db: float, win_s: float = 1.5, gap_s: float = 0.3) -> list[dict]:
    """Short events that jump `over_db` above the local median (e.g. swooshes, hits)."""
    from scipy.ndimage import median_filter
    base = median_filter(env_db, size=max(3, int(win_s / (HOP / SR))))
    d = env_db - base
    out = []
    for i in np.argsort(-d):
        if d[i] < over_db:
            break
        t = i * HOP / SR
        if all(abs(t - o["t"]) >= gap_s for o in out):
            out.append({"t": round(t, 2), "over_db": round(float(d[i]), 1), "level_db": round(float(env_db[i]), 1)})
    return sorted(out, key=lambda o: o["t"])


# ---------------------------------------------------------------- speech
def transcribe(video: Path, out: Path) -> dict | None:
    if not WHISPER_PY.exists():
        return None
    tj = out / "transcript.json"
    p = run([str(WHISPER_PY), str(ROOT / "scripts" / "qa" / "transcribe.py"), str(video), str(tj)])
    if p.returncode != 0 or not tj.exists():
        print("transcribe failed:", p.stderr[-800:], file=sys.stderr)
        return None
    return json.loads(tj.read_text(encoding="utf-8"))


def speech_metrics(
    tr: dict, cuts: list[float], script_text: str | None, brand: str = ""
) -> dict:
    words = tr["words"]
    said: dict = {}
    if script_text:  # before the empty return: a script nobody hears must fail its checks, not skip them
        said["script_word_match"], said["script_missing"] = script_match(script_text, tr["text"])
        heard, times = name_heard(brand, script_text, tr["text"]) if brand else (0, 0)
        if times:
            said["brand_heard_share"] = round(heard / times, 2)
    if not words:
        return {"word_count": 0, **said}
    starts = np.array([w["start"] for w in words])
    span = words[-1]["end"] - words[0]["start"]
    pauses = [{"after": words[i]["w"], "t": round(words[i]["end"], 2),
               "dur": round(words[i + 1]["start"] - words[i]["end"], 2)}
              for i in range(len(words) - 1) if words[i + 1]["start"] - words[i]["end"] >= 0.45]
    m = {
        "word_count": len(words),
        "first_word_t": round(words[0]["start"], 2),
        "hook_3s": " ".join(w["w"] for w in words if w["start"] < 3.0),
        "wpm": round(len(words) / max(span, 0.1) * 60, 1),
        "pauses_ge_0_45": pauses,
        "longest_pause": max((p["dur"] for p in pauses), default=0.0),
        "low_confidence_words": [w for w in words if w["p"] < 0.5],
    }
    if cuts:
        dist = [float(np.min(np.abs(starts - c))) for c in cuts]
        m["cut_to_word_dist"] = [round(d, 2) for d in dist]
        # A cut is "on a word" when a word starts from 0.15 s before it to 0.40 s after it: the
        # voice may wait for the transition SFX (script.voiceLeadSec = 0.25) plus Whisper's
        # onset error (2026-12-06; a symmetric +-0.15 s window failed every led-in line).
        on = [bool(np.any((starts >= c - 0.15) & (starts <= c + 0.40))) for c in cuts]
        m["cuts_on_word_share"] = round(sum(on) / len(on), 2)
    return {**m, **said}


def sfx_vs_speech(sp: list[dict], words: list[dict]) -> dict:
    """Classify broadband spikes relative to speech: during a word, near a word onset, or in gaps."""
    starts = np.array([w["start"] for w in words]) if words else np.array([])
    res = []
    for s in sp:
        in_word = any(w["start"] - 0.05 <= s["t"] <= w["end"] + 0.05 for w in words)
        d_on = float(np.min(np.abs(starts - s["t"]))) if len(starts) else 99.0
        res.append({**s, "during_speech": in_word, "dist_word_onset": round(d_on, 2)})
    return {
        "spikes": res,
        "count": len(res),
        "max_over_db": max((r["over_db"] for r in res), default=0.0),
        # without a transcript these can't be judged -> None, so check.py reports SKIP, not PASS
        "during_speech": sum(r["during_speech"] for r in res) if words else None,
        "near_onset_150ms": sum(r["dist_word_onset"] <= 0.15 for r in res) if words else None,
    }


# ---------------------------------------------------------------- stems (our renders only)
def rms_db(y, hop: int = HOP) -> np.ndarray:
    import librosa
    r = librosa.feature.rms(y=y, frame_length=2048, hop_length=hop)[0]
    return 20 * np.log10(r + 1e-6)


def music_metrics(vd: np.ndarray, md: np.ndarray, speaking: np.ndarray) -> dict:
    """How far the music sits under the voice while speaking, and its level in gaps.
    A silent music stem (no bed, e.g. footage with its own sound) is not measured: voice minus the -120 dB floor
    would read as ~100 dB and fail the target for a reason that isn't there."""
    out: dict = {}
    if md.size == 0 or float(np.max(md)) <= MUSIC_SILENT_DB:
        return out
    if speaking.any():
        out["music_under_voice_db"] = round(float(np.median(vd[speaking] - md[speaking])), 1)
    if (~speaking).any():
        out["music_gap_level_db"] = round(float(np.median(md[~speaking])), 1)
    return out


MUSIC_SILENT_DB = -90.0  # rms_db's floor is -120; nothing audible sits below -90 dBFS


def stem_metrics(stems: Path, words: list[dict] | None = None) -> dict:
    """Uses stem-voice/sfx/music.wav from scripts/qa/stems.py. `words` = transcript words (for onset checks)."""
    import librosa
    load = lambda n: librosa.load(str(stems / f"stem-{n}.wav"), sr=SR, mono=True)[0]  # noqa: E731
    v, s, mu = load("voice"), load("sfx"), load("music")
    n = min(len(v), len(s), len(mu))
    v, s, mu = v[:n], s[:n], mu[:n]
    vd, sd, md = rms_db(v), rms_db(s), rms_db(mu)
    speaking = vd > (np.max(vd) - 30)  # frames where the voice is active
    out: dict = {"voice_level_db": round(float(np.median(vd[speaking])), 1) if speaking.any() else None}

    # SFX: events, their peak level vs the voice level at the same moment
    sfx_on = sd > (np.max(sd) - 40) if np.max(sd) > -80 else np.zeros_like(sd, bool)
    events, i = [], 0
    while i < len(sfx_on):
        if sfx_on[i]:
            j = i
            while j < len(sfx_on) and sfx_on[j]:
                j += 1
            seg = slice(i, j)
            pk = i + int(np.argmax(sd[seg]))
            w = int(0.25 * SR / HOP)  # voice level around the hit, not one (possibly silent) frame
            vwin = vd[max(0, pk - w): pk + w][speaking[max(0, pk - w): pk + w]]
            over_voice = float(sd[pk] - np.median(vwin)) if len(vwin) else None
            events.append({"t": round(i * HOP / SR, 2), "peak_t": round(pk * HOP / SR, 2),
                           "dur": round((j - i) * HOP / SR, 2),
                           "peak_db": round(float(sd[pk]), 1),
                           "vs_voice_db": None if over_voice is None else round(over_voice, 1),
                           "during_speech": bool(speaking[i:j].any())})
            i = j
        else:
            i += 1
    out["sfx_events"] = events
    out["sfx_peak_minus_voice_median_db"] = (round(max(e["peak_db"] for e in events) - out["voice_level_db"], 1)
                                             if events and out["voice_level_db"] is not None else None)
    # SFX vs voice frame by frame, only where the voice is sounding (`speaking`, so quiet words count too),
    # so a hit that dies away before the word doesn't count (#172). Median over 100 ms (5 frames) of those
    # frames: one 20 ms frame, a consonant dip or a word's edge can't decide; a hit over a word can.
    out["sfx_max_over_voice_during_speech_db"] = None
    if events and speaking.any():
        over = np.pad(np.where(speaking, sd - vd, -np.inf), 2, constant_values=-np.inf)
        smooth = np.median(np.lib.stride_tricks.sliding_window_view(over, 5), axis=1)[speaking]
        if np.isfinite(smooth).any():
            out["sfx_max_over_voice_during_speech_db"] = round(float(smooth.max()), 1)
    # SFX that land on a word onset and aren't clearly under the voice mask the word
    # (the "loud swoosh" complaint). Exact here, unlike the mix-based spike count.
    if words:
        onsets = np.array([w["start"] for w in words])
        out["sfx_loud_on_word_onset"] = [
            e for e in events
            if min(abs(onsets - e["t"]).min(), abs(onsets - e["peak_t"]).min()) <= 0.15
            and e["vs_voice_db"] is not None and e["vs_voice_db"] > -6.0]

    out.update(music_metrics(vd, md, speaking))

    # voice pitch range (monotone check): semitone spread p10..p90 of voiced frames
    try:
        f0, voiced, _ = librosa.pyin(v, fmin=65, fmax=400, sr=SR, hop_length=512)
        f0 = f0[voiced & ~np.isnan(f0)]
        if len(f0) > 20:
            st = 12 * np.log2(f0 / np.median(f0))
            out["pitch_range_st_p10_p90"] = round(float(np.percentile(st, 90) - np.percentile(st, 10)), 1)
            out["pitch_median_hz"] = round(float(np.median(f0)), 1)
    except Exception as e:  # pyin uses numba; tolerate the same crash class as onset_detect
        out["pitch_error"] = str(e)
    return out


# ---------------------------------------------------------------- main
def script_brand(script: Path | None) -> str:
    """The product name the voice says (video.json brand.name), "" without one."""
    if not script:
        return ""
    brand = json.loads(script.read_text(encoding="utf-8")).get("brand") or {}
    return str(brand.get("name") or "") if isinstance(brand, dict) else ""


def script_say(script: Path | None) -> str | None:
    if not script:
        return None
    d = json.loads(script.read_text(encoding="utf-8"))
    return " ".join(s.get("say", "") for s in d.get("scenes", []))


def peak_times(resolved: dict | None) -> list[float]:
    """Video times (s) of the peaks "on-peak" scenes are timed to (story formats, pipeline/timing.py)."""
    t, out = 0.0, []
    for sc in (resolved or {}).get("scenes", []):
        if sc.get("lands") == "on-peak" and sc.get("peakAtSec") is not None:
            out.append(t + float(sc["peakAtSec"]) - float(sc.get("startAtSec") or 0))
        t += float(sc.get("seconds") or 0)
    return out


def peak_sync(resolved: dict | None, words: list[dict]) -> float | None:
    """Worst distance (s) from an "on-peak" scene's peak, in video time, to the nearest spoken word onset.
    None when no scene is timed to a peak."""
    gaps = [min(abs(float(w["start"]) - at) for w in words) for at in peak_times(resolved)] if words else []
    return round(max(gaps), 2) if gaps else None


def story_metrics(resolved: dict | None) -> dict:
    """How the video spends its time: share on evidence (phone-screen), end cards, what it opens on."""
    scenes = (resolved or {}).get("scenes") or []
    total = sum(float(sc.get("seconds") or 0) for sc in scenes)
    if not total:
        return {}
    peaks = peak_times(resolved)
    cards = [float(sc.get("seconds") or 0) for sc in scenes if sc.get("type") == "end-card"]
    ev = sum(float(sc.get("seconds") or 0) for sc in scenes if sc.get("type") == "phone-screen")
    return {
        "format": resolved.get("storyFormat") or "launch",
        "evidence_share": round(ev / total, 3),
        "end_cards": len(cards),
        "end_card_sec": round(max(cards, default=0.0), 2),
        "first_scene_type": scenes[0].get("type"),
        "first_payoff_sec": round(peaks[0], 2) if peaks else None,
    }


def check() -> None:
    assert WHISPER_PY.parent.name == ("Scripts" if sys.platform == "win32" else "bin"), WHISPER_PY
    silent = speech_metrics({"words": [], "text": ""}, [], "Try Lumic now.", "Lumic")
    assert silent["script_word_match"] == 0 and silent["brand_heard_share"] == 0, silent
    assert speech_metrics({"words": [], "text": ""}, [], None) == {"word_count": 0}, "no script: nothing to check"
    res = {"scenes": [{"seconds": 3.0}, {"seconds": 2.0, "lands": "on-peak", "startAtSec": 16.4, "peakAtSec": 17.4}]}
    words = [{"start": 0.3}, {"start": 3.95}, {"start": 4.4}]
    assert peak_sync(res, words) == 0.05, peak_sync(res, words)  # peak at 3.0 + 1.0 = 4.0 s in the video
    assert peak_sync({"scenes": [{"seconds": 2.0}]}, words) is None
    sm = story_metrics({"storyFormat": "moment", "scenes": [
        {"type": "end-card", "seconds": 2}, {"type": "phone-screen", "seconds": 3},
        {"type": "phone-screen", "seconds": 2}, {"type": "end-card", "seconds": 6}]})
    assert sm == {"format": "moment", "evidence_share": 0.385, "end_cards": 2, "end_card_sec": 6.0,
                  "first_scene_type": "end-card", "first_payoff_sec": None}, sm
    assert story_metrics(res)["first_payoff_sec"] == 4.0, "the first on-peak hit, in video time"
    talk = np.array([True, True, False])
    assert music_metrics(np.array([-20.0, -20.0, -60.0]), np.full(3, -120.0), talk) == {}, "silent bed: not measured"
    assert music_metrics(np.array([-20.0, -20.0, -60.0]), np.array([-36.0, -36.0, -30.0]), talk) == {
        "music_under_voice_db": 16.0, "music_gap_level_db": -30.0}
    # #172: a hit 0.25 s before the word (gone before it) passes; the same hit under the word fails
    import tempfile

    import soundfile as sf
    t = np.arange(int(4.0 * SR)) / SR
    tone = lambda a, b, amp, hz: np.where((t >= a) & (t < b), amp * np.sin(2 * np.pi * hz * t), 0.0)  # noqa: E731
    voice = tone(1.0, 2.2, 0.2, 180)
    quiet = tone(0.5, 2.5, 0.2, 180) + tone(3.0, 3.5, 0.04, 180)  # last word 14 dB under the rest
    cases = [(voice, tone(0.75, 0.87, 0.6, 900), True), (voice, tone(1.5, 1.62, 0.6, 900), False),
             (quiet, tone(3.1, 3.4, 0.2, 900), False)]  # a quiet word still counts
    for case, (vo, sx, ok) in enumerate(cases):
        with tempfile.TemporaryDirectory() as td:
            for name, y in (("voice", vo), ("sfx", sx), ("music", 0 * t)):
                sf.write(f"{td}/stem-{name}.wav", y, SR)
            over = stem_metrics(Path(td))["sfx_max_over_voice_during_speech_db"]
        assert (over <= -6.0) == ok, (case, over)
    print("measure check ok")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("video", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--script", type=Path, help="video.json used to render it (enables script match)")
    ap.add_argument("--cut", type=float, default=0.28)
    ap.add_argument("--stems", type=Path, help="dir with stem-voice/sfx/music.wav from stems.py")
    ap.add_argument("--resolved", type=Path, help="video.resolved.json from voice.py (enables peak sync)")
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)

    resolved = json.loads(a.resolved.read_text(encoding="utf-8")) if a.resolved and a.resolved.is_file() else None
    bd = analyze(a.video, a.out, a.cut)
    bd.pop("_report", None)
    vx = black_and_freeze(a.video)
    ld = light_dark(bd["luma_10hz"])
    motion = bd["motion_10hz"]
    first_motion = next((i / 10 for i, m in enumerate(motion) if i and m >= 0.6), None)
    last_luma = bd["luma_10hz"][-1] if bd["luma_10hz"] else None
    longest_hold = max((h["dur"] for h in bd["static_holds"]), default=0.0)
    tail_hold = bd["static_holds"][-1]["dur"] if bd["static_holds"] and \
        bd["static_holds"][-1]["start"] + bd["static_holds"][-1]["dur"] >= bd["duration"] - 0.3 else 0.0
    holds_mid = [h for h in bd["static_holds"] if h["start"] + h["dur"] < bd["duration"] - 0.3]

    audio: dict = dict(bd["audio"])
    speech: dict = {}
    sfx: dict = {}
    words: list[dict] = []
    if bd["has_audio"]:
        y = load_wav(a.video, a.out)
        hf = band_env_db(y, 4000, 12000)  # swooshes/whooshes are broadband noise, strong up here
        sp = spikes(hf, over_db=10.0)
        tr = transcribe(a.video, a.out)
        words = tr["words"] if tr else []
        if tr:
            speech = speech_metrics(tr, bd["cuts"], script_say(a.script), script_brand(a.script))
        sfx = sfx_vs_speech(sp, words)
        if resolved and words:
            ps = peak_sync(resolved, words)
            if ps is not None:
                speech["peak_sync_max"] = ps
        for k in ("beat_times", "onset_times", "rms_db_4hz", "rms_times_4hz"):
            audio.pop(k, None)

    metrics = {
        "video": str(a.video), "duration": bd["duration"], "width": bd["width"], "height": bd["height"],
        "fps": bd["fps"],
        "visual": {
            "shot_count": bd["shot_count"], "avg_shot_sec": bd["avg_shot_sec"], "cuts": bd["cuts"],
            "first_motion_t": first_motion,
            "static_holds_mid": holds_mid, "longest_mid_hold": max((h["dur"] for h in holds_mid), default=0.0),
            "longest_hold": longest_hold, "end_hold": tail_hold,
            # longest still stretch inside the 0-3 s hook window (the scroll decision)
            "hook_window_hold": round(max((min(h["start"] + h["dur"], 3.0) - h["start"]
                                           for h in bd["static_holds"] if h["start"] < 3.0), default=0.0), 2),
            "black_segments": vx["black"], "freezes": vx["freezes"],
            "last_frame_luma": last_luma,
            "light_dark_flips": ld["flips"], "dark_share": ld["dark_share"],
            "shots": bd["shots"],
        },
        "audio": audio, "speech": speech, "sfx": sfx, "story": story_metrics(resolved),
        "stems": stem_metrics(a.stems, words) if a.stems else {},
    }
    (a.out / "metrics.json").write_text(json.dumps(metrics, indent=1), encoding="utf-8")

    v, s = metrics["visual"], speech
    rep = [f"# QA — {a.video.name}", "",
           f"{bd['width']}x{bd['height']} @ {bd['fps']} fps · {bd['duration']:.2f}s", "",
           "## Visual",
           f"- shots {v['shot_count']} (avg {v['avg_shot_sec']}s) · first motion {v['first_motion_t']}s",
           f"- longest mid-video hold {v['longest_mid_hold']}s · end hold {v['end_hold']}s · "
           f"last-frame luma {last_luma}",
           f"- light/dark flips {v['light_dark_flips']} · dark share {v['dark_share']}",
           f"- black segments {len(v['black_segments'])} · freezes ≥1.2s {len(v['freezes'])}", "",
           "## Audio",
           f"- {audio.get('lufs')} LUFS · TP {audio.get('true_peak_dbtp')} dBTP · LRA {audio.get('lra')} · "
           f"~{audio.get('tempo_bpm')} BPM",
           f"- HF spikes ≥10 dB: {sfx.get('count')} (max +{sfx.get('max_over_db')} dB) · during speech "
           f"{sfx.get('during_speech')} · ≤150 ms from word onset {sfx.get('near_onset_150ms')}",
           "  (mix-based, info only: also counts consonants and hi-hats; stems give the real SFX numbers)", ""]
    if s:
        rep += ["## Speech",
                f"- first word {s.get('first_word_t')}s · {s.get('word_count')} words · {s.get('wpm')} wpm · "
                f"longest pause {s.get('longest_pause')}s",
                f"- hook (first 3 s): \"{s.get('hook_3s')}\"",
                f"- cuts on a word (word -0.15..+0.40 s from cut): {s.get('cuts_on_word_share')}"]
        if "script_word_match" in s:
            rep.append(f"- script word match {s['script_word_match']} · missing: {s['script_missing'][:8]}")
        if "brand_heard_share" in s:
            rep.append(f"- product name heard (by sound) {s['brand_heard_share']}")
        rep.append("")
    st = metrics["stems"]
    if st:
        rep += ["## Stems",
                f"- voice median {st.get('voice_level_db')} dB · pitch range p10–p90 "
                f"{st.get('pitch_range_st_p10_p90')} st",
                f"- SFX: {len(st.get('sfx_events', []))} events · loudest SFX vs voice median "
                f"{st.get('sfx_peak_minus_voice_median_db')} dB · max over voice during speech "
                f"{st.get('sfx_max_over_voice_during_speech_db')} dB · loud on a word onset "
                f"{len(st['sfx_loud_on_word_onset']) if 'sfx_loud_on_word_onset' in st else None}",
                f"- music under voice {st.get('music_under_voice_db')} dB · music in gaps "
                f"{st.get('music_gap_level_db')} dB", ""]
    (a.out / "report.md").write_text("\n".join(rep), encoding="utf-8")
    print("\n".join(rep))


if __name__ == "__main__":
    if "--check" in sys.argv:
        check()
    else:
        main()
