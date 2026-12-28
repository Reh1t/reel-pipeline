"""Formats as beat grammars (writer plan P-6): code owns the beat order and the word budgets."""

import json
import re
from pathlib import Path
from typing import Any

import pytest
from test_write import STUB, answer, run
from test_write_brief import v2

from studio_api.plan_import import WORDS_PER_SEC
from studio_api.write import GRAMMARS, beats_for, line_problems, next_step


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
    assert req["schema"]["properties"]["beats"]["required"] == kinds  # one idea per beat, keyed by kind

    def model(r: dict[str, Any]) -> Any:
        if r["step"] == "outline":  # the model names each idea's beat; code sets the roles
            beats = {k: f"idea {k}" for k in kinds}
            return {**STUB["outline"], "beats": beats}
        if r["step"] == "script.b3":
            assert "mechanism" in r["prompt"] and "words" in r["prompt"]
        assert r["step"] != "script"  # with a format, one call per beat
        return answer(r)

    run(d, model)
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    assert [a.split(":")[0] for a in plan["story"]["arc"]] == kinds
    assert [s["beat"] for s in plan["shots"] if s.get("say")] == kinds

    done = next_step(d)
    assert done["done"] and done["problems"] == [], done["problems"]
    say = [s["say"] for s in plan["shots"] if s.get("say")]
    beat_sec = [sum(s["durBeats"] for s in plan["shots"] if s["beat"] == k) for k in kinds]
    assert beat_sec.index(max(beat_sec)) == kinds.index("mechanism")  # time follows the word budget
    assert say[0] != say[-1]


def test_script_checks_budgets_both_ways_banned_phrases_the_promise_and_the_callback() -> None:
    beats = beats_for("explainer", 30)
    promise = "Yawns cool the brain"
    short = ["Have you ever wondered why you yawn"] + ["word " * b.words_min for b in beats[1:]]
    got = line_problems(beats, short, promise)
    assert any(p.startswith("line 1:") and "words" in p for p in got)  # too short
    assert any('"have you ever wondered"' in p for p in got)
    assert any("core promise" in p for p in got)
    assert any("answer the opening" in p for p in got)
    assert any("must ask a question" in p for p in got)
    fine = [" ".join([f"sleepy{'abcdefgh'[i]}"] + ["yawn"] * (b.words_min - 1)) for i, b in enumerate(beats)]
    fine[2] = " ".join([promise] + ["yawn"] * (beats[2].words_min - 4))
    fine[0] += "?"
    assert line_problems(beats, fine, promise) == []
    long = [*fine[:-1], "yawn " * (beats[-1].words_max + 1)]
    assert any(p.startswith(f"line {len(beats)}:") for p in line_problems(beats, long, promise))
    subject = [fine[0], "Your " + fine[1], "Your " + fine[2]]  # a subject may open two lines in a row
    assert not [p for p in line_problems(beats, subject, promise) if "starts with" in p]
    same = [fine[0], "So " + fine[1], "So " + fine[2]]  # two links in a row: a list, not a story
    assert 'line 3 starts with "so" like the line before: start it differently' in line_problems(
        beats, same, promise
    )
    apart = [fine[0], "But, " + fine[1], fine[2], "And " + fine[3]]  # So/But/And: one line a video
    assert line_problems(beats, apart[:3], promise) == []
    assert line_problems(beats, apart, promise) == [
        'line 4 starts with "and": line 2 already starts with So, But or And; start this one with its subject'
    ]


def test_a_line_that_fails_is_asked_again_with_the_reason_and_the_third_goes_on_flagged(
    tmp_path: Path,
) -> None:
    d = v2(tmp_path, format="explainer", sources=["notes.txt"], seconds=30)
    asks: list[str] = []

    def model(r: dict[str, Any]) -> Any:
        if r["step"] == "script.b1":
            asks.append(r["prompt"])
            return {"text": "Too short."}
        return answer(r)

    done, _ = run(d, model, limit=16)
    assert len(asks) == 3 and "needs" in asks[1]
    assert any(p.startswith("line 1:") for p in done["problems"])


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


