import os
import shutil
import sys
import threading
import time
from collections.abc import Callable
from pathlib import Path

import pytest

from studio_api.models import BuildRun, ProjectState, Storyboard, load, storyboard_hash, write_text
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
    "waits": "import os, time; print('==> [1/4] voice', flush=True)\n"  # goes on once the test says so
    "while not os.path.exists(os.path.join(os.environ['STUDIO_PROJECTS_DIR'], 'go')): time.sleep(0.05)\n"
    "print('==> [2/4] render', flush=True)",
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


def wait_for(ready: Callable[[], bool], what: Callable[[], str], seconds: float = 15) -> None:
    """Poll until ready; fail with what it was waiting for (and the state then) instead of hanging CI."""
    deadline = time.monotonic() + seconds
    while not ready():
        if time.monotonic() > deadline:
            raise AssertionError(f"timed out waiting for {what()}")
        time.sleep(0.05)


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


def test_a_forged_approval_file_does_not_build(tmp_path: Path) -> None:
    """A process rewrites the storyboard and approval.json to match.

    The log's human approve still names the old hash, so the build is refused."""
    import json

    service = approved(make(tmp_path, "ok"))
    sb_path = tmp_path / P / "storyboard.json"
    sb = json.loads(sb_path.read_text("utf8"))
    sb["scenes"][0]["say"] = "A line nobody approved."
    sb_path.write_text(json.dumps(sb), "utf8")
    approval = tmp_path / P / "approval.json"
    forged = json.loads(approval.read_text("utf8"))
    forged["hash"] = storyboard_hash(load(Storyboard, sb_path))
    approval.write_text(json.dumps(forged), "utf8")
    with pytest.raises(StudioError) as exc:
        service.start_build(P, "k1", "agent", "mcp")
    assert exc.value.code == "NOT_APPROVED"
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


def test_two_writes_of_one_file_do_not_share_a_temp_file(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Two writers of one file at once (two threads, or two processes) each use their own temp file (#51)."""
    target = tmp_path / "run.json"
    real_replace = os.replace
    interleaved = False

    def replace(src: str | os.PathLike[str], dst: str | os.PathLike[str]) -> None:
        nonlocal interleaved
        if not interleaved:  # the other writer writes and renames between this write and its rename
            interleaved = True
            write_text(target, "second\n")
        real_replace(src, dst)

    monkeypatch.setattr(os, "replace", replace)
    write_text(target, "first\n")
    assert target.read_text("utf8") == "first\n"  # whole, not mixed; the last rename wins
    assert [p.name for p in tmp_path.iterdir()] == ["run.json"]  # no temp file left behind


def test_a_cancel_from_another_process_is_not_written_over(tmp_path: Path) -> None:
    """The process running the build keeps reporting stages and its exit after another one cancelled it."""
    first = approved(make(tmp_path, "waits"))
    run_id = first.start_build(P, "k1", "agent", "mcp").run_id
    run_file = tmp_path / P / "runs" / f"{run_id}.json"
    wait_for(
        lambda: bool(load(BuildRun, run_file).stages),
        lambda: f"a first stage; run: {run_file.read_text('utf8')}",
    )
    Service(tmp_path).cancel_build(P, run_id, "agent", "mcp")  # a second service: no process record
    (tmp_path / "go").touch()  # the worker prints another stage and exits 0
    wait_for(
        lambda: not any("_watch" in t.name for t in threading.enumerate()),
        lambda: f"the build's watcher to end; run: {run_file.read_text('utf8')}",
    )
    run = load(BuildRun, run_file)
    assert (run.state, run.error) == ("cancelled", "CANCELLED")  # not "running" again, not "succeeded"
    assert first.store.state(P) == "failed"


def test_a_build_that_ends_after_a_logged_cancel_is_recorded_as_cancelled(tmp_path: Path) -> None:
    """Another process logged cancel_build, and the worker finished before it wrote the run file."""
    first = approved(make(tmp_path, "waits"))
    run_id = first.start_build(P, "k1", "agent", "mcp").run_id
    run_file = tmp_path / P / "runs" / f"{run_id}.json"
    wait_for(
        lambda: bool(load(BuildRun, run_file).stages),
        lambda: f"a first stage; run: {run_file.read_text('utf8')}",
    )
    first.store.apply(P, "cancel_build", "agent", "mcp", {"run_id": run_id})  # logged; its file write not yet
    (tmp_path / "go").touch()
    wait_for(
        lambda: not any("_watch" in t.name for t in threading.enumerate()),
        lambda: f"the build's watcher to end; run: {run_file.read_text('utf8')}",
    )
    run = load(BuildRun, run_file)
    assert (run.state, run.error, run.exit_code) == ("cancelled", "CANCELLED", 0)  # what the log says
