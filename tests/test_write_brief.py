"""Brief v2 (writer plan P-1): format, language, must-say, sources, assumptions and at most 3 questions."""

import json
from pathlib import Path
from typing import Any

from test_write import STUB, answer, brief, run

from studio_api.write import next_step


def v2(tmp: Path, **fields: Any) -> Path:
    d = brief(tmp)
    (d / "brief.json").write_text(json.dumps({**STUB["brief"], **fields}), "utf8")
    return d


def notes(d: Path) -> list[str]:
    return [q for q in json.loads((d.parent / "plan.json").read_text("utf8"))["openQuestions"]]


def test_no_format_is_guessed_and_an_unsure_guess_is_asked(tmp_path: Path) -> None:
    d = v2(tmp_path, format="")
    req = next_step(d)
    assert req["step"] == "format" and "how-made" in json.dumps(req["schema"])

    def model(r: dict[str, Any]) -> Any:
        return {"format": "explainer", "sure": False} if r["step"] == "format" else answer(r)

    done, steps = run(d, model)
    assert steps[0] == "format" and done["done"]
    got = notes(d)
    asked = [q for q in got if q.startswith("question: ")]
    assert any("explainer" in q for q in asked) and any("source" in q for q in asked) and len(asked) <= 3
    assert "assumption: format: explainer (guessed)" in got
    assert any(q.startswith("assumption: no sources") for q in got)


def test_a_complete_brief_asks_nothing_and_old_briefs_skip_the_intake(tmp_path: Path) -> None:
    d = v2(tmp_path / "a", format="launch", sources=["app.txt"])
    research = d.parent / "research"
    research.mkdir()
    (research / "app.txt").write_text("The app turns notes into reminders.", "utf8")
    (research / "index.json").write_text(
        json.dumps({"sources": [{"kind": "user", "file": "app.txt"}]}), "utf8"
    )
    _, steps = run(d)
    assert steps[0] == "outline" and not [q for q in notes(d) if q.startswith(("question:", "assumption:"))]
    d = v2(tmp_path / "c", format="launch", sources=["https://example.com/app"])  # named but not read yet
    run(d)
    assert any("not read yet" in q for q in notes(d)) and any(q.startswith("question:") for q in notes(d))
    d = brief(tmp_path / "b")  # a brief.json from before v2 has no format: no guess step, no notes
    _, steps = run(d)
    assert steps[0] == "outline" and not [q for q in notes(d) if q.startswith(("question:", "assumption:"))]


def test_must_say_cta_and_language_reach_the_prompts_and_the_checks(tmp_path: Path) -> None:
    d = v2(
        tmp_path,
        format="explainer",
        sources=["notes.txt"],
        must_say=["contagious"],
        must_not_say=["cools your brain"],
        cta="Follow for one why a day",
        language="en",
    )
    req = next_step(d)
    assert "contagious" in req["prompt"] and "Follow for one why a day" in req["prompt"]
    assert "English" in req["system"]
    run(d, limit=16)  # the stub's script misses the must-say and says the banned phrase
    got = [q for q in notes(d) if q.startswith("writer check")]
    assert 'writer check: the script must say "contagious"' in got
    assert 'writer check: the video must not say or show "cools your brain"' in got
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    assert plan["story"]["cta"] == "Follow for one why a day"
    d = v2(tmp_path / "ur", format="explainer", language="ur")
    assert "Urdu" in next_step(d)["system"]