def test_line_checks_read_punctuation_curly_quotes_other_question_marks_and_skip_common_words() -> None:
    beats = beats_for("explainer", 30)[:2]
    q = beats[0]
    pad = " yawn" * q.words_min
    assert any(
        p.startswith('line 1 says "did you know"') for p in line_problems([q], [f"Did you know?{pad}"], "x")
    )
    assert any(
        "in today's world" in p for p in line_problems([q], [f"In today\u2019s world, why{pad}?"], "x")
    )
    assert not [
        p
        for p in line_problems([q], [f"\u0645\u0627 \u0627\u0644\u0630\u064a{pad}\u061f"], "x")
        if "ask" in p
    ]
    opening, close = "Why do you yawn after lunch" + pad + "?", "That is what it means for your brain" + pad
    answer = beats[1].model_copy(update={"callback": True})
    got = line_problems([q, answer], [opening, close.replace("yawn", "word")], "Cool brains")
    assert any(p.startswith("line 2: it must answer the opening line") for p in got)
    assert not [p for p in line_problems(beats, [opening, close], "Cool brains") if "opening" in p]


def test_a_beat_line_is_asked_again_for_the_brief_rules_too(tmp_path: Path) -> None:
    d = v2(tmp_path, format="explainer", sources=["notes.txt"], seconds=30, must_not_say=["bored"])
    asks: list[str] = []

    def model(r: dict[str, Any]) -> Any:
        if r["step"] == "script.b2":
            asks.append(r["prompt"])
            if len(asks) == 1:
                return {"text": " ".join([*answer(r)["text"].split()[:-2], "bored", "99"])}
        return answer(r)

    run(d, model, limit=40)
    assert len(asks) == 2 and 'never say "bored"' in asks[1] and '"99" is not in the brief' in asks[1]


def test_short_or_non_english_openings_and_long_promises_dont_trap_a_line() -> None:
    q, answer = beats_for("explainer", 30)[0], beats_for("explainer", 30)[-1]
    pad = " word" * q.words_min
    got = line_problems([q, answer], [f"Why do we cry{pad}?", f"We cry to heal{pad}"], "x")
    assert not [p for p in got if "opening" in p]  # "cry" is 3 letters: still a content word
    arabic = "\u0644\u0645\u0627\u0630\u0627 \u0646\u062a\u062b\u0627\u0621\u0628\u061f"
    assert not [p for p in line_problems([q, answer], [arabic, "x y"], "x") if "opening" in p]
    beats = beats_for("story", 15)
    long = " ".join(["promise"] * (beats[1].words_max + 1))  # longer than the 35% line can hold
    from studio_api.write import _promise_line

    assert (
        beats[_promise_line(beats, long)].words_max > beats[1].words_max
        or _promise_line(beats, long) == len(beats) - 1
    )


def test_with_a_format_shot_problems_still_get_one_fix_of_the_shots_only(tmp_path: Path) -> None:
    d = v2(tmp_path, format="explainer", sources=["notes.txt"], seconds=30)
    fixes: list[dict[str, Any]] = []

    def model(r: dict[str, Any]) -> Any:
        if r["step"] == "fix":
            fixes.append(r)
        a = answer(r)
        if r["step"] == "slots" and not fixes:  # an on-screen number nobody gave
            k = next(iter(a))
            a[k] = {"shows": 'a clock that reads "77 seconds"'}
        return a

    run(d, model, limit=40)
    assert fixes and "lines" not in fixes[0]["schema"]["properties"] and '"77"' in fixes[0]["prompt"]


def test_a_close_that_copies_the_opening_is_asked_for_new_words() -> None:
    q, answer = beats_for("story", 40)[0], beats_for("story", 40)[-1]
    opening = "Tonight a family eats dinner in their quiet town"
    got = line_problems([q, answer], [opening, opening + ". But safe routes keep them alive."], "x")
    assert "line 2: it repeats the opening line: answer it in new words" in got


