"""Render voice / sfx / music stems of the current resolved video (audio-only, fast).

Uses Remotion input props, so neither src/ nor public/build/video.resolved.json is modified.
  .venv/Scripts/python.exe scripts/qa/stems.py <out_dir> [--resolved public/build/video.resolved.json]

Writes <out_dir>/stem-voice.wav, stem-sfx.wav, stem-music.wav (pre-loudnorm, same gain as the mix).
"""
from __future__ import annotations

import argparse
import copy
import json
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def variant(script: dict, voice: bool, sfx: bool, music: bool) -> dict:
    s = copy.deepcopy(script)
    if not music:
        s.pop("music", None)
    if not sfx:
        s["sfx"] = False
    for sc in s.get("scenes", []):
        if not sfx:
            sc["sfx"] = False
        if not voice:
            sc.pop("audio", None)  # audioDuration stays, so timing and music ducking are unchanged
    return s


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("out", type=Path)
    ap.add_argument("--resolved", type=Path, default=ROOT / "public" / "build" / "video.resolved.json")
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    script = json.loads(a.resolved.read_text(encoding="utf-8"))
    branding = json.loads((ROOT / "branding.json").read_text(encoding="utf-8"))
    local = ROOT / "branding.local.json"  # gitignored: your own name and handle
    if local.exists():
        branding.update(json.loads(local.read_text(encoding="utf-8")))
    branding = {k: branding.get(k) for k in ("name", "title", "handle")}

    for name, flags in {"voice": (True, False, False), "sfx": (False, True, False),
                        "music": (False, False, True)}.items():
        props = {"script": variant(script, *flags), "branding": branding}
        with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as f:
            json.dump(props, f)
        out = a.out / f"stem-{name}.wav"
        cmd = ["npx", "remotion", "render", "Reel", str(out), "--codec=wav", f"--props={f.name}", "--log=error"]
        p = subprocess.run(cmd, cwd=ROOT, shell=True, capture_output=True, text=True, encoding="utf-8",
                           errors="replace")
        Path(f.name).unlink(missing_ok=True)
        print(f"{name}: {'ok' if p.returncode == 0 and out.exists() else 'FAILED ' + p.stderr[-400:]}")


if __name__ == "__main__":
    main()
