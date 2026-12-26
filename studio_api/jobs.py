"""Build jobs: an approved storyboard becomes one run of the Node build, watched from a thread.

Each run is a file (runs/<run_id>.json; step timings in runs/<run_id>.trace.jsonl) and a pair of events:
start_build, then finish_build or fail_build
from the worker, or cancel_build. Every event names its run, so a late report from an old run can't end a
new one.
shortcut: runs live in the serving process; if it dies mid-build the project stays "building" until someone
cancels the run (that works without the process). Move to a worker process with a queue if several API
processes ever serve the same projects.
"""

from __future__ import annotations

import contextlib
import os
import signal
import subprocess
import sys
import threading
import uuid
from collections import deque
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path

from pydantic import JsonValue

from studio_api.models import BuildRun, load, write_text
from studio_api.store import Actor, IllegalTransition, Store, Surface

ROOT = Path(__file__).resolve().parent.parent
Command = Callable[[str], list[str]]


def _now() -> str:
    return datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _kill_tree(proc: subprocess.Popen[str]) -> None:
    """Kill the build and its children (node, python, ffmpeg)."""
    if sys.platform == "win32":
        # shortcut: taskkill /T finds children through the parent, so children of an exited parent survive.
        # The Node build waits for its children, so its exit means theirs; use a Job object if that changes.
        if proc.poll() is None:
            subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], capture_output=True, check=False)
    else:
        with contextlib.suppress(ProcessLookupError):  # the group outlives its leader; kill it either way
            os.killpg(proc.pid, signal.SIGKILL)


class Jobs:
    def __init__(self, store: Store, command: Command, timeout: float) -> None:
        self.store, self.command, self.timeout = store, command, timeout
        self._procs: dict[str, subprocess.Popen[str]] = {}
        self._cancelled: set[str] = set()
        # One start at a time (a repeated key can't start two runs), and run files are read and replaced
        # under it: Windows refuses to replace a file another thread has open.
        self._lock = threading.RLock()

    def _dir(self, slug: str) -> Path:
        return self.store.events_path(slug).parent / "runs"

    def _save(self, slug: str, run: BuildRun) -> None:
        """Write the run, unless it has already ended: a cancel from any process, or a result, is final."""
        path = self._dir(slug) / f"{run.run_id}.json"
        path.parent.mkdir(exist_ok=True)
        with self.store.lock(slug):  # across processes: another service may cancel this run at any moment
            if path.exists() and load(BuildRun, path).state != "running":
                return
            write_text(path, run.model_dump_json(by_alias=True, indent=2) + "\n")

    def trace_path(self, slug: str, run_id: str) -> Path:
        return self._dir(slug) / f"{run_id}.trace.jsonl"

    def runs(self, slug: str) -> list[BuildRun]:
        folder = self._dir(slug)
        with self._lock:
            files = sorted(folder.glob("*.json"), key=lambda f: f.stat().st_mtime) if folder.exists() else []
            return [load(BuildRun, f) for f in files]

    def get(self, slug: str, run_id: str) -> BuildRun | None:
        return next((r for r in self.runs(slug) if r.run_id == run_id), None)

    def alive(self) -> list[str]:
        with self._lock:
            return [run_id for run_id, p in self._procs.items() if p.poll() is None]

    def start(
        self,
        slug: str,
        key: str,
        actor: Actor,
        surface: Surface,
        check: Callable[[dict[str, JsonValue]], None],
    ) -> BuildRun:
        """Start a build, or return the run this key already started. `check` refuses unapproved work and
        may add to the start_build event's payload."""
        with self._lock:
            done = next((r for r in self.runs(slug) if r.idempotency_key == key), None)
            if done is not None:
                return done
            run = BuildRun(
                run_id=uuid.uuid4().hex[:12], idempotency_key=key, state="running", stages=[],
                started_at=_now(), finished_at=None, exit_code=None, error=None, output_tail=[],
            )  # fmt: skip

            payload: dict[str, JsonValue] = {"run_id": run.run_id, "key": key}
            self.store.apply(slug, "start_build", actor, surface, payload, effect=lambda: check(payload))
            self._spawn(slug, run)  # after the event, outside the store lock: a failed launch is logged too
            return run

    def _spawn(self, slug: str, run: BuildRun) -> None:
        self._save(slug, run)
        env = {  # build this service's projects; each step appends its timing to this run's trace
            **os.environ,
            "STUDIO_PROJECTS_DIR": str(self.store.root),
            "STUDIO_TRACE": str(self.trace_path(slug, run.run_id)),
            "STUDIO_BUILD_RUN": run.run_id,  # this run is logged here; the CLI build doesn't log it again
        }
        try:
            proc = subprocess.Popen(
                self.command(slug), cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                text=True, encoding="utf8", errors="replace", start_new_session=sys.platform != "win32",
            )  # fmt: skip
        except OSError as exc:
            self._finish(slug, run, None, "WORKER_EXIT", [f"could not start the build: {exc}"])
            return
        self._procs[run.run_id] = proc
        threading.Thread(target=self._watch, args=(slug, run, proc), daemon=True).start()

    def _watch(self, slug: str, run: BuildRun, proc: subprocess.Popen[str]) -> None:
        timed_out = threading.Event()

        def stop() -> None:
            timed_out.set()
            _kill_tree(proc)

        timer = threading.Timer(self.timeout, stop)
        timer.start()
        tail: deque[str] = deque(maxlen=40)
        assert proc.stdout is not None
        for line in proc.stdout:
            tail.append(line.rstrip())
            if line.startswith("==> "):
                run = run.model_copy(update={"stages": [*run.stages, line[4:].strip()]})
                with self._lock:
                    self._save(slug, run)
        code = proc.wait()
        timer.cancel()
        with self._lock:
            self._procs.pop(run.run_id, None)
            if run.run_id in self._cancelled:
                return  # cancel_build is already on the record
            error = None if code == 0 else "TIMEOUT" if timed_out.is_set() else "WORKER_EXIT"
            self._finish(slug, run, code, error, list(tail))

    def _finish(self, slug: str, run: BuildRun, code: int | None, error: str | None, tail: list[str]) -> None:
        """Log the result, then write it to the run file, so the file never shows a result the log lacks."""
        payload: dict[str, JsonValue] = {"run_id": run.run_id, "exit_code": code, "error": error}
        state = "succeeded" if code == 0 else "failed"
        try:
            self.store.apply(slug, "finish_build" if code == 0 else "fail_build", "system", "worker", payload)
        except IllegalTransition:  # logged as refused: only a cancel (from any process) ends a run but this
            state, error = "cancelled", "CANCELLED"
        with self._lock:
            final = run.model_copy(
                update={"state": state, "finished_at": _now(), "exit_code": code, "error": error,
                        "output_tail": tail}
            )  # fmt: skip
            self._save(slug, final)

    def cancel(self, slug: str, run_id: str, actor: Actor, surface: Surface) -> BuildRun | None:
        """Stop a running build: logged first (refused unless it is the current one), then its processes."""
        self.store.apply(slug, "cancel_build", actor, surface, {"run_id": run_id})
        with self._lock:
            self._cancelled.add(run_id)
            run = self.get(slug, run_id)
            if run is not None:
                run = run.model_copy(
                    update={"state": "cancelled", "finished_at": _now(), "error": "CANCELLED"}
                )
                self._save(slug, run)
            proc = self._procs.get(run_id)
        if proc is not None:
            _kill_tree(proc)
            proc.wait()
        return run
