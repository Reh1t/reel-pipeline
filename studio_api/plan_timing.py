"""Voice-first timing: spoken shots take the length of their measured voice line.

python -m studio_api.plan_timing <plan.json> [voice.py args, e.g. --tts kokoro]
    writes a voice script from the shots that speak, runs pipeline/voice.py on it, and writes plan.timed.json
    beside plan.json (plan.json is never changed)
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path
from typing import Any

from studio_api.models import Plan, to_json, write_text
from studio_api.plan import load_plan

PAUSE_SEC = 0.35  # breath after a spoken line
TAIL_SEC = 0.8  # the film's last shot holds a little longer
ROOT = Path(__file__).resolve().parent.parent


def voice_script(plan: Plan) -> dict[str, Any]:
    """A video script for pipeline/voice.py: one scene per spoken shot. Pauses are added here, not there."""
    return {"scenes": [{"say": s.say, "pauseAfterSec": 0} for s in plan.shots if s.say.strip()]}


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


def main(argv: list[str]) -> int:
    if not argv:
        print(__doc__)
        return 2
    src = Path(argv[0]).resolve()
    plan = load_plan(json.loads(src.read_text("utf8")))
    script, resolved = src.with_name("plan.voice.json"), src.with_name("plan.voice.resolved.json")
    write_text(script, json.dumps(voice_script(plan), indent=2) + "\n")
    cmd = [
        sys.executable,  # run this with the media venv (.venv, as scripts/make.mjs): voice.py needs torch
        str(ROOT / "pipeline/voice.py"),
        "--script",
        str(script),
        "--resolved-out",
        str(resolved),
    ]
    subprocess.run([*cmd, *argv[1:]], check=True)
    timed = apply_voice(plan, json.loads(resolved.read_text("utf8")))
    out = src.with_name("plan.timed.json")
    write_text(out, json.dumps(to_json(timed), ensure_ascii=False, indent=2) + "\n")
    total = sum(float(s.dur_sec or 0) for s in timed.shots)
    print(f"{out} ({total:.2f} s in durSec shots)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
