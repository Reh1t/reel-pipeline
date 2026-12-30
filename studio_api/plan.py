"""plan.json: load (migrating older versions) and check the edit plan.

python -m studio_api.plan check <plan.json>    prints the problems; exit 1 if there are any, 2 if unreadable
python -m studio_api.plan storyboard <plan.json>    prints the plan's storyboard (studio script --plan)
python -m studio_api.plan import <storyboard.json> [aspect]
    writes plan.json beside it (never over one); aspect defaults to the one the studio builds
"""

from __future__ import annotations

import json
import math
import os
import re
import sys
import tempfile
from collections.abc import Callable
from pathlib import Path
from typing import Any

from pydantic import JsonValue

from studio_api.blocks import BLOCKS, NEEDS_ASSET, WORDS
from studio_api.models import Layer, Plan, Scene, Storyboard, to_json
from studio_api.sequences import known
from studio_api.typefaces import undrawable

PLAN_VERSION = 1
MIN_SHOT_SEC = 0.6
PUBLIC = Path(__file__).parents[1] / "public"  # what the renderer serves (staticFile)
EPS = 1e-6  # 1.15 * 6 is 6.8999999999999995 in floats: a 6.9 s plan must still pass
# schemaVersion N -> N+1. A Plan change bumps PLAN_VERSION and adds its step here: saved plans keep loading.
MIGRATIONS: dict[int, Callable[[dict[str, Any]], dict[str, Any]]] = {}


class PlanVersionError(ValueError):
    pass


def _in_public(asset: str) -> bool:
    """A relative path to a file inside public/: no URL, drive or absolute path (as timing.ts voice paths)."""
    if re.match(r"^[a-z][a-z0-9+.-]*:|^[/\\]", asset, re.I):
        return False
    path = (PUBLIC / asset).resolve()
    return path.is_relative_to(PUBLIC.resolve()) and path.is_file()


def _quote_of(params: dict[str, Any]) -> str:
    """A type.quote layer's quoteOf, any case ("Person" is a person)."""
    kind = params.get("quoteOf")
    return kind.strip().lower() if isinstance(kind, str) else ""


def load_plan(data: Any) -> Plan:
    return Plan.model_validate(migrate_plan(data))


def migrate_plan(data: Any) -> dict[str, Any]:
    """The plan dict at PLAN_VERSION: older versions migrated step by step, newer ones refused."""
    if not isinstance(data, dict):
        raise PlanVersionError(f"plan.json must hold a JSON object (got {type(data).__name__})")
    version = data.get("schemaVersion", 1)
    if isinstance(version, bool) or not isinstance(version, int) or version < 1:  # True is an int
        raise PlanVersionError(f"schemaVersion must be a whole number from 1 (got {version!r})")
    if version > PLAN_VERSION:
        raise PlanVersionError(
            f"plan.json is schemaVersion {version}, newer than this studio ({PLAN_VERSION}): update it"
        )
    while version < PLAN_VERSION:
        data = {**MIGRATIONS[version](data), "schemaVersion": version + 1}
        version += 1
    out: dict[str, Any] = data
    return out


def shot_seconds(dur_sec: float | None, dur_beats: float | None, bpm: float | None) -> float | None:
    if dur_sec is not None:
        return float(dur_sec)
    if dur_beats is not None and bpm:
        return float(dur_beats) * 60 / float(bpm)
    return None


def plan_problems(plan: Plan, length: bool = True) -> list[str]:
    """Problems that make a plan unrenderable; an empty list means it can render.

    length=False leaves out the 85-115% total check, which is advice while a plan is being edited.
    """
    return [text for _, _, text in problem_list(plan, length)]


Problem = tuple[str, str, str]  # (shot id or "" for the whole plan, kind, message)


def problem_list(plan: Plan, length: bool = True) -> list[Problem]:
    """plan_problems with a stable (shot, kind) key on each, so edits can tell new problems from old."""
    problems: list[Problem] = []
    bpm = plan.music.bpm if plan.music else None
    seen: set[str] = set()
    total = 0.0
    for s in plan.shots:
        if s.id in seen:
            problems.append((s.id, "duplicate", f'duplicate shot id "{s.id}"'))
        seen.add(s.id)
        if not s.layers:
            problems.append((s.id, "no-layers", f"{s.id}: no layers"))
        problems += [
            (s.id, "unknown-block", f'{s.id}: unknown block "{x.block}"')
            for x in s.layers
            if x.block not in BLOCKS
        ]
        if {"type.kinetic", "caption.karaoke"} <= {x.block for x in s.layers}:  # one text channel per shot
            problems.append(
                (s.id, "two-texts", f"{s.id}: slam text and karaoke captions on one shot; keep one")
            )
        if s.sequence and not known(s.sequence):
            problems.append((s.id, "unknown-sequence", f'{s.id}: unknown sequence "{s.sequence}"'))
        problems += [
            (s.id, "no-asset", f'{s.id}: block "{x.block}" needs an asset')
            for x in s.layers
            if x.block in NEEDS_ASSET and not x.asset.strip()
        ]
        problems += [
            (s.id, "asset-path", f'{s.id}: asset "{x.asset}" is not a file under public/')
            for x in s.layers
            if x.block in NEEDS_ASSET and x.asset.strip() and not _in_public(x.asset)
        ]
        missing = undrawable(s)
        if missing:  # the render would show a placeholder
            problems.append((s.id, "no-glyph", f"{s.id}: no vendored font can draw {' '.join(missing)}"))
        problems += [  # a respectful quote always says who or what it quotes
            (s.id, "quote-source", f"{s.id}: a quote of a {_quote_of(x.params)} needs its source")
            for x in s.layers
            if x.block == "type.quote"
            and _quote_of(x.params) in ("person", "text")
            and not (isinstance(x.params.get("source"), str) and str(x.params["source"]).strip())
        ]
        if (s.dur_sec is None) == (s.dur_beats is None):
            problems.append((s.id, "length", f"{s.id}: give exactly one of durSec or durBeats"))
            continue
        if s.dur_beats is not None and not bpm:
            problems.append((s.id, "no-bpm", f"{s.id}: durBeats needs music.bpm"))
            continue
        sec = shot_seconds(s.dur_sec, s.dur_beats, bpm) or 0.0
        if sec < MIN_SHOT_SEC:
            problems.append((s.id, "too-short", f"{s.id}: {sec:.2f} s is shorter than {MIN_SHOT_SEC} s"))
        total += sec
    target = float(plan.story.target_sec)
    if not 0 < target < math.inf:  # story.targetSec is shared with storyboards, so it is checked here
        problems.append(
            ("", "target", f"story.targetSec must be above 0 and finite (got {plan.story.target_sec})")
        )
    if not plan.shots:  # its own check: reported whatever targetSec is
        problems.append(("", "no-shots", "no shots"))
    elif length and not problems and not 0.85 * target - EPS <= total <= 1.15 * target + EPS:
        problems.append(("", "total", f"total {total:.1f} s is outside 85-115% of {plan.story.target_sec} s"))
    return problems


