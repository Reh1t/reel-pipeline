"""The story-chain writer (#582): bible, beat list and one line per beat, each a small call."""

import json
import re
from pathlib import Path
from typing import Any

from test_write import run
from test_write_brief import notes, v2

from studio_api.plan import load_plan, plan_problems
from studio_api.plan_import import word_count
from studio_api.write import next_step
from studio_api.write_chain import (
    beat_count,
    brief_problems,
    budget,
    chain_problems,
    repeats,
    span,
    twist_kinds,
)

BIBLE = {
    "world": "a small house by a river, cut away to show the yard and the soil",
    "characters": "you, the owner",
    "rules": "water pushes, seeps and rises",
    "hook": "the river is a mile away, yet your kitchen floods",
    "payoff": "a dry kitchen while the street floods",
}


WORDS = ["apple", "bread", "chair", "dune", "eagle", "fence", "grape", "hill"]
WORDS += ["igloo", "jelly", "kite", "lemon", "mango", "nest", "olive", "piano", "quilt", "robin"]


def chain_model(fmt: str, short: bool = False) -> Any:
    def model(r: dict[str, Any]) -> Any:
        if r["step"] == "bible":
            return BIBLE
        if r["step"] == "beats":
            n = r["schema"]["properties"]["beats"]["minItems"]
            one = lambda k: {"danger": f"{WORDS[k]} danger", "fix": f"{WORDS[k]} fix"}  # noqa: E731
            return {"beats": [one(k) if fmt == "build-chain" else {"event": WORDS[k]} for k in range(n)]}
        if r["step"].startswith("card."):  # a new piece each line, framed, then the wide view
            k, n = r["schema"]["properties"]["framings"]["minItems"], r["step"][len("card.b") :]
            add = [{"id": f"piece-{n}", "thing": "sandbag", "icon": "package", "where": "ground"}]
            marks = [
                {"target": f"piece-{n}", "mark": "arrow", "label": ""},
                {"target": "wide", "mark": "none"},
            ]
            return {"add": add, "remove": [], "framings": (marks * 2)[:k], "effect": "shake"}
        if r["step"].endswith(".pad"):
            return {"text": "The bags hold the water back tonight."}
        i, n = map(int, re.search(r"Line (\d+) of (\d+)", r["prompt"]).groups())  # type: ignore[union-attr]
        about = int(re.search(r"(\d+)-\d+ words", r["prompt"]).group(1)) + 2  # type: ignore[union-attr]
        fill = " ".join([WORDS[i]] * (1 if short else about - 6))
        if fmt == "twist":
            kind = twist_kinds(n)[i - 1]
            start = {"reveal": "You see,", "callback": "And the kitchen"}.get(kind, f"Kitchen {kind}")
            return {"text": f"{start} {fill} {WORDS[i]} {WORDS[i]} {WORDS[i]}."}
        if i == 1:
            return {"text": f"The river is far, yet the kitchen floods. {fill.capitalize()} {WORDS[0]}."}
        if i == n:
            return {"text": f"Congratulations, you built a flood barrier. {fill.capitalize()}."}
        return {"text": f"But {WORDS[i]} rises. So you {fill} {WORDS[i - 1]}."}

    return model


def test_a_build_chain_is_written_by_small_calls_and_says_but_and_so(tmp_path: Path) -> None:
    d = v2(tmp_path, format="build-chain", seconds=60)
    first = next_step(d)
    assert first["step"] == "bible" and "build chain" in first["prompt"]
    done, steps = run(d, chain_model("build-chain"), limit=40)
    n = beat_count(60)
    lines, cards = [f"line.b{i + 1}" for i in range(n)], [f"card.b{i + 1}" for i in range(n)]
    assert steps == ["bible", "beats", *lines, *cards], steps
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    said = [s["say"] for s in plan["shots"]]  # each framing says its sentence of the line
    assert len(said) == 2 * n and sum(word_count(x) for x in said) >= 0.8 * 3.2 * 60
    assert sum(x.startswith("But") for x in said) == n - 2  # the So/But cap (#507) does not apply
    assert done["done"] and plan_problems(load_plan(plan)) == [], done


def test_every_line_call_holds_only_the_bible_the_line_before_and_its_beats(tmp_path: Path) -> None:
    d = v2(tmp_path, format="build-chain", seconds=60)
    model = chain_model("build-chain")
    prompts: list[str] = []

    def spy(r: dict[str, Any]) -> Any:
        prompts.append(r["prompt"]) if r["step"] == "line.b3" else None
        return model(r)

    run(d, spy, limit=40)
    assert prompts and BIBLE["hook"] in prompts[0] and "But chair rises" in prompts[0]
    assert "Congratulations" not in prompts[0]  # no other line: a tiny, fixed context
    lo, hi = span(budget(60, beat_count(60)))
    assert f"{lo}-{hi} words" in prompts[0]


def test_a_short_line_is_asked_again_once_then_padded(tmp_path: Path) -> None:
    d = v2(tmp_path, format="build-chain", seconds=24)
    _, steps = run(d, chain_model("build-chain", short=True), limit=40)
    assert steps[:5] == ["bible", "beats", "line.b1", "line.b1", "line.b1.pad"], steps
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    assert "The bags hold the water back tonight." in [s["say"] for s in plan["shots"]][:3]


def test_a_twist_story_reveals_with_you_see_and_calls_back_line_one(tmp_path: Path) -> None:
    d = v2(tmp_path, format="twist", seconds=40)
    done, _ = run(d, chain_model("twist"), limit=40)
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    assert [a.split(":")[0] for a in plan["story"]["arc"]] == twist_kinds(beat_count(40))
    assert done["done"] and done["problems"] == []


