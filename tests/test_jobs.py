import os
import shutil
import sys
import time
from pathlib import Path

import pytest

from studio_api.models import BuildRun, ProjectState, Storyboard, load, storyboard_hash
from studio_api.service import BuildStatus, Service, StudioError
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


def finished(service: Service, run_id: str) -> tuple[ProjectState, BuildRun]:
    """The project's state and the run, once the run has ended."""
    for _ in range(300):
        status = service.get_build_status(P, run_id)
        if status.run and status.run.state != "running":
            return status.state, status.run
        time.sleep(0.05)
    raise AssertionError("the build never finished")


def test_a_build_runs_the_worker_and_records_its_stages(tmp_path: Path) -> None:
    service = approved(make(tmp_path, "ok"))
    run = service.start_build(P, "k1", "agent", "mcp")
    state, done = finished(service, run.run_id)
    assert (state, done.state) == ("built", "succeeded")
    assert done.stages == ["[1/4] voice", "[2/4] render"]
    assert str(service.root) in done.output_tail  # this projects dir
    last = service.store.events(P)[-1]
    assert (last.command, last.actor, last.payload["run_id"]) == ("finish_build", "system", run.run_id)
    assert service.store.replay(P) == ProjectState.BUILT


def test_the_same_key_twice_starts_one_build(tmp_path: Path) -> None:
    service = approved(make(tmp_path, "hang"))
    first = service.start_build(P, "k1", "agent", "mcp")
    again = service.start_build(P, "k1", "agent", "mcp")
    assert again.run_id == first.run_id
    assert sum(e.command == "start_build" for e in service.store.events(P)) == 1
    service.cancel_build(P, first.run_id, "agent", "mcp")


def test_a_crashed_worker_fails_the_build_with_its_output(tmp_path: Path) -> None:
    service = approved(make(tmp_path, "crash"))
    state, run = finished(service, service.start_build(P, "k1", "agent", "mcp").run_id)
    assert state == "failed"
    assert (run.error, run.exit_code) == ("WORKER_EXIT", 3)
    assert "voice model missing" in run.output_tail


def test_cancel_stops_the_worker(tmp_path: Path) -> None:
    service = approved(make(tmp_path, "hang"))
    run_id = service.start_build(P, "k1", "agent", "mcp").run_id
    service.cancel_build(P, run_id, "agent", "mcp")
    state, run = finished(service, run_id)
    assert state == "failed" and run.error == "CANCELLED"
    assert service.jobs.alive() == []  # the process tree is gone
    assert service.store.events(P)[-1].command == "cancel_build"  # its exit is not reported as a crash


def test_a_build_that_runs_too_long_is_stopped(tmp_path: Path) -> None:
    service = approved(make(tmp_path, "hang", timeout=1))
    state, run = finished(service, service.start_build(P, "k1", "agent", "mcp").run_id)
    assert state == "failed" and run.error == "TIMEOUT"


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
    state, run = finished(service, service.start_build(P, "k1", "agent", "mcp").run_id)
    assert state == "failed" and run.error == "WORKER_EXIT"


def test_status_shows_the_latest_build_and_the_qa_report(tmp_path: Path) -> None:
    service = approved(make(tmp_path, "ok"))
    assert service.get_build_status(P) == BuildStatus(state=ProjectState.APPROVED, run=None)
    run_id = service.start_build(P, "k1", "agent", "mcp").run_id
    finished(service, run_id)
    assert service.get_build_status(P).run == service.jobs.get(P, run_id)
    (tmp_path / P / "qa").mkdir()
    (tmp_path / P / "qa" / "report.md").write_text("# QA\nall pass\n", "utf8")
    assert service.get_qa_report(P).report == "# QA\nall pass\n"


def test_a_new_process_can_cancel_a_build_it_did_not_start(tmp_path: Path) -> None:
    first = approved(make(tmp_path, "hang"))
    run_id = first.start_build(P, "k1", "agent", "mcp").run_id
    later = Service(tmp_path)  # e.g. the MCP server restarted mid-build: no process record, only the files
    status = later.cancel_build(P, run_id, "agent", "mcp")
    assert status.state == "failed" and status.run and status.run.state == "cancelled"
    first.jobs._cancelled.add(run_id)  # clean up the orphan the first process still owns
    jobs_proc = first.jobs._procs[run_id]
    jobs_proc.kill()
    jobs_proc.wait()


def test_two_saves_of_one_run_do_not_share_a_temp_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """A build's watcher thread and a cancel from another service can save the same run at once (#51)."""
    jobs = make(tmp_path, "ok").jobs
    run = BuildRun(
        run_id="r1", idempotency_key="k", state="running", stages=[], started_at="2026-12-14T00:00:00Z",
        finished_at=None, exit_code=None, error=None, output_tail=[],
    )  # fmt: skip
    cancelled = run.model_copy(update={"state": "cancelled", "error": "CANCELLED"})
    real_replace = os.replace
    interleaved = False

    def replace(src: str | os.PathLike[str], dst: str | os.PathLike[str]) -> None:
        nonlocal interleaved
        if not interleaved:  # the other writer saves between this write and its rename
            interleaved = True
            jobs._save(P, cancelled)
        real_replace(src, dst)

    monkeypatch.setattr(os, "replace", replace)
    jobs._save(P, run)
    runs = tmp_path / P / "runs"
    assert load(BuildRun, runs / "r1.json") == run  # parses; the last rename wins
    assert [p.name for p in runs.iterdir()] == ["r1.json"]  # no temp file left behind
