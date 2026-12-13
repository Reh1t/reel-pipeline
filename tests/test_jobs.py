import shutil
import sys
import time
from pathlib import Path

import pytest

from studio_api.models import ProjectState, Storyboard, load, storyboard_hash
from studio_api.service import Service, StudioError
from studio_api.store import IllegalTransition

FIXTURE = Path(__file__).parent / "fixtures" / "tally-demo"
P = "tally-demo"
WORKERS = {  # stand-ins for `node scripts/studio.mjs build <slug>`
    "ok": "import os; print('==> [1/4] voice'); print('==> [2/4] render')"
    "; print(os.environ['STUDIO_PROJECTS_DIR'])",
    "crash": "import sys; print('==> [1/4] voice'); sys.stderr.write('voice model missing\\n'); sys.exit(3)",
    "hang": "import time; print('==> [1/4] voice', flush=True); time.sleep(60)",
    "missing": "",  # the build command can't be started at all
}

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="the storyboard checks run in node")


def make(tmp_path: Path, worker: str, timeout: float = 30) -> Service:
    shutil.copytree(FIXTURE, tmp_path / P)
    code = WORKERS[worker]
    command = [sys.executable, "-c", code] if code else [str(tmp_path / "no-such-program")]
    return Service(tmp_path, build_command=lambda slug: command, timeout=timeout)


def approved(service: Service) -> Service:
    service.request_approval(P, "agent", "mcp")
    sb_hash = storyboard_hash(load(Storyboard, service.root / P / "storyboard.json"))
    service.approve(P, sb_hash, "", "human", "http")
    return service


def finished(service: Service, run_id: str) -> dict[str, object]:
    for _ in range(300):
        status = service.get_build_status(P, run_id)
        if status["run"]["state"] != "running":  # type: ignore[index]
            return status
        time.sleep(0.05)
    raise AssertionError("the build never finished")


def test_a_build_runs_the_worker_and_records_its_stages(tmp_path: Path) -> None:
    service = approved(make(tmp_path, "ok"))
    run = service.start_build(P, "k1", "agent", "mcp")
    status = finished(service, run["runId"])
    assert status["state"] == "built"
    assert status["run"]["state"] == "succeeded"  # type: ignore[index]
    assert status["run"]["stages"] == ["[1/4] voice", "[2/4] render"]  # type: ignore[index]
    assert str(service.root) in status["run"]["outputTail"]  # type: ignore[index]  # this projects dir
    last = service.store.events(P)[-1]
    assert (last.command, last.actor, last.payload["run_id"]) == ("finish_build", "system", run["runId"])
    assert service.store.replay(P) == ProjectState.BUILT


def test_the_same_key_twice_starts_one_build(tmp_path: Path) -> None:
    service = approved(make(tmp_path, "hang"))
    first = service.start_build(P, "k1", "agent", "mcp")
    again = service.start_build(P, "k1", "agent", "mcp")
    assert again["runId"] == first["runId"]
    assert sum(e.command == "start_build" for e in service.store.events(P)) == 1
    service.cancel_build(P, first["runId"], "agent", "mcp")


def test_a_crashed_worker_fails_the_build_with_its_output(tmp_path: Path) -> None:
    service = approved(make(tmp_path, "crash"))
    status = finished(service, service.start_build(P, "k1", "agent", "mcp")["runId"])
    run = status["run"]
    assert status["state"] == "failed"
    assert (run["error"], run["exitCode"]) == ("WORKER_EXIT", 3)  # type: ignore[index]
    assert "voice model missing" in run["outputTail"]  # type: ignore[index]


def test_cancel_stops_the_worker(tmp_path: Path) -> None:
    service = approved(make(tmp_path, "hang"))
    run_id = service.start_build(P, "k1", "agent", "mcp")["runId"]
    service.cancel_build(P, run_id, "agent", "mcp")
    status = finished(service, run_id)
    assert status["state"] == "failed" and status["run"]["error"] == "CANCELLED"  # type: ignore[index]
    assert service.jobs.alive() == []  # the process tree is gone
    assert service.store.events(P)[-1].command == "cancel_build"  # its exit is not reported as a crash


