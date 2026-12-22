"""The draft-stage eval: its scoring and wiring, tested without an LLM (a fake draft worker)."""

import json
import shutil
from datetime import UTC, datetime
from pathlib import Path

import pytest

from studio_api.evals import CASES, Case, Score, load_cases, main, report, run_case, score
from studio_api.service import Service

FIXTURE = Path(__file__).parent / "fixtures" / "tally-demo"
TALLY = Case(
    slug="tally-demo",
    product="Free for up to 50 receipts a month.",
    idea="(fixture)",
    scenes=(8, 12),
    max_seconds=60,
)

# A draft worker that "writes" the fixture storyboard and one LLM span, as scripts/studio.mjs draft does.
FAKE_DRAFT = f"""
import fs from "node:fs";
import path from "node:path";
const [cmd, slug, ...rest] = process.argv.slice(2);
if (cmd !== "draft" || !rest.includes("--no-compose")) process.exit(9);
if (process.env.FAKE_NO_WRITE) {{ console.error("ollama not running"); process.exit(4); }} // wrote nothing
fs.copyFileSync({json.dumps(str(FIXTURE / "storyboard.json"))},
  path.join(process.env.STUDIO_PROJECTS_DIR, slug, "storyboard.json"));
fs.appendFileSync(process.env.STUDIO_TRACE, JSON.stringify({{stage: "llm", model: "fake:1b", tokens_in: 900,
  tokens_out: 400, ms: 1200, ok: true, error_code: null}}) + "\\n");
if (process.env.FAKE_HANG) setTimeout(() => {{}}, 60000); // a stalled model
else if (process.env.FAKE_FAIL) {{ console.error("ollama went away"); process.exit(3); }}
"""

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="the checks run in node")


def fixture_service(tmp_path: Path) -> Service:
    shutil.copytree(FIXTURE, tmp_path / "tally-demo")
    return Service(tmp_path)


def test_a_good_storyboard_passes_every_check(tmp_path: Path) -> None:
    s = score(TALLY, fixture_service(tmp_path), seconds=1.0, trace=tmp_path / "none.jsonl")
    assert s.valid_json and s.scenes == 10 and s.scenes_in_range and not s.unsourced and not s.banned_found
    assert s.within_length and set(s.policy.values()) == {"pass"} and len(s.policy) == 5
    assert s.ok


def test_each_failure_is_scored(tmp_path: Path) -> None:
    service = fixture_service(tmp_path)
    strict = TALLY.model_copy(update={"scenes": (2, 4), "max_seconds": 5, "banned": ["SHOEBOX"]})
    s = score(strict, service, seconds=1.0, trace=tmp_path / "none.jsonl")
    assert not s.scenes_in_range and not s.within_length and s.banned_found == ["SHOEBOX"] and not s.ok
    (tmp_path / "tally-demo" / "storyboard.json").write_text('{"scenes": 3}', "utf8")
    s = score(TALLY, service, seconds=1.0, trace=tmp_path / "none.jsonl")
    assert (s.valid_json, s.ok) == (False, False) and "validation error" in s.error


