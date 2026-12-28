"""The plan-writer eval (writer plan P-19): cases, scoring and report, run with the fake model (no Ollama)."""

import json
from pathlib import Path

import pytest

from studio_api.writer_evals import Case, Score, load_cases, main, report, run_case, score


def test_cases_load_with_source_packs_and_gold_facts() -> None:
    cases = load_cases()
    assert {c.slug for c in cases} >= {"yawn", "doorway", "ice", "purr"}
    for c in cases:
        assert 3 <= len(c.sources) <= 5 and len(c.gold) >= 3 and c.false_claims


@pytest.mark.parametrize("slug", [c.slug for c in load_cases()])
def test_every_case_writes_a_plan_with_the_fake_model(tmp_path: Path, slug: str) -> None:
    s = run_case(next(c for c in load_cases() if c.slug == slug), model="", fake=True, root=tmp_path)
    assert s.error == "" and s.plan_written, s.error  # 2D styles need text and steps slots, not shows


def test_fake_run_writes_a_plan_and_scores_it(tmp_path: Path) -> None:
    case = next(c for c in load_cases() if c.slug == "ice")
    s = run_case(case, model="", fake=True, root=tmp_path)
    assert s.error == "" and s.plan_written
    assert s.answers >= 4 and s.rejected == 0
    assert s.gold_used == 3 and s.gold_total == 4  # the fake says the first three gold facts
    assert s.hook_words == 8 and s.hook_ok
    assert s.promise_at == pytest.approx(0.0)  # the fake's promise is its first line
    assert s.words_per_sec and not s.pace_ok  # 3 short lines for 30 s: far too slow
    assert (tmp_path / "ice" / "research" / "index.json").is_file()


def test_each_check_is_scored(tmp_path: Path) -> None:
    case = Case.model_validate(
        {
            "slug": "t",
            "brief": "why?",
            "seconds": 6,
            "sources": [{"title": "a", "text": "It has 3 legs."}],
            "gold": [{"fact": "three legs", "keys": ["legs", "three|3"]}],
            "false_claims": ["air bubbles"],
        }
    )
    run_case(case, model="", fake=True, root=tmp_path)
    plan = tmp_path / "t" / "plan.json"
    data = json.loads(plan.read_text("utf8"))
    lines = ["Have you ever wondered why it has 3 legs and 9 eyes?", "Let\u2019s dive in.", "Done."]
    for shot, line in zip([s for s in data["shots"] if s.get("say")], lines, strict=True):
        shot["say"] = line
    data["shots"][0]["layers"] = [  # a fixed background under the slot layer
        {"block": "bg.paper", "params": {}},
        {"block": "x", "params": {"shows": "a cat's paw with 12 claws and \u201cair bubbles\u201d"}},
    ]
    data["shots"][1]["layers"] = [  # a word slot under a caption
        {"block": "type.kinetic", "params": {"text": "about 5 legs"}},
        {"block": "caption.karaoke", "params": {"wordsPerLine": 3}},
    ]
    data["shots"][2]["layers"] = [{"block": "diagram.process", "params": {"steps": ["Count 7 toes", "Done"]}}]
    plan.write_text(json.dumps(data), "utf8")
    s = score(case, tmp_path / "t", seconds=1.0, trace=tmp_path / "none.jsonl")
    assert s.banned_found == ["have you ever wondered", "let's dive"] and not s.hook_ok
    assert s.false_found == ["air bubbles"] and s.unsourced == [
        "5",
        "7",
        "9",
    ]  # 12 is in the picture, not on screen
    assert s.gold_used == 1 and s.promise_at is None  # "three legs" is the fake promise; no line says it
    assert s.pace_ok  # 16 words in 6 s


def test_report_has_a_table_per_part_with_its_target() -> None:
    s = Score(case="yawn", plan_written=True, words_per_sec=2.5, pace_ok=True, hook_ok=True, promise_at=0.2)
    s.answers, s.gold_used, s.gold_total, s.seconds = 4, 3, 4, 200.0
    md = report([s], {"date": "2026-12-28", "model": "fake", "commit": "abc"})
    for part in ("P-7 hook", "P-8 script", "P-3 facts", "P-10 claims", "P-18 models"):
        assert part in md
    assert "2.3-3.2 words/s" in md and "| yawn | yes |" in md


def test_main_saves_json_and_markdown_without_overwriting(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("studio_api.writer_evals.RESULTS", tmp_path / "results")
    for _ in range(2):
        main(["--fake", "--case", "yawn"])
    saved = sorted((tmp_path / "results").glob("*.json"))
    assert len(saved) == 2 and len(list((tmp_path / "results").glob("*.md"))) == 2
    assert json.loads(saved[0].read_text("utf8"))["scores"][0]["case"] == "yawn"
    with pytest.raises(SystemExit):  # a typo runs nothing and saves nothing
        main(["--fake", "--case", "yawm"])
    assert len(list((tmp_path / "results").glob("*.json"))) == 2


def test_a_run_with_no_model_named_is_labelled_per_step(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("studio_api.writer_evals.RESULTS", tmp_path)
    monkeypatch.setattr("studio_api.writer_evals.run_case", lambda c, m, **_: Score(case=c.slug))
    monkeypatch.delenv("STUDIO_MODEL", raising=False)
    main(["--case", "yawn"])
    assert [p.name.endswith("-writer-per-step.json") for p in tmp_path.glob("*.json")] == [True]


def test_a_format_case_counts_every_step_answer(tmp_path: Path) -> None:
    case = next(c for c in load_cases() if c.slug == "solar-panels")  # a how-to: format, beat lines
    s = run_case(case, model="", fake=True, root=tmp_path)
    w = tmp_path / "solar-panels" / "write"
    beat_lines = len(list(w.glob("script.b*.json")))
    assert beat_lines >= 4 and s.answers >= beat_lines + 4  # format, outline, the lines, choose, slots
    assert (tmp_path / "solar-panels.trace.jsonl").name.startswith("solar-panels")  # one trace a case