def test_a_build_that_runs_too_long_is_stopped(tmp_path: Path) -> None:
    service = approved(make(tmp_path, "hang", timeout=1))
    status = finished(service, service.start_build(P, "k1", "agent", "mcp")["runId"])
    assert status["state"] == "failed" and status["run"]["error"] == "TIMEOUT"  # type: ignore[index]


def test_an_unapproved_storyboard_does_not_build(tmp_path: Path) -> None:
    service = make(tmp_path, "ok")
    with pytest.raises(IllegalTransition):
        service.start_build(P, "k1", "agent", "mcp")
    assert not (tmp_path / P / "runs").exists()


def test_a_wrong_approval_does_not_build(tmp_path: Path) -> None:
    service = approved(make(tmp_path, "ok"))
    approval = tmp_path / P / "approval.json"
    approval.write_text(approval.read_text("utf8").replace('"hash": "', '"hash": "0'), "utf8")
    with pytest.raises((StudioError, IllegalTransition)) as exc:
        service.start_build(P, "k1", "agent", "mcp")
    assert getattr(exc.value, "status", 409) == 409
    assert service.store.state(P) != ProjectState.BUILDING


def test_builds_over_http(tmp_path: Path) -> None:
    from fastapi.testclient import TestClient

    from studio_api.app import create_app

    service = approved(make(tmp_path, "ok"))
    client = TestClient(create_app(service, "t" * 32), base_url="http://127.0.0.1:4318")
    started = client.post(f"/api/projects/{P}/builds", json={"idempotency_key": "k1"}).json()
    finished(service, started["runId"])
    status = client.get(f"/api/projects/{P}/builds/{started['runId']}").json()
    assert status["state"] == "built" and status["run"]["stages"] == ["[1/4] voice", "[2/4] render"]
    assert client.get(f"/api/projects/{P}/builds/nope").json()["code"] == "NOT_FOUND"
    assert client.get(f"/api/projects/{P}/qa").status_code == 404  # the fake worker writes no report
    cancel = client.post(f"/api/projects/{P}/builds/{started['runId']}/cancel")
    assert cancel.status_code == 409  # a finished build can't be cancelled


def test_a_build_that_cannot_start_is_failed_not_left_running(tmp_path: Path) -> None:
    service = approved(make(tmp_path, "missing"))
    run_id = service.start_build(P, "k1", "agent", "mcp")["runId"]
    status = finished(service, run_id)
    assert status["state"] == "failed" and status["run"]["error"] == "WORKER_EXIT"  # type: ignore[index]


def test_status_shows_the_latest_build_and_the_qa_report(tmp_path: Path) -> None:
    service = approved(make(tmp_path, "ok"))
    assert service.get_build_status(P) == {"state": "approved", "run": None}
    run_id = service.start_build(P, "k1", "agent", "mcp")["runId"]
    finished(service, run_id)
    assert service.get_build_status(P)["run"]["runId"] == run_id  # type: ignore[index]
    (tmp_path / P / "qa").mkdir()
    (tmp_path / P / "qa" / "report.md").write_text("# QA\nall pass\n", "utf8")
    assert service.get_qa_report(P) == {"report": "# QA\nall pass\n"}


def test_a_new_process_can_cancel_a_build_it_did_not_start(tmp_path: Path) -> None:
    first = approved(make(tmp_path, "hang"))
    run_id = first.start_build(P, "k1", "agent", "mcp")["runId"]
    later = Service(tmp_path)  # e.g. the MCP server restarted mid-build: no process record, only the files
    status = later.cancel_build(P, run_id, "agent", "mcp")
    assert status["state"] == "failed" and status["run"]["state"] == "cancelled"  # type: ignore[index]
    first.jobs._cancelled.add(run_id)  # clean up the orphan the first process still owns
    jobs_proc = first.jobs._procs[run_id]
    jobs_proc.kill()
    jobs_proc.wait()
