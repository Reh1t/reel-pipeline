"""Formats as beat grammars (writer plan P-6): code owns the beat order and the word budgets."""

import json
from pathlib import Path
from typing import Any

import pytest
from test_write import STUB, answer, run
from test_write_brief import v2

from studio_api.plan_import import WORDS_PER_SEC
from studio_api.write import GRAMMARS, beats_for, next_step


def shares(g: Any) -> list[float]:
    return [b.share / sum(x.share for x in g.beats) for b in g.beats]


@pytest.mark.parametrize(
    "fmt", ["explainer", "story", "launch", "app-promo", "reminder", "how-made", "how-to"]
)
def test_each_format_has_a_grammar_with_budgets_that_fill_the_time(fmt: str) -> None:
    g = GRAMMARS[fmt]
    assert g.beats[0].fits == "hook" and g.beats[-1].fits == "close"
    beats = beats_for(fmt, 30)
    assert [b.kind for b in beats] == [b.kind for b in g.beats]  # 30 s keeps the optional beats
    mid = sum(b.words_min + b.words_max for b in beats) / 2
    assert abs(mid - 30 * WORDS_PER_SEC) <= 0.1 * 30 * WORDS_PER_SEC  # the voice speed the timing check uses
    assert all(
        b.words_max <= 30 * b_share * WORDS_PER_SEC * 1.15
        for b, b_share in zip(beats, shares(g), strict=True)
    )
    short = beats_for(fmt, 15)
    assert len(short) == len([b for b in g.beats if not b.optional])  # short videos drop optional beats


def test_with_a_format_the_outline_fills_ideas_and_code_keeps_the_order(tmp_path: Path) -> None:
    d = v2(tmp_path, format="explainer", sources=["notes.txt"], seconds=30)
    req = next_step(d)
    kinds = [b.kind for b in beats_for("explainer", 30)]
    assert req["step"] == "outline" and all(k in req["prompt"] for k in kinds)
    n = len(kinds)
    assert (
        req["schema"]["properties"]["beats"]["minItems"]
        == n
        == req["schema"]["properties"]["beats"]["maxItems"]
    )

    def model(r: dict[str, Any]) -> Any:
        if r["step"] == "outline":  # the model's roles are wrong on purpose: code sets them
            beats = [{"role": "proof", "idea": f"idea {k}"} for k in kinds]
            return {**STUB["outline"], "beats": beats}
        if r["step"] == "script":
            assert "mechanism" in r["prompt"] and "words" in r["prompt"]
            return {
                "lines": [f"Line {k} about yawning, and why." for k in kinds[:-1]]
                + [STUB["outline"]["core_promise"]]
            }
        return answer(r)

    run(d, model)
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    assert [a.split(":")[0] for a in plan["story"]["arc"]] == kinds
    assert [s["beat"] for s in plan["shots"] if s.get("say")] == kinds


def test_a_format_brief_without_seconds_is_planned_at_the_length_its_budgets_use(tmp_path: Path) -> None:
    d = v2(tmp_path, format="explainer", sources=["notes.txt"])
    req = next_step(d)
    assert "(30 seconds)" in req["prompt"]
    run(d)
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    assert plan["story"]["targetSec"] == 30


def test_story_and_how_to_follow_their_arcs() -> None:
    assert [b.kind for b in GRAMMARS["story"].beats] == [
        "setup",
        "inciting",
        "stakes",
        "doubt",
        "turn",
        "resolution",
    ]
    assert [b.kind for b in GRAMMARS["how-to"].beats] == ["problem", "need", "steps", "result", "mistake"]
    assert [b.kind for b in beats_for("how-to", 30) if b.callback] == [
        "result"
    ]  # it solves the opening problem
