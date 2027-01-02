"""Library sounds made in code (pipeline/sfx.py): a plan naming one this checkout lacks gets it made first."""

from __future__ import annotations

import subprocess
import sys

from studio_api.models import Plan
from studio_api.plan import PUBLIC
from studio_api.plan_timing import PYTHON, ROOT

SFX = "library/sfx/"  # where pipeline/sfx.py writes its sounds


def missing_sounds(plan: Plan) -> list[str]:
    """The library sounds the plan's layers name that public/ does not hold."""
    # library\sfx\x.wav and ./library/sfx/x.wav name the same file
    paths = {x.asset.replace("\\", "/").removeprefix("./") for s in plan.shots for x in s.layers}
    named = {a for a in paths if a.startswith(SFX)}
    return sorted(a for a in named if not (PUBLIC / a).is_file())


def make_missing_sounds(plan: Plan) -> list[str]:
    """Run `pipeline/sfx.py --missing` (the media Python) when the plan names absent library sounds.

    Returns the ones still missing; the plan check then names them, so a person never sees a plan they
    can't approve.
    """
    if not missing_sounds(plan):
        return []
    cmd = [str(PYTHON), str(ROOT / "pipeline" / "sfx.py"), "--missing"]
    try:
        # its prints stay off stdout, where the MCP server speaks JSON-RPC
        subprocess.run(cmd, check=True, cwd=ROOT, timeout=300, stdout=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError) as e:  # e.g. no media .venv: the plan check names the file
        print(f"pipeline/sfx.py --missing could not make the plan's sounds: {e}", file=sys.stderr)
    return missing_sounds(plan)
