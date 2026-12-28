"""A brief's own beats drive the outline, and with facts given each line may only claim what they say."""

import json
from pathlib import Path
from typing import Any

from test_write import answer, run
from test_write_brief import notes, v2

from studio_api.write import next_step

FACTS = [
    "Panels make power only while the sun shines.",
    "A tank above the house stores the water for the night.",
    "Disputed: small pumps may last ten years.",
]
BEATS = ["A dry mountain house", "Panels on the roof", "A pump fills the tank", "Water at night"]


def test_given_beats_drive_the_outline_in_order(tmp_path: Path) -> None:
    d = v2(tmp_path, format="explainer", sources=FACTS, beats=BEATS, seconds=30)
    req = next_step(d)
    assert req["step"] == "outline" and all(b in req["prompt"] for b in BEATS)
    assert len(req["schema"]["properties"]["beats"]["required"]) == len(BEATS)
    run(d, limit=40)
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    assert [a.split(": ", 1)[1] for a in plan["story"]["arc"]] == BEATS  # none invented, none reordered


def test_pasted_facts_are_the_facts_and_a_claim_they_dont_hold_is_reworded(tmp_path: Path) -> None:
    d = v2(tmp_path, format="explainer", sources=FACTS, seconds=30)
    asked: dict[str, list[dict[str, Any]]] = {"claims": [], "reword": []}

    def model(r: dict[str, Any]) -> Any:
        if r["step"] in asked:
            asked[r["step"]].append(r)
        if r["step"] == "claims":
            return {"verdicts": [{"line": 2, "ok": False, "claim": "pumps never break"}]}
        if r["step"] == "reword":
            return {"2": {"text": "Too short."}}  # never fits its budget: the last try goes on, flagged
        return answer(r)

    run(d, model, limit=40)
    assert "Panels make power only while the sun shines." in asked["claims"][0]["prompt"]
    assert "Disputed" in asked["claims"][0]["prompt"] and "uncertain" in asked["claims"][0]["prompt"]
    assert "pumps never break" in asked["reword"][0]["prompt"] and list(
        asked["reword"][0]["schema"]["properties"]
    ) == ["2"]
    assert not [q for q in notes(d) if "not read yet" in q]  # pasted facts are read: nothing to ask
    assert len(asked["reword"]) == 3
    assert "writer check: line 2: a claim may not be in the facts: pumps never break" in notes(d)


def test_short_pasted_facts_count_and_links_or_files_do_not() -> None:
    from studio_api.write import Brief, _given_facts

    links = [
        "https://example.com/a",
        "github.com/x/y",
        "www.example.com",
        "~/a.pdf",
        "C:\\a.txt",
        "notes.txt",
        "data2024.csv",
        "Q3.pdf",
        "notes.markdown",
        "/Users/me/My Notes.pdf",
        "C:\\Users\\Sam\\Q3 report.docx",
    ]
    facts = [
        "Panels cost $200",
        "12.50",
        "Q3 notes.pdf",
        "~10 years",
        "~40% of homes use solar",
        "24/7",
        "100km/h",
    ]
    b = Brief(brief="x", sources=[facts[0], *links, *facts[1:]])
    assert _given_facts(b) == "\n".join(
        f"- {f}" for f in facts
    )  # "Q3 notes.pdf": with a space it reads as text


def test_a_link_next_to_a_pasted_fact_is_still_noted_as_not_read(tmp_path: Path) -> None:
    d = v2(
        tmp_path, format="explainer", sources=[" https://example.com/post", "Panels cost $200"], seconds=30
    )
    run(d, answer, limit=46)
    assert "assumption: the sources given are not read yet: the facts come from the brief alone" in notes(d)


def test_a_judge_that_fails_three_times_leaves_the_lines_with_a_note(tmp_path: Path) -> None:
    d = v2(tmp_path, format="explainer", sources=FACTS, seconds=30)

    def model(r: dict[str, Any]) -> Any:
        return {"verdicts": "not a list"} if r["step"] == "claims" else answer(r)

    run(d, model, limit=40)
    assert any("claims check could not run" in q for q in notes(d))


def test_one_or_two_beats_are_refused_and_a_number_in_a_beat_is_a_fact(tmp_path: Path) -> None:
    import pytest

    from studio_api.write import Brief

    with pytest.raises(ValueError, match="at least 3 story beats"):
        Brief(brief="x", beats=["A dry house", "Water at night"])
    beats = ["A dry house", "Panels cost 200 dollars", "Water at night"]
    d = v2(tmp_path, format="explainer", sources=FACTS, beats=beats, seconds=30)
    prompts: list[str] = []

    def model(r: dict[str, Any]) -> Any:
        if r["step"] == "script.b2":
            prompts.append(r["prompt"])
            a = answer(r)
            return {"text": a["text"].rsplit(" ", 1)[0] + " 200"}
        return answer(r)

    run(d, model, limit=46)
    assert len(prompts) == 1  # "200" is in a beat: a fact, not asked again


def test_a_reword_that_returns_the_flagged_line_unchanged_is_asked_again(tmp_path: Path) -> None:
    d = v2(tmp_path, format="explainer", sources=FACTS, seconds=30)
    rewords: list[str] = []
    lines: dict[str, str] = {}

    def model(r: dict[str, Any]) -> Any:
        if r["step"] == "script.b2":
            lines["2"] = answer(r)["text"]
            return {"text": lines["2"]}
        if r["step"] == "claims":
            return {"verdicts": [{"line": 2, "ok": False, "claim": "pumps never break"}]}
        if r["step"] == "reword":
            rewords.append(r["prompt"])
            return {"2": {"text": lines["2"]}}
        return answer(r)

    run(d, model, limit=46)
    assert len(rewords) == 3 and "line 2: it is unchanged" in rewords[1]


def test_a_reword_that_breaks_the_callback_is_noted_on_the_last_try(tmp_path: Path) -> None:
    d = v2(tmp_path, format="explainer", sources=FACTS, seconds=30)
    first: list[str] = []

    def model(r: dict[str, Any]) -> Any:
        if r["step"] == "script.b1":
            first.append(answer(r)["text"])
            return {"text": first[0]}
        if r["step"] == "claims":
            return {"verdicts": [{"line": 1, "ok": False, "claim": "yawns spread by smell"}]}
        if r["step"] == "reword":  # new words only: the close no longer shares a word with the opening
            fresh = [
                "zebra",
                "otter",
                "llama",
                "koala",
                "panda",
                "tiger",
                "camel",
                "horse",
                "moose",
                "bison",
                "eagle",
                "heron",
            ]
            return {"1": {"text": " ".join(fresh[: len(first[0].split())]) + "?"}}
        return answer(r)

    run(d, model, limit=46)
    assert "writer check: line 1: a claim may not be in the facts: yawns spread by smell" in notes(d)
