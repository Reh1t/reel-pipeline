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
    assert req["schema"]["properties"]["beats"]["minItems"] == len(BEATS)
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
    ]
    b = Brief(brief="x", sources=["Panels cost $200", *links, "12.50", "Q3 notes.pdf"])
    assert _given_facts(b) == "- Panels cost $200\n- 12.50\n- Q3 notes.pdf"  # with a space it reads as text


def test_a_judge_that_fails_three_times_leaves_the_lines_with_a_note(tmp_path: Path) -> None:
    d = v2(tmp_path, format="explainer", sources=FACTS, seconds=30)

    def model(r: dict[str, Any]) -> Any:
        return {"verdicts": "not a list"} if r["step"] == "claims" else answer(r)

    run(d, model, limit=40)
    assert any("claims check could not run" in q for q in notes(d))
