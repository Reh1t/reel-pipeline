"""The audit log for a build started from the terminal (`node scripts/studio.mjs build <slug>`).

    python -m studio_api.cli_build check <slug>                 # refuses (exit 3) what may not be built
    python -m studio_api.cli_build begin <slug>                 # prints the run id, or refuses (exit 3)
    python -m studio_api.cli_build end <slug> <run_id> <exit_code>

A CLI build passes the same checks as an API build (Service.check_buildable: the approval in the log, a
person's or a delegated agent's, names this storyboard) and leaves the same start_build / finish_build or
fail_build events, so the project's state follows it. Builds started by the API set STUDIO_BUILD_RUN and are
logged by studio_api.jobs instead. The actor is self-declared: STUDIO_ACTOR=agent (AGENTS.md) logs an agent,
otherwise a person.
"""

from __future__ import annotations

import os
import sys
import uuid

from pydantic import JsonValue

from studio_api.models import ProjectState
from studio_api.service import Service, StudioError, projects_dir
from studio_api.store import Actor, IllegalTransition


def begin(service: Service, slug: str) -> str:
    service._sync(slug)
    if service.store.state(slug) == ProjectState.BUILDING:
        # The caller holds the build lock (scripts/studio/buildlock.mjs), so that run's process is gone (a
        # closed terminal, a kill, a reboot): end it, or the project would refuse every later build.
        # shortcut: an API build between start_build and its worker locking looks the same; fine for one user.
        stale = _last_run(service, slug)
        service.store.apply(
            slug, "fail_build", "system", "worker", {"run_id": stale, "exit_code": -1, "error": "WORKER_EXIT"}
        )
    run_id = uuid.uuid4().hex[:12]
    payload: dict[str, JsonValue] = {"run_id": run_id, "key": f"cli-{run_id}"}
    # A coding agent sets STUDIO_ACTOR=agent (AGENTS.md), so the log tells a person's build from an agent's.
    actor: Actor = "agent" if os.environ.get("STUDIO_ACTOR") == "agent" else "human"
    service.store.apply(
        slug, "start_build", actor, "cli", payload, effect=lambda: service.check_buildable(slug, payload)
    )
    return run_id


def _last_run(service: Service, slug: str) -> JsonValue:
    starts = [e for e in service.store.events(slug) if e.accepted and e.command == "start_build"]
    return starts[-1].payload.get("run_id") if starts else None


def end(service: Service, slug: str, run_id: str, code: int) -> None:
    payload: dict[str, JsonValue] = {
        "run_id": run_id,
        "exit_code": code,
        "error": None if code == 0 else "WORKER_EXIT",
    }
    service.store.apply(slug, "finish_build" if code == 0 else "fail_build", "system", "worker", payload)


def main(argv: list[str]) -> int:
    service = Service(projects_dir())
    try:
        if argv[:1] == ["check"] and len(argv) == 2:
            service.check_buildable(argv[1], {})
            return 0
        if argv[:1] == ["begin"] and len(argv) == 2:
            print(begin(service, argv[1]))
            return 0
        if argv[:1] == ["end"] and len(argv) == 4 and argv[3].lstrip("-").isdigit():
            end(service, argv[1], argv[2], int(argv[3]))
            return 0
    except (StudioError, IllegalTransition) as exc:
        print(f"Build refused: {exc}", file=sys.stderr)
        return 3
    print(__doc__, file=sys.stderr)
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
