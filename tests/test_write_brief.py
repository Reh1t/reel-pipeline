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
    d = v2(tmp_path / "a", format="launch", sources=["https://example.com/app"])
    _, steps = run(d)
    assert steps[0] == "outline" and not [q for q in notes(d) if q.startswith(("question:", "assumption:"))]
    d = brief(tmp_path / "b")  # a brief.json from before v2 has no format: no guess step, no notes
    _, steps = run(d)
    assert steps[0] == "outline" and not [q for q in notes(d) if q.startswith(("question:", "assumption:"))]


def test_must_say_cta_and_language_reach_the_prompts_and_the_checks(tmp_path: Path) -> None:
    d = v2(
        tmp_path,
        format="explainer",
        sources=["notes.txt"],
        must_say=["contagious"],
        must_not_say=["cool down your brain"],
        cta="Follow for one why a day",
        language="en",
    )
    req = next_step(d)
    assert "contagious" in req["prompt"] and "Follow for one why a day" in req["prompt"]
    assert "English" in req["system"]
    done, _ = run(d)
    said = " ".join(STUB["script"]["lines"]).lower()
    assert ("contagious" in said) or any('must say "contagious"' in p for p in done["problems"])
