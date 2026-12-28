"""Project state machine and its audit log.

Every command on a project appends one event to out/projects/<slug>/events.jsonl, accepted or rejected.
Each event carries the hash of the one before it, so editing, deleting or reordering a line breaks the chain
(`verify_chain`), and the current state can be rebuilt from the log alone (`replay`). A per-project file lock
keeps two processes (the HTTP API, an MCP agent, a CLI) from interleaving writes.

Limits, stated plainly: the chain detects an edited, removed or reordered event, but not a cut-off tail,
and not someone with write access who rewrites every hash. `replay` re-runs the
rules, so even a rehashed log cannot show an agent approving except through approve_delegated. It is an
audit trail for a local tool, not a ledger.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal

from filelock import FileLock
from pydantic import BaseModel, ConfigDict, JsonValue

from studio_api.models import ProjectState

S = ProjectState
Actor = Literal["human", "agent", "system"]
Surface = Literal["http", "mcp", "tui", "cli", "worker"]
SLUG = re.compile(r"[A-Za-z0-9][A-Za-z0-9._-]*")
GENESIS = "0" * 64  # prev_event_hash of the first event


@dataclass(frozen=True)
class Rule:
    sources: frozenset[ProjectState]
    target: ProjectState
    actors: frozenset[str]


def _rule(sources: set[ProjectState], target: ProjectState, actors: set[str]) -> Rule:
    return Rule(frozenset(sources), target, frozenset(actors))


ANYONE = {"human", "agent", "system"}
REPORTS = {"finish_build", "fail_build", "cancel_build"}  # must name the run started last
COMMANDS: dict[str, Rule] = {
    # The draft is ready for a person to look at.
    "submit_for_review": _rule({S.DRAFTING}, S.IN_REVIEW, ANYONE),
    "edit_draft": _rule({S.DRAFTING}, S.DRAFTING, ANYONE),
    # Any edit voids an approval: the approval is tied to the storyboard's hash. After a build, an edit
    # starts the next version.
    "edit_storyboard": _rule({S.IN_REVIEW, S.APPROVED, S.BUILT, S.FAILED}, S.IN_REVIEW, ANYONE),
    "request_changes": _rule({S.IN_REVIEW}, S.DRAFTING, {"human"}),
    # A person approves; an agent only through approve_delegated below, allowed by the service under a grant.
    "approve": _rule({S.IN_REVIEW}, S.APPROVED, {"human"}),
    # An agent approves only under a person's time-limited delegation; the service checks the grant, and the
    # log names it as delegated, never as a person's approve.
    "approve_delegated": _rule({S.IN_REVIEW}, S.APPROVED, {"agent"}),
    "start_build": _rule({S.APPROVED, S.FAILED, S.BUILT}, S.BUILDING, ANYONE),
    "finish_build": _rule({S.BUILDING}, S.BUILT, {"system"}),
    "fail_build": _rule({S.BUILDING}, S.FAILED, {"system"}),
    "cancel_build": _rule({S.BUILDING}, S.FAILED, ANYONE),
}


class IllegalTransition(Exception):
    def __init__(self, event: AuditEvent) -> None:
        super().__init__(event.reason)
        self.event = event


class ChainBroken(Exception):
    pass


class Refused(Exception):
    """Raised by an effect: the rules allow the command, but a check refuses it (e.g. an unsourced number)."""


class AuditEvent(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    seq: int
    at: str
    project: str
    actor: Actor
    surface: Surface
    command: str
    accepted: bool
    reason: str = ""
    state_before: ProjectState
    state_after: ProjectState
    payload: dict[str, JsonValue]
    prev_event_hash: str
    event_hash: str = ""


def _canonical(data: Any) -> bytes:
    return json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf8")


def _hash(event: AuditEvent) -> str:
    return hashlib.sha256(_canonical(event.model_dump(mode="json", exclude={"event_hash"}))).hexdigest()


class Store:
    def __init__(self, projects_dir: Path) -> None:
        self.root = projects_dir

    def _dir(self, project: str) -> Path:
        if not SLUG.fullmatch(project):  # also refuses "D:x", which escapes the folder on Windows
            raise ValueError(f"not a project slug: {project!r}")
        return self.root / project

    def events_path(self, project: str) -> Path:
        return self._dir(project) / "events.jsonl"

    def lock(self, project: str) -> FileLock:
        """Held by every reader and writer of the project's log, across processes."""
        return FileLock(self._dir(project) / ".events.lock", timeout=30)

    def events(self, project: str) -> list[AuditEvent]:
        if not self.events_path(project).exists():
            return []
        with self.lock(project):
            return self._read(project)

    def _read(self, project: str) -> list[AuditEvent]:
        text = self.events_path(project).read_text("utf8")
        done = text[
            : text.rfind("\n") + 1
        ]  # an unterminated tail is a write that never returned: not an event
        # not splitlines(): it also cuts at U+2028, U+2029 and U+0085, which JSON leaves inside a pasted note
        return [AuditEvent.model_validate_json(line) for line in done.split("\n") if line.strip()]

    def _set_aside_partial(self, project: str) -> None:
        """Move a tail cut off by a crash to events.partial-<time>.jsonl; the next event gets a new line."""
        path = self.events_path(project)
        data = path.read_bytes()
        cut = data.rfind(b"\n") + 1
        if cut == len(data):
            return
        stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ")
        (path.parent / f"events.partial-{stamp}.jsonl").write_bytes(data[cut:])
        with path.open("r+b") as f:
            f.truncate(cut)
            os.fsync(f.fileno())

    def state(self, project: str) -> ProjectState:
        """Current state: the last accepted event's result (a new project starts in DRAFTING)."""
        accepted = [e for e in self.events(project) if e.accepted]
        return accepted[-1].state_after if accepted else S.DRAFTING

    def apply(
        self,
        project: str,
        command: str,
        actor: Actor,
        surface: Surface,
        payload: dict[str, JsonValue] | None = None,
        effect: Callable[[], object] | None = None,
    ) -> AuditEvent:
        """Run one command. A refused command is logged too, then raised.

        `effect` runs under the lock only once the rules allow the command (an agent's approve never reaches
        the code that writes approval.json). It checks and may raise Refused: the refusal is logged and
        re-raised. It may return a commit step (a callable), run after the event is on disk, so a crash leaves
        a logged command whose file wasn't written (the hash checks catch that), never an unlogged change.
        """
        folder = self._dir(project)
        folder.mkdir(parents=True, exist_ok=True)
        with self.lock(project):
            history = []
            if self.events_path(project).exists():
                self._set_aside_partial(project)
                history = self._read(project)
            before = next((e.state_after for e in reversed(history) if e.accepted), S.DRAFTING)
            rule = COMMANDS.get(command)
            reason = ""
            if rule is None:
                reason = f"unknown command {command!r}"
            elif actor not in rule.actors:
                reason = f"{actor} may not {command}"
            elif before not in rule.sources:
                reason = f"cannot {command} from {before.value}"
            else:
                reason = _run_refusal(command, payload or {}, _current_run(history))
            refused: Refused | None = None
            commit: object = None
            if not reason and effect is not None:
                try:
                    commit = effect()
                except Refused as exc:
                    refused, reason = exc, str(exc) or "refused by a check"
            event = AuditEvent(
                seq=len(history) + 1,
                at=datetime.now(UTC).isoformat(timespec="milliseconds"),
                project=project,
                actor=actor,
                surface=surface,
                command=command,
                accepted=not reason,
                reason=reason,
                state_before=before,
                state_after=before if reason or rule is None else rule.target,
                payload=payload or {},
                prev_event_hash=history[-1].event_hash if history else GENESIS,
            )
            event = event.model_copy(update={"event_hash": _hash(event)})
            with self.events_path(project).open("a", encoding="utf8", newline="\n") as f:
                f.write(event.model_dump_json() + "\n")
                f.flush()
                os.fsync(f.fileno())  # the event is on disk before the caller acts on it
            if not reason and callable(commit):
                commit()
        if refused is not None:
            raise refused
        if reason:
            raise IllegalTransition(event)
        return event

    def verify_chain(self, project: str) -> None:
        """Raise ChainBroken at the first event that was edited, removed or reordered."""
        _verify(self.events(project))

    def replay(self, project: str) -> ProjectState:
        """Rebuild the state by re-running each logged command through the rules (ignores state_after)."""
        events = self.events(project)  # one read, so what is replayed is what was verified
        _verify(events)
        state = S.DRAFTING
        for i, event in enumerate(events):
            rule = COMMANDS.get(event.command)
            if not event.accepted:
                continue  # refused by the rules or by a check: the state stays as it was
            legal = rule is not None and event.actor in rule.actors and state in rule.sources
            legal = legal and not _run_refusal(event.command, event.payload, _current_run(events[:i]))
            if rule is None or not legal or event.state_after != rule.target:
                raise ChainBroken(f"event {event.seq}: does not follow the transition rules")
            state = rule.target
        return state


def _current_run(history: list[AuditEvent]) -> JsonValue:
    starts = [e for e in history if e.accepted and e.command == "start_build"]
    return starts[-1].payload.get("run_id") if starts else None


def _run_refusal(command: str, payload: dict[str, JsonValue], current: JsonValue) -> str:
    """A build names its run; only the run started last may report, so a late worker cannot end a new one."""
    if command == "start_build" and not payload.get("run_id"):
        return "start_build needs a run_id"
    if command in REPORTS and payload.get("run_id") != current:
        return f"run {payload.get('run_id')!r} is not the current build ({current!r})"
    return ""


def _verify(events: list[AuditEvent]) -> None:
    prev = GENESIS
    for i, event in enumerate(events, start=1):
        if event.seq != i:
            raise ChainBroken(f"event {i}: seq is {event.seq}")
        if event.prev_event_hash != prev:
            raise ChainBroken(f"event {i}: does not follow event {i - 1}")
        if _hash(event) != event.event_hash:
            raise ChainBroken(f"event {i}: content changed after it was written")
        prev = event.event_hash
