"""The draft-stage eval: its scoring and wiring, tested without an LLM (a fake draft worker)."""

import json
import shutil
from pathlib import Path

import pytest

from studio_api.evals import CASES, Case, load_cases, report, run_case, score
from studio_api.service import Service

FIXTURE = Path(__file__).parent / "fixtures" / "tally-demo"
TALLY = Case(slug="tally-demo", product="(fixture)", idea="(fixture)", scenes=(8, 12), max_seconds=60)

# A draft worker that "writes" the fixture storyboard and one LLM span, as scripts/studio.mjs draft does.
FAKE_DRAFT = f"""
import fs from "node:fs";
import path from "node:path";
const [cmd, slug, ...rest] = process.argv.slice(2);
if (cmd !== "draft" || !rest.includes("--no-compose")) process.exit(9);
fs.copyFileSync({json.dumps(str(FIXTURE / "storyboard.json"))},
  path.join(process.env.STUDIO_PROJECTS_DIR, slug, "storyboard.json"));
fs.appendFileSync(process.env.STUDIO_TRACE, JSON.stringify({{stage: "llm", model: "fake:1b", tokens_in: 900,
  tokens_out: 400, ms: 1200, ok: true, error_code: null}}) + "\\n");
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
