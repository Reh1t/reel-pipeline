import json
import re
import shutil
import sys
import time
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from studio_api.app import create_app
from studio_api.models import ERROR_CODES, Storyboard, load, storyboard_hash
from studio_api.service import Service, StudioError
from studio_api.trace import read_spans, summarize

FIXTURE = Path(__file__).parent / "fixtures" / "tally-demo"
P = "tally-demo"
SPAN = {
    "stage": "voice",
    "model": None,
    "tokens_in": 0,
    "tokens_out": 0,
    "ms": 1200,
    "ok": True,
    "error_code": None,
}
LLM = {**SPAN, "stage": "llm", "model": "qwen3:14b", "tokens_in": 900, "tokens_out": 300, "ms": 4000}
WORKER = (  # a build that writes spans the way scripts/studio/trace.mjs does
    "import json, os\n"
    "with open(os.environ['STUDIO_TRACE'], 'a', encoding='utf8') as f:\n"
    f"    f.write(json.dumps({LLM!r}) + '\\n')\n"
    f"    f.write(json.dumps({SPAN!r}) + '\\n')\n"
    "print('==> [1/4] voice')\n"
)

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="the storyboard checks run in node")


def write(path: Path, lines: list[str]) -> Path:
    path.write_text("".join(line + "\n" for line in lines), "utf8")
    return path


def test_spans_are_read_and_a_torn_last_line_is_counted_not_fatal(tmp_path: Path) -> None:
    trace = write(tmp_path / "t.jsonl", [json.dumps(LLM), "", json.dumps(SPAN), '{"stage": "ren'])
    spans, bad = read_spans(trace)
    assert [s.stage for s in spans] == ["llm", "voice"] and bad == 1
    assert read_spans(tmp_path / "missing.jsonl") == ([], 0)


def test_a_span_with_an_unknown_error_code_is_rejected(tmp_path: Path) -> None:
    trace = write(tmp_path / "t.jsonl", [json.dumps({**SPAN, "ok": False, "error_code": "OOPS"})])
    assert read_spans(trace) == ([], 1)


def test_totals_per_stage_and_overall_with_tokens_counted_at_zero_cost(tmp_path: Path) -> None:
    failed = {**LLM, "ok": False, "error_code": "LLM_TIMEOUT", "tokens_out": 0}
    spans, _ = read_spans(write(tmp_path / "t.jsonl", [json.dumps(r) for r in (LLM, LLM, SPAN, failed)]))
    total = summarize(spans)
    assert total["total"] == {"spans": 4, "ms": 13200, "tokens_in": 2700, "tokens_out": 600, "cost_usd": 0.0}
    llm = next(s for s in total["stages"] if s["stage"] == "llm")
    assert (llm["count"], llm["ms"], llm["tokens_in"], llm["errors"]) == (3, 12000, 2700, {"LLM_TIMEOUT": 1})
    assert total["errors"] == {"LLM_TIMEOUT": 1}


def built(tmp_path: Path) -> tuple[Service, str]:
    shutil.copytree(FIXTURE, tmp_path / P)
    service = Service(tmp_path, build_command=lambda slug: [sys.executable, "-c", WORKER])
    service.request_approval(P, "agent", "mcp")
    service.approve(
        P, storyboard_hash(load(Storyboard, tmp_path / P / "storyboard.json")), "", "human", "http"
    )
    run_id: str = service.start_build(P, "k1", "agent", "mcp")["runId"]
    for _ in range(300):
        if service.get_build_status(P, run_id)["run"]["state"] != "running":
            return service, run_id
        time.sleep(0.05)
    raise AssertionError("the build never finished")


def test_a_build_gets_its_own_trace_file_and_the_service_sums_it(tmp_path: Path) -> None:
    service, run_id = built(tmp_path)
    trace = service.get_run_trace(P, run_id)
    assert trace["run_id"] == run_id and trace["bad_lines"] == 0
    assert [s["stage"] for s in trace["spans"]] == ["llm", "voice"]
    assert trace["summary"]["total"]["tokens_in"] == 900
    assert (tmp_path / P / "runs" / f"{run_id}.trace.jsonl").exists()
    assert len(service.jobs.runs(P)) == 1  # the trace file is not mistaken for a run


def test_an_unknown_run_has_no_trace(tmp_path: Path) -> None:
    shutil.copytree(FIXTURE, tmp_path / P)
    with pytest.raises(StudioError) as err:
        Service(tmp_path).get_run_trace(P, "nope")
    assert err.value.code == "NOT_FOUND"


def test_the_trace_is_served_over_http(tmp_path: Path) -> None:
    service, run_id = built(tmp_path)
    client = TestClient(create_app(service, "t" * 32), base_url="http://127.0.0.1:4318")
    body = client.get(f"/api/projects/{P}/builds/{run_id}/trace").json()
    assert body["summary"]["total"]["spans"] == 2
    assert client.get(f"/api/projects/{P}/builds/nope/trace").json()["code"] == "NOT_FOUND"


def test_every_error_code_is_exercised_by_some_test() -> None:
    root = Path(__file__).parents[1]
    texts = [p.read_text("utf8") for p in (root / "tests").glob("test_*.py") if p.name != "test_trace.py"]
    texts.append((root / "scripts" / "studio" / "studio.test.mjs").read_text("utf8"))
    blob = "\n".join(texts)
    untested = [c for c in ERROR_CODES if not re.search(rf"\b{c}\b", blob)]
    assert untested == []
