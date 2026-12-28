"""Storyboard <-> plan. The round trip is lossless: same storyboard hash, so an approval stays valid.

A storyboard scene becomes one shot with one `legacy.<scene>` layer. The shot keeps what a plan edits
(the voice line, what it proves, its beat); the layer's params keep every other scene key as the file had it.
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any

from studio_api.blocks import MIN_SEC, SCENE_MIN_SEC

ASPECTS = ("9:16", "16:9", "1:1", "4:5")  # PlanFormat.aspect
WORDS_PER_SEC = 2.5  # as scripts/studio/copy.mjs (a test keeps them equal)
PLAN_KEYS = (
    "project",
    "draftedBy",
    "findings",
    "story",
    "scenes",
    "openQuestions",
)  # storyboard keys a plan owns
SHOT_KEYS = ("say", "proves", "beat")  # scene keys the shot owns; "scene" lives in the block name


def word_count(say: str) -> int:
    return len(words(say))


def words(say: str) -> list[str]:
    """Runs of letters, marks, digits and apostrophes (any script); everything else splits, as in copy.mjs."""
    keep = "".join(
        c if unicodedata.category(c)[0] in "LMN" or c in "'\u2019" else " "
        for c in unicodedata.normalize("NFC", say)
    )
    return [t for t in keep.split() if re.search(r"[^\W_]", t)]


def scene_seconds(say: str, scene: str) -> float:
    """A rough length: speech at the studio's rate, raised to the scene's minimum + 0.2 s.

    compose.mjs sceneSeconds also adds each example's pause (0.5-0.8 s), so real scenes run a bit longer.
    """
    # shortcut: no example pauses (spread over examples/*.json); P1 measures the voice instead.
    speech = word_count(say) / WORDS_PER_SEC
    return round(max(speech, MIN_SEC.get(scene, SCENE_MIN_SEC) + 0.2), 2)


def _scene_id(v: Any) -> str:
    """A scene id as a canonical integer string: 1.0 -> "1" (JSON writes both as 1), -1 -> "-1"."""
    if isinstance(v, bool) or not isinstance(v, int | float) or v != int(v):
        raise ValueError(f"scene id {v!r} is not a whole number")
    return str(int(v))


def storyboard_to_plan(sb: dict[str, Any], aspect: str) -> dict[str, Any]:
    shots = []
    for s in sb["scenes"]:
        params = {k: v for k, v in s.items() if k not in ("id", "scene", *SHOT_KEYS)}
        shot = {
            "id": _scene_id(s["id"]),
            "say": s["say"],
            "proves": s["proves"],
            "durSec": scene_seconds(s["say"], s["scene"]),
            "layers": [{"block": f"legacy.{s['scene']}", "params": params}],
        }
        if "beat" in s:
            shot["beat"] = s["beat"]
        shots.append(shot)
    return {
        "schemaVersion": 1,
        "project": sb["project"],
        "draftedBy": sb["draftedBy"],
        "format": {"aspect": aspect},
        "findings": sb["findings"],
        "story": sb["story"],
        "shots": shots,
        "openQuestions": sb["openQuestions"],
        "legacyStoryboard": {k: v for k, v in sb.items() if k not in PLAN_KEYS},  # e.g. "version", if present
    }


def plan_to_storyboard(plan: dict[str, Any]) -> dict[str, Any]:
    scenes = []
    for shot in plan["shots"]:
        layers = shot.get("layers", [])
        legacy: dict[str, Any] = layers[0] if len(layers) == 1 else {"block": ""}
        sid = str(shot["id"])
        if not legacy["block"].startswith("legacy.") or not re.fullmatch(r"0|-?[1-9][0-9]*", sid):
            raise ValueError(
                f"shot {shot['id']} is not a storyboard scene: needs a numeric id and one legacy layer"
            )
        clash = {"id", "scene", *SHOT_KEYS} & set(legacy.get("params", {}))
        if clash:
            raise ValueError(f"shot {shot['id']}: params must not hold {sorted(clash)} (the shot owns them)")
        scene = {
            "id": int(sid),
            "say": shot.get("say", ""),
            "proves": shot.get("proves", ""),
            "scene": legacy["block"].removeprefix("legacy."),
            **legacy.get("params", {}),
        }
        if "beat" in shot:
            scene["beat"] = shot["beat"]
        scenes.append(scene)
    return {
        **plan.get("legacyStoryboard", {}),
        "project": plan["project"],
        "draftedBy": plan.get("draftedBy", ""),
        "findings": plan["findings"],
        "story": plan["story"],
        "scenes": scenes,
        "openQuestions": plan.get("openQuestions", []),
    }
