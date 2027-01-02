"""Voice-first timing: spoken shots take the length of their measured voice line.

python -m studio_api.plan_timing <plan.json> [voice.py args, e.g. --tts kokoro]
    runs pipeline/voice.py on the shots that speak (with the media .venv python, as make.mjs) and writes
    plan.timed.json beside plan.json, or plan.timed.<time>.json when that exists: nothing is overwritten.
    Each run keeps its voice lines in public/build/plan-voice/<time>/, so later voice runs can't change them.
"""

from __future__ import annotations

import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import time
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from studio_api.models import Plan, to_json, write_text
from studio_api.plan import _publish, load_plan, plan_problems

PAUSE_SEC = 0.35  # breath after a spoken line
VOICE_SPEED = 0.95  # Kokoro's default 1.08 spoke 4.5 words a second; Shorts speak about 3.1-3.4 with breaths
TAIL_SEC = 0.8  # the plan's last shot, when it speaks, holds a little longer (a silent end card holds itself)
VOICE_ROOM_SEC = 0.15  # a beat-snapped spoken shot keeps at least this after its voice
STEP_BEATS = 0.5  # cuts land on the half-beat
EPS = 1e-6
ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
BUILD_LOCK = ROOT / "out" / ".build.lock"  # scripts/studio/buildlock.mjs: one build at a time
# The media venv, as scripts/make.mjs picks it: voice.py needs torch, which the studio_api env may not have.
PYTHON = ROOT / (".venv/Scripts/python.exe" if sys.platform == "win32" else ".venv/bin/python")


def voice_script(plan: Plan) -> dict[str, Any]:
    """A video script for pipeline/voice.py: one scene per spoken shot. Pauses are added here, not there."""
    scenes = [{"say": s.say, "pauseAfterSec": 0} for s in plan.shots if s.say.strip()]
    return {"voiceSpeed": VOICE_SPEED, "scenes": scenes}


STOCK_VOICE = ["--tts", "kokoro", "--speaker", "af_kore"]
KOKORO_VOICES = tuple(json.loads((ROOT / "pipeline/kokoro_voices.json").read_text("utf8"))["prefixes"])


def with_stock_voice(voice_args: list[str]) -> list[str]:
    """voice.py's args with a stock voice unless they choose one: "auto" would clone voices/my_voice."""
    if any(a == "--tts" or a.startswith("--tts=") for a in voice_args):
        return voice_args
    given = [a.split("=", 1)[1] for a in voice_args if a.startswith("--speaker=")]
    if "--speaker" in voice_args:
        given.append(next(iter(voice_args[voice_args.index("--speaker") + 1 :]), ""))
    if not given:
        return [*STOCK_VOICE, *voice_args]
    speaker = given[-1].strip()
    if not speaker or speaker.startswith("-"):  # nothing, or the next flag
        raise ValueError("--speaker needs a voice, for example --speaker af_heart")
    # a speaker alone must still name the engine: "auto" never runs, so a clone is never picked
    return ["--tts", "kokoro" if speaker.lower().startswith(KOKORO_VOICES) else "qwen3", *voice_args]


def apply_voice(plan: Plan, resolved: dict[str, Any]) -> Plan:
    """The plan with each spoken shot's durSec = its voice + a pause, its audio and its words.

    `resolved` is voice.py's output for voice_script(plan): its scenes are the spoken shots, in order.
    """
    data = to_json(plan)
    shots = [s for s in data["shots"] if str(s.get("say", "")).strip()]
    scenes = resolved.get("scenes", [])
    if len(scenes) != len(shots):
        raise ValueError(f"{len(shots)} spoken shot(s) but {len(scenes)} voice scene(s)")
    last = data["shots"][-1] if data["shots"] else None
    for shot, scene in zip(shots, scenes, strict=True):
        voice = float(scene["audioDuration"])
        shot.pop("durBeats", None)  # the voice decides a spoken shot's length
        shot["durSec"] = round(voice + (TAIL_SEC if shot is last else PAUSE_SEC), 3)
        shot["audio"] = scene["audio"]
        shot["words"] = [
            {"text": w["word"], "startSec": w["start"], "endSec": w["end"]}
            for w in scene.get("wordTimings") or []
        ]
    return load_plan(data)