def shown_words(layer: Layer) -> list[JsonValue]:
    """What the viewer reads in a layer: its block's `words` params, or an imported scene's screen content."""
    if layer.block not in WORDS:
        return [layer.params.get("screen")]
    values = [layer.params.get(name) for name in WORDS[layer.block]]  # unset: the block draws nothing there
    flat = [x for v in values for x in (v if isinstance(v, list) else [v])]
    return [str(x) for x in flat if isinstance(x, str | int | float) and not isinstance(x, bool)]


def as_storyboard(plan: Plan) -> Storyboard:
    """The plan as the policy reads it: each shot is a scene, numbered from 1, with all its layers show."""
    scenes = [
        Scene(
            id=i, say=s.say, shows="", proves=s.proves, scene="", fit="", new_scene_need="",
            screen={
                "words": [w for x in s.layers for w in shown_words(x)],
                "layers": [x.params for x in s.layers],
            },
        )
        for i, s in enumerate(plan.shots, 1)
    ]  # fmt: skip
    return Storyboard(
        project=plan.project, drafted_by=plan.drafted_by, findings=plan.findings, story=plan.story,
        scenes=scenes, open_questions=[],
    )  # fmt: skip


def _aspect_of(sb: dict[str, Any]) -> str:
    """The aspect the studio builds: story.format, else 16:9 (compose.mjs: story.format || base.aspect)."""
    from studio_api.plan_import import ASPECTS

    own = sb.get("story", {}).get("format")
    return str(own) if own in ASPECTS else "16:9"


def _publish(out: Path, text: str) -> None:
    """Write `out` whole or not at all, and never over an existing file."""
    with tempfile.NamedTemporaryFile("w", encoding="utf8", newline="\n", dir=out.parent, delete=False) as f:
        tmp = Path(f.name)
    try:
        tmp.write_text(text, "utf8", newline="\n")
        os.link(tmp, out)  # atomic, and raises FileExistsError instead of replacing
    finally:
        tmp.unlink()  # our own temp file


def import_storyboard(path: Path, aspect: str | None) -> int:
    from studio_api.plan_import import storyboard_to_plan

    out = path.with_name("plan.json")
    if out.exists():
        print(f"{out} exists: not overwritten")
        return 2
    try:
        sb = json.loads(path.read_text("utf8"))
        aspect = aspect or _aspect_of(sb)
        data = storyboard_to_plan(sb, aspect)
        notes = plan_problems(load_plan(data))  # the schema must pass; layout notes are shown, not fatal
        _publish(out, json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as e:
        print(f"cannot import {path}: {type(e).__name__}: {e}")
        return 2
    for n in notes:  # e.g. a short script: lengths are an estimate until the voice is measured
        print(f"note: {n}")
    print(f"{out} ({aspect})")
    return 0


def export_storyboard(path: Path) -> int:
    from studio_api.plan_import import plan_to_storyboard

    try:
        data = json.loads(path.read_text("utf8"))
        sb = plan_to_storyboard(to_json(load_plan(data)))  # the migrated plan, with only the keys it set
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as e:
        print(f"cannot export {path}: {type(e).__name__}: {e}")
        return 2
    sys.stdout.reconfigure(encoding="utf8")  # type: ignore[union-attr]  # Windows consoles default to cp1252
    print(json.dumps(sb, ensure_ascii=False))
    return 0


def main(argv: list[str]) -> int:
    if len(argv) == 2 and argv[0] == "storyboard":
        return export_storyboard(Path(argv[1]))
    if len(argv) in (2, 3) and argv[0] == "import":
        return import_storyboard(Path(argv[1]), argv[2] if len(argv) == 3 else None)
    if len(argv) != 2 or argv[0] != "check":
        print(__doc__)
        return 2
    try:
        plan = load_plan(json.loads(Path(argv[1]).read_text("utf8")))
    except (OSError, ValueError) as e:  # ValueError covers bad JSON, non-UTF-8, version and validation
        print(f"cannot read {argv[1]}: {e}")
        return 2  # unreadable; 1 means readable but with problems
    problems = plan_problems(plan)
    for p in problems:
        print(p)
    print(f"{len(plan.shots)} shot(s), {len(problems)} problem(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
