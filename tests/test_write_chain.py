"""The story-chain writer (#582): bible, beat list and one line per beat, each a small call."""

import json
import re
from pathlib import Path
from typing import Any

from test_write import run
from test_write_brief import v2

from studio_api.plan import load_plan, plan_problems
from studio_api.plan_import import word_count
from studio_api.write import next_step
from studio_api.write_chain import beat_count, budget, chain_problems, twist_kinds

BIBLE = {
    "world": "a small house by a river, cut away to show the yard and the soil",
    "characters": "you, the owner",
    "rules": "water pushes, seeps and rises",
    "hook": "the river is a mile away, yet your kitchen floods",
    "payoff": "a dry kitchen while the street floods",
}


def chain_model(fmt: str, short: bool = False) -> Any:
    def model(r: dict[str, Any]) -> Any:
        if r["step"] == "bible":
            return BIBLE
        if r["step"] == "beats":
            n = r["schema"]["properties"]["beats"]["minItems"]
            beat = {"danger": "water", "fix": "sandbags"} if fmt == "build-chain" else {"event": "rivals"}
            return {"beats": [beat] * n}
        if r["step"].endswith(".pad"):
            return {"text": "The bags hold the water back tonight."}
        i, n = map(int, re.search(r"Line (\d+) of (\d+)", r["prompt"]).groups())  # type: ignore[union-attr]
        about = int(re.search(r"About (\d+) words", r["prompt"]).group(1))  # type: ignore[union-attr]
        fill = " ".join(["water"] * (1 if short else about - 7))
        if fmt == "twist":
            kind = twist_kinds(n)[i - 1]
            start = {"reveal": "You see,", "callback": "And the kitchen"}.get(kind, f"Kitchen {kind}")
            return {"text": f"{start} {fill} {fill[:30]}."}
        if i == 1:
            return {"text": f"The river is far, yet the kitchen floods. {fill}."}
        if i == n:
            return {"text": f"Congratulations, you built a flood barrier. {fill}."}
        return {"text": f"But the water seeps under. So you lay {fill}."}

    return model


def test_a_build_chain_is_written_by_small_calls_and_says_but_and_so(tmp_path: Path) -> None:
    d = v2(tmp_path, format="build-chain", seconds=60)
    first = next_step(d)
    assert first["step"] == "bible" and "build chain" in first["prompt"]
    done, steps = run(d, chain_model("build-chain"), limit=40)
    n = beat_count(60)
    assert steps == ["bible", "beats", *[f"line.b{i + 1}" for i in range(n)]], steps
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    lines = [s["say"] for s in plan["shots"]]
    assert len(lines) == n and sum(word_count(x) for x in lines) >= 0.8 * 3.2 * 60
    assert sum(x.startswith("But") for x in lines) == n - 2  # the So/But cap (#507) does not apply
    assert done["done"] and plan_problems(load_plan(plan)) == [], done


def test_every_line_call_holds_only_the_bible_the_line_before_and_its_beats(tmp_path: Path) -> None:
    d = v2(tmp_path, format="build-chain", seconds=60)
    model = chain_model("build-chain")
    prompts: list[str] = []

    def spy(r: dict[str, Any]) -> Any:
        prompts.append(r["prompt"]) if r["step"] == "line.b3" else None
        return model(r)

    run(d, spy, limit=40)
    assert prompts and BIBLE["hook"] in prompts[0] and "But the water seeps under" in prompts[0]
    assert "Congratulations" not in prompts[0]  # no other line: a tiny, fixed context
    assert f"About {budget(60, beat_count(60))} words" in prompts[0]


def test_a_short_line_is_asked_again_once_then_padded(tmp_path: Path) -> None:
    d = v2(tmp_path, format="build-chain", seconds=24)
    _, steps = run(d, chain_model("build-chain", short=True), limit=40)
    assert steps[:5] == ["bible", "beats", "line.b1", "line.b1", "line.b1.pad"], steps
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    assert plan["shots"][0]["say"].endswith("The bags hold the water back tonight.")


def test_a_twist_story_reveals_with_you_see_and_calls_back_line_one(tmp_path: Path) -> None:
    d = v2(tmp_path, format="twist", seconds=40)
    done, _ = run(d, chain_model("twist"), limit=40)
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    assert [s["beat"] for s in plan["shots"]] == twist_kinds(beat_count(40))
    assert done["done"] and done["problems"] == []


def test_the_chain_shapes_are_checked() -> None:
    assert chain_problems("build-chain", 2, 6, "And you dig, then it rains.", "x") == [
        'open with "But" and the new danger',
        'then a sentence that starts with "So" and the fix',
    ]
    assert chain_problems("build-chain", 5, 6, "You built it.", "x")
    assert chain_problems("twist", 4, 6, "It was the ice.", "x")  # the reveal beat needs "You see,"
    assert chain_problems("twist", 5, 6, "The end.", "The pizza table wins") != []
    assert chain_problems("twist", 5, 6, "So the pizza was the trick.", "The pizza table wins") == []