def snap_to_beats(plan: Plan, voice_sec: list[float | None]) -> Plan:
    """With music.bpm, the plan with every shot boundary on the nearest half-beat.

    voice_sec: each shot's voice length in shot order (None when it is silent); a spoken shot keeps at least
    voice + VOICE_ROOM_SEC, a silent one ends on the next grid line at the earliest. durBeats shots keep their
    beats: a length that is not a multiple of half a beat leaves the cut after it off the grid.
    """
    bpm = plan.music.bpm if plan.music else None
    if not bpm:
        return plan
    grid = STEP_BEATS * 60 / float(bpm)
    data = to_json(plan)
    at = 0.0  # where the shot starts, in grid steps: whole numbers, so the written lengths add up on the grid
    for shot, voice in zip(data["shots"], voice_sec, strict=True):
        if "durBeats" in shot:
            at += float(shot["durBeats"]) / STEP_BEATS
            continue
        least = (
            math.floor(at + EPS) + 1
            if voice is None
            else math.ceil(at + (voice + VOICE_ROOM_SEC) / grid - EPS)
        )
        end = max(round(at + float(shot["durSec"]) / grid), least)
        shot["durSec"] = round((end - at) * grid, 6)
        at = end
    return load_plan(data)


@contextmanager
def _build_lock() -> Iterator[None]:
    """Hold the lock make.mjs and `studio build` hold: voice.py rewrites the shared public/build/voice/."""
    if os.environ.get("REEL_BUILD_LOCK"):  # a build that already holds it started us
        yield
        return
    BUILD_LOCK.parent.mkdir(parents=True, exist_ok=True)
    try:
        with BUILD_LOCK.open("x", encoding="utf8") as f:
            f.write(str(os.getpid()))
    except FileExistsError:
        # shortcut: a crashed build's stale lock is not taken over (buildlock.mjs does); the message says how.
        raise OSError(
            f"another build holds {BUILD_LOCK} (process {BUILD_LOCK.read_text('utf8')}): wait for it;"
            " if that process is not running, delete the lock file"
        ) from None
    try:
        yield
    finally:
        if BUILD_LOCK.read_text("utf8") == str(os.getpid()):
            BUILD_LOCK.unlink()


def _run_voice(plan: Plan, voice_args: list[str], stamp: str) -> dict[str, Any]:
    """voice.py's resolved output for the plan, its lines copied to build/plan-voice/<stamp>/."""
    keep = PUBLIC / "build" / "plan-voice" / stamp
    if not PYTHON.exists():
        raise OSError(f"no media Python at {PYTHON}: set up the .venv as the README says")
    with _build_lock(), tempfile.TemporaryDirectory() as tmp:
        script, out = Path(tmp) / "voice.json", Path(tmp) / "voice.resolved.json"
        write_text(script, json.dumps(voice_script(plan), indent=2) + "\n")
        cmd = [
            str(PYTHON),
            str(ROOT / "pipeline/voice.py"),
            "--script",
            str(script),
            "--resolved-out",
            str(out),
        ]
        subprocess.run([*cmd, *with_stock_voice(voice_args)], check=True)
        resolved: dict[str, Any] = json.loads(out.read_text("utf8"))
        keep.mkdir(parents=True)
        for i, scene in enumerate(resolved.get("scenes", []), 1):
            audio = f"build/plan-voice/{stamp}/line-{i:02d}.wav"
            shutil.copyfile(PUBLIC / scene["audio"], PUBLIC / audio)
            scene["audio"] = audio
    return resolved


def main(argv: list[str]) -> int:
    if not argv:
        print(__doc__)
        return 2
    src = Path(argv[0]).resolve()
    stamp = time.strftime("%Y%m%d-%H%M%S")
    try:
        plan = load_plan(json.loads(src.read_text("utf8")))
        if not any(s.say.strip() for s in plan.shots):
            print(f"{src}: no shot has a say line, so there is no voice to time")
            return 2
        resolved = _run_voice(plan, argv[1:], stamp)
        timed = apply_voice(plan, resolved)  # first: it refuses a voice run that doesn't match the shots
        lines = iter(resolved["scenes"])
        timed = snap_to_beats(
            timed, [float(next(lines)["audioDuration"]) if s.say.strip() else None for s in plan.shots]
        )
        out = src.with_name("plan.timed.json")
        if out.exists():
            out = src.with_name(f"plan.timed.{stamp}.json")
        _publish(out, json.dumps(to_json(timed), ensure_ascii=False, indent=2) + "\n")
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as e:
        print(f"cannot time {src}: {type(e).__name__}: {e}")
        return 2
    for n in plan_problems(timed):  # e.g. the voice made the film longer than story.targetSec
        print(f"note: {n}")
    total = sum(float(s.dur_sec or 0) for s in timed.shots)
    print(f"{out} ({total:.2f} s in durSec shots)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
