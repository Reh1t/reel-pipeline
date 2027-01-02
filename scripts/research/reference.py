"""Reference-video analysis for a studio project (fully local).

The user's social video is creative direction only: we measure its style (format, length, pacing,
narration, hook, tone) and never reuse its footage or music.

  .venv/Scripts/python.exe scripts/research/reference.py <url-or-file> <out_dir>

- URL: downloaded with yt-dlp (local tool, talks only to the platform hosting the video).
- Breakdown: scripts/refs/breakdown.py (shots, pacing, palette, audio, contact sheets).
- Transcript: scripts/qa/transcribe.py in .venv-whisper (faster-whisper, local).
Writes <out_dir>/reference.json (summary) next to the sheets. <out_dir> must stay outside git.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts" / "refs"))
from breakdown import analyze  # noqa: E402

WHISPER_PY = ROOT / ".venv-whisper" / "Scripts" / "python.exe"
if not WHISPER_PY.exists():
    WHISPER_PY = ROOT / ".venv-whisper" / "bin" / "python"


def as_link(source: str) -> str | None:
    """A URL with its "https://" and site name in small letters (yt-dlp knows YouTube or TikTok only so); None for a file."""
    m = re.match(r"https?://[^/?#]*", source, re.IGNORECASE)
    return m[0].lower() + source[m.end():] if m else None


def download(url: str, out: Path) -> tuple[Path, dict]:
    out.mkdir(parents=True, exist_ok=True)
    cmd = [sys.executable, "-m", "yt_dlp", "--no-playlist", "--no-progress", "--restrict-filenames",
           "-f", "bv*[height<=1920]+ba/b", "--merge-output-format", "mp4", "--write-info-json",
           "-o", str(out / "video.%(ext)s"), url]
    p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    vids = [v for v in out.glob("video.*") if v.suffix in (".mp4", ".mkv", ".webm", ".mov")]
    if p.returncode != 0 or not vids:
        raise SystemExit(f"[reference] download failed: {(p.stderr or p.stdout).strip()[-600:]}")
    info = {}
    info_file = out / "video.info.json"
    if info_file.exists():
        raw = json.loads(info_file.read_text(encoding="utf-8"))
        info = {k: raw.get(k) for k in ("title", "uploader", "channel", "description", "duration", "view_count",
                                         "like_count", "upload_date", "webpage_url", "extractor_key")}
    return vids[0], info


def transcribe(video: Path, out: Path) -> dict:
    if not WHISPER_PY.exists():
        print("[reference] WARN: .venv-whisper missing; no transcript", file=sys.stderr)
        return {}
    dst = out / "transcript.json"
    p = subprocess.run([str(WHISPER_PY), str(ROOT / "scripts" / "qa" / "transcribe.py"), str(video), str(dst)],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    if p.returncode != 0 or not dst.exists():
        print(f"[reference] WARN: transcription failed: {p.stderr.strip()[-300:]}", file=sys.stderr)
        return {}
    return json.loads(dst.read_text(encoding="utf-8"))


def summarize(bd: dict, tr: dict, info: dict, source: str) -> dict:
    dur = float(bd.get("duration") or 0) or 1.0
    w, h = int(bd.get("width") or 0), int(bd.get("height") or 0)
    ratio = w / h if h else 0
    fmt = "vertical 9:16" if ratio and ratio < 0.7 else "square 1:1" if ratio and ratio < 1.2 else "horizontal 16:9"
    shots = bd.get("shots") or []
    avg = float(bd.get("avg_shot_sec") or dur)
    pace = "fast" if avg < 1.6 else "medium" if avg < 3.5 else "slow"
    words = tr.get("words") or []
    speech_sec = sum(max(0.0, x["end"] - x["start"]) for x in words)
    wpm = round(len(words) / (dur / 60), 1) if words else 0
    lumas = [s.get("luma", 0) for s in shots if s.get("luma") is not None]
    mean_luma = sum(lumas) / len(lumas) if lumas else 0
    colors: dict[str, int] = {}
    for s in shots:
        for c in (s.get("palette") or [])[:2]:
            colors[c] = colors.get(c, 0) + 1
    audio = bd.get("audio") or {}
    return {
        "source": source,
        "platform_info": info,
        "format": fmt,
        "width": w,
        "height": h,
        "duration_sec": round(dur, 1),
        "pacing": {
            "shot_count": len(shots),
            "avg_shot_sec": round(avg, 2),
            "cuts_per_10s": round(10 * max(0, len(shots) - 1) / dur, 1),
            "longest_shot_sec": round(max((s.get("dur") or 0) for s in shots), 2) if shots else round(dur, 1),
            "static_holds": len(bd.get("static_holds") or []),
            "label": pace,
        },
        "speech": {
            "narrated": wpm >= 60,
            "words": len(words),
            "wpm": wpm,
            "speech_share": round(speech_sec / dur, 2),
            "hook_first_3s": " ".join(x["w"] for x in words if x["start"] < 3.0),
            "transcript": tr.get("text", ""),
        },
        "look": {
            "brightness": "dark" if mean_luma < 85 else "bright" if mean_luma > 170 else "mid",
            "mean_luma": round(mean_luma, 1),
            "top_colors": [c for c, _ in sorted(colors.items(), key=lambda kv: -kv[1])[:6]],
        },
        "audio": {
            "lufs": audio.get("lufs"),
            "tempo_bpm": audio.get("tempo_bpm"),
            "has_music_or_beat": bool(audio.get("beat_times")) and len(audio.get("beat_times") or []) > dur / 2,
        },
        "sheets": {k: f"{k}.jpg" for k in ("contact", "shots", "transitions")},
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("source", help="social video URL or a local video file")
    ap.add_argument("out", type=Path)
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    if url := as_link(a.source):
        print(f"[reference] downloading {url}", file=sys.stderr)
        video, info = download(url, a.out)
    else:
        video, info = Path(a.source).resolve(), {}
        if not video.exists():
            raise SystemExit(f"[reference] no such file: {video}")
    print("[reference] breakdown (shots, pacing, audio)", file=sys.stderr)
    bd = analyze(video, a.out)
    print("[reference] transcript", file=sys.stderr)
    tr = transcribe(video, a.out)
    summary = summarize(bd, tr, info, a.source)
    (a.out / "reference.json").write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({k: summary[k] for k in ("format", "duration_sec", "pacing", "look")}, indent=1))


if __name__ == "__main__":
    main()