def test_a_case_runs_the_draft_worker_and_counts_its_tokens(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    fake = tmp_path / "fake-studio.mjs"
    fake.write_text(FAKE_DRAFT, "utf8")
    monkeypatch.setattr("studio_api.evals.STUDIO", fake)
    s = run_case(TALLY, model="")
    assert s.ok and (s.llm_calls, s.tokens_in, s.tokens_out) == (1, 900, 400)
    md = report([s], {"model": "fake:1b", "policy_version": 1, "commit": "abc1234", "date": "2026-12-14"})
    assert "fake:1b" in md and "| tally-demo | pass |" in md


def test_the_committed_cases_are_six_fictional_briefs() -> None:
    cases = load_cases()
    assert len(cases) == 6 and len({c.slug for c in cases}) == 6
    for c in cases:
        assert 1 <= c.scenes[0] <= c.scenes[1] and c.max_seconds > 0 and c.banned
        assert (CASES / f"{c.slug}.yaml").exists()  # the file name is the slug


def test_a_policy_block_fails_the_case(tmp_path: Path) -> None:
    strict = tmp_path / "policy.yaml"
    rule = "  - id: scene.max_words\n    severity: block\n    message: m\n    max: 2\n"
    strict.write_text(f"policy_version: 7\nrules:\n{rule}", "utf8")
    shutil.copytree(FIXTURE, tmp_path / "tally-demo")
    s = score(TALLY, Service(tmp_path, policy_path=strict), seconds=1.0, trace=tmp_path / "none.jsonl")
    assert s.policy == {"scene.max_words": "block"} and s.policy_version == 7 and not s.ok


@pytest.mark.parametrize(
    ("env", "error"),
    [("FAKE_FAIL", "ollama went away"), ("FAKE_HANG", "timed out"), ("FAKE_NO_WRITE", "ollama not running")],
)
def test_a_failed_or_stalled_draft_fails_the_case_and_says_why(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, env: str, error: str
) -> None:
    fake = tmp_path / "fake-studio.mjs"
    fake.write_text(FAKE_DRAFT, "utf8")
    monkeypatch.setattr("studio_api.evals.STUDIO", fake)
    monkeypatch.setattr("studio_api.evals.TIMEOUT", 3)
    monkeypatch.setenv(env, "1")
    keep = tmp_path / "kept"
    s = run_case(TALLY, model="", keep=keep)
    assert not s.ok and error in s.error
    kept = keep / "tally-demo.storyboard.json"
    if env == "FAKE_NO_WRITE":  # nothing to score or keep, and still a score, not a crash
        assert not s.valid_json and not kept.exists()
    else:  # what it wrote is still scored and kept
        assert s.valid_json and kept.read_bytes() == (FIXTURE / "storyboard.json").read_bytes()
    assert error in report([s], {"model": "m", "policy_version": 1, "commit": "c", "date": "d"})


def test_runs_never_overwrite_each_other(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    fake = tmp_path / "fake-studio.mjs"
    fake.write_text(FAKE_DRAFT, "utf8")
    monkeypatch.setattr("studio_api.evals.STUDIO", fake)
    monkeypatch.setattr("studio_api.evals.RESULTS", tmp_path / "results")
    frozen = datetime(2026, 12, 14, 11, 20, 40, tzinfo=UTC)  # both runs start in the same second
    monkeypatch.setattr(
        "studio_api.evals.datetime", type("Clock", (), {"now": staticmethod(lambda tz: frozen)})
    )
    (tmp_path / "results").mkdir()
    (tmp_path / "results" / "2026-12-14-112040.md").write_text("an older run, saved without a folder", "utf8")
    main(["--case", "quillnote"])
    main(["--case", "quillnote"])
    runs = sorted((tmp_path / "results").glob("*.json"))
    assert len(runs) == 2 and "older run" in (tmp_path / "results" / "2026-12-14-112040.md").read_text("utf8")
    for run in runs:  # each run keeps the storyboards it scored, so a reader can check any verdict
        assert (run.with_suffix("") / "quillnote.storyboard.json").exists()


def test_a_run_stopped_partway_keeps_the_cases_it_finished(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr("studio_api.evals.RESULTS", tmp_path / "results")
    monkeypatch.setattr(
        "studio_api.evals.load_cases", lambda: [TALLY, TALLY.model_copy(update={"slug": "two"})]
    )

    def run(case: Case, model: str, keep: Path | None = None) -> Score:
        if case.slug == "two":
            raise KeyboardInterrupt  # the watchdog kills the run here
        return Score(case=case.slug, ok=True, seconds=1.0, llm_calls=1, tokens_in=1, tokens_out=1)

    monkeypatch.setattr("studio_api.evals.run_case", run)
    with pytest.raises(KeyboardInterrupt):
        main([])
    (saved,) = (tmp_path / "results").glob("*.json")
    assert [s["case"] for s in json.loads(saved.read_text("utf8"))["scores"]] == ["tally-demo"]