def test_the_chain_shapes_are_checked() -> None:
    assert chain_problems("build-chain", 2, 6, "And you dig, then it rains.", "x") == [
        'open with "But" and the new danger',
        'then a sentence that starts with "So" and the fix',
    ]
    assert chain_problems("build-chain", 5, 6, "You built it.", "x")
    fix = "Line the hole with stone walls"
    assert chain_problems("build-chain", 2, 6, "But rain comes. So you cover it with dirt.", "x", fix=fix)
    told = "But water seeps in. So you line it with stones."
    assert chain_problems("build-chain", 2, 6, told, "x", fix=fix) == []
    assert chain_problems("twist", 4, 6, "It was the ice.", "x")  # the reveal beat needs "You see,"
    assert chain_problems("twist", 5, 6, "The end.", "The pizza table wins") != []
    assert chain_problems("twist", 5, 6, "So the pizza was the trick.", "The pizza table wins") == []


def test_a_line_or_beat_that_repeats_an_earlier_one_is_found() -> None:
    assert repeats("But rain floods the yard again.", ["Sand bags.", "Rain floods the yard."]) == 2
    assert repeats("But wind tears the roof.", ["Rain floods the yard."]) == 0


def test_a_twist_callback_may_echo_the_opening_beat_and_line(tmp_path: Path) -> None:
    model = chain_model("twist")

    def echo(r: dict[str, Any]) -> Any:
        got = model(r)
        if r["step"] == "beats":
            got["beats"][-1] = dict(got["beats"][0])  # the callback tells the hook again
        elif r["step"] == f"line.b{beat_count(40)}":
            got = {"text": "Kitchen hook apple apple apple apple apple bread bread bread bread again."}
        return got

    d = v2(tmp_path, format="twist", seconds=40)
    done, steps = run(d, echo, limit=40)
    assert steps.count("beats") == 1 and done["done"], steps
    assert not [q for q in notes(d) if "repeats" in q]


def test_the_brief_rules_reach_every_line_and_the_last_line_carries_the_call_to_action(
    tmp_path: Path,
) -> None:
    rules = {"must_say": ["Acme Vault"], "must_not_say": ["free"], "cta": "Visit acme.com"}
    d = v2(tmp_path, format="build-chain", seconds=24, **rules)
    model, prompts = chain_model("build-chain"), {}

    def spy(r: dict[str, Any]) -> Any:
        prompts[r["step"]] = r["prompt"]
        return model(r)

    run(d, spy, limit=40)
    n = beat_count(24)
    assert "Never say: free." in prompts["line.b2"] and "Visit acme.com" not in prompts["line.b2"]
    assert "This line must say: Acme Vault." in prompts[f"line.b{n}"]
    assert '"Visit acme.com"' in prompts[f"line.b{n}"]
    assert any("call to action" in q for q in notes(d)) and any("Acme Vault" in q for q in notes(d))


def test_brief_problems_find_a_banned_word_and_a_missing_must_say_or_cta() -> None:
    class B:
        must_say, must_not_say, cta = ["Acme Vault"], ["free"], "Visit acme.com"

    assert brief_problems(B, "It is free today.", [], last=False) == ['never say "free"']
    assert brief_problems(B, "Congratulations. Visit acme.com", ["Acme Vault holds."], last=True) == []
    got = brief_problems(B, "Congratulations.", [], last=True)
    assert 'the script must say "Acme Vault"' in got and any("call to action" in p for p in got)


def test_another_languages_line_is_not_held_to_english_openers() -> None:
    assert chain_problems("build-chain", 2, 6, "لیکن پانی بڑھتا ہے", "", english=False) == []
    assert chain_problems("twist", 5, 6, "سو، یہ چال تھی", "ایک میز", english=False) == []


def test_a_pad_that_breaks_a_rule_is_asked_again_then_dropped(tmp_path: Path) -> None:
    model = chain_model("build-chain", short=True)

    def bad_pad(r: dict[str, Any]) -> Any:
        return {"text": "Then 40 bags hold it."} if r["step"].endswith(".pad") else model(r)

    d = v2(tmp_path, format="build-chain", seconds=24)
    _, steps = run(d, bad_pad, limit=60)
    assert steps.count("line.b1.pad") == 3, steps
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    assert "40" not in plan["shots"][0]["say"]


def test_a_line_is_told_which_numbers_it_may_use(tmp_path: Path) -> None:
    d = v2(tmp_path, format="build-chain", seconds=24, brief="Keep a home dry for 30 days of rain.")
    model, prompts = chain_model("build-chain"), []
    run(d, lambda r: (prompts.append(r["prompt"]) if r["step"] == "line.b2" else None) or model(r), limit=40)
    assert prompts and "Numbers you may use: 30." in prompts[0]


def test_numbers_in_the_call_to_action_are_allowed_and_nothing_is_padded_after_it(tmp_path: Path) -> None:
    d = v2(tmp_path, format="build-chain", seconds=24, cta="Get 20% off today")
    model = chain_model("build-chain", short=True)
    n = beat_count(24)

    def spy(r: dict[str, Any]) -> Any:
        if r["step"] == f"line.b{n}":
            return {"text": "Congratulations, you built a dry home. Get 20% off today"}
        return model(r)

    _, steps = run(d, spy, limit=60)
    assert f"line.b{n}.pad" not in steps, steps
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    assert plan["shots"][-1]["say"].endswith("Get 20% off today")
    assert not [q for q in notes(d) if "20" in q and "not in the brief" in q]