def test_word_forms_meet_and_short_common_words_dont_count_as_a_callback() -> None:
    q, answer = beats_for("explainer", 30)[0], beats_for("explainer", 30)[-1]
    answer = answer.model_copy(update={"callback": True})
    pad = " word" * q.words_min
    ok = line_problems([q, answer], [f"Why do we cry{pad}?", f"Crying lets your body rest{pad}"], "x")
    assert not [p for p in ok if "opening" in p]
    other = " thing" * q.words_min
    miss = line_problems([q, answer], [f"Why is the sky blue{pad}?", f"The air scatters light{other}"], "x")
    assert any("answer the opening" in p for p in miss)


def test_a_short_beat_is_not_asked_for_longer_sentences_than_its_budget(tmp_path: Path) -> None:
    d = v2(tmp_path, format="reminder", sources=["notes.txt"], seconds=10)
    prompts: list[str] = []

    def model(r: dict[str, Any]) -> Any:
        if r["step"].startswith("script.b"):
            prompts.append(r["prompt"])
        return answer(r)

    run(d, model, limit=40)
    short = [p for p in prompts if int(re.search(r"-(\d+) words, spoken", p).group(1)) < 6]  # type: ignore[union-attr]
    assert short and not [p for p in short if "of 6-" in p]


def test_once_a_line_opens_with_so_but_or_and_the_next_beats_are_told_not_to(tmp_path: Path) -> None:
    d = v2(tmp_path, format="explainer", seconds=30)
    prompts: dict[str, str] = {}

    def model(r: dict[str, Any]) -> Any:
        prompts[r["step"]] = r["prompt"]
        a = answer(r)
        return {"text": "So " + a["text"]} if r["step"] == "script.b2" else a

    run(d, model, limit=40)
    assert "Do not start with So, But or And: line 2 already does." in prompts["script.b4"]
    assert "Do not start with So" not in prompts["script.b2"]
    assert "start with the subject" in prompts["script.b1"]  # never invited to open with a link word
    assert "start with a link word" not in prompts["script.b1"]


def test_a_format_outline_gives_one_idea_per_beat_keyed_by_its_kind(tmp_path: Path) -> None:
    d = v2(tmp_path, format="how-to", seconds=35)
    req = next_step(d)
    beats = req["schema"]["properties"]["beats"]
    kinds = ["problem", "need", "steps", "result", "mistake"]  # the format's order
    assert list(beats["properties"]) == beats["required"] == kinds  # one idea per beat: "steps" can't split
    for n, beats in enumerate(
        [
            {k: f"idea {k}" for k in kinds if k not in ("result", "mistake")},
            {"problem": "x", "need": "y"},  # under 3: still the beats' names, not a list length
        ]
    ):
        e = v2(tmp_path / f"short{n}", format="how-to", seconds=35)
        next_step(e)
        (e / "outline.json").write_text(json.dumps({**STUB["outline"], "beats": beats}), "utf8")
        again = next_step(e)
        assert again["step"] == "outline" and "problem, need, steps, result, mistake" in again["prompt"]
    for bad in ("[]", "null"):  # not an object: refused and asked again, never a crash
        e = v2(tmp_path / f"bad{bad}", format="how-to", seconds=35)
        next_step(e)
        (e / "outline.json").write_text(bad, "utf8")
        assert next_step(e)["step"] == "outline"
    shuffled = {k: f"idea {k}" for k in reversed(kinds)}  # keyed: each idea lands on its own beat
    (d / "outline.json").write_text(json.dumps({**STUB["outline"], "beats": shuffled}), "utf8")
    assert next_step(d)["step"] == "script.b1"
    outline = json.loads((d / "outline.json").read_text("utf8"))
    assert outline["beats"]["problem"] == "idea problem"
