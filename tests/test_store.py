import contextlib
import json
import multiprocessing
import threading
from collections.abc import Callable
from pathlib import Path

import pytest
from pydantic import JsonValue

from studio_api.models import ProjectState as S
from studio_api.store import COMMANDS, AuditEvent, ChainBroken, IllegalTransition, Refused, Store, _hash

P = "demo"
# How to reach each state with legal commands (the walk itself is checked by every test that uses it).
PATH: dict[S, list[tuple[str, str]]] = {
    S.DRAFTING: [],
    S.IN_REVIEW: [("submit_for_review", "agent")],
    S.APPROVED: [("submit_for_review", "agent"), ("approve", "human")],
    S.BUILDING: [("submit_for_review", "agent"), ("approve", "human"), ("start_build", "agent")],
    S.BUILT: [
        ("submit_for_review", "agent"),
        ("approve", "human"),
        ("start_build", "agent"),
        ("finish_build", "system"),
    ],
    S.FAILED: [
        ("submit_for_review", "agent"),
        ("approve", "human"),
        ("start_build", "agent"),
        ("fail_build", "system"),
    ],
}
# The spec, written out by hand so the test does not just restate COMMANDS: (from, command) -> to.
LEGAL = {
    (S.DRAFTING, "submit_for_review"): S.IN_REVIEW,
    (S.DRAFTING, "edit_draft"): S.DRAFTING,
    (S.IN_REVIEW, "edit_storyboard"): S.IN_REVIEW,
    (S.APPROVED, "edit_storyboard"): S.IN_REVIEW,
    (S.BUILT, "edit_storyboard"): S.IN_REVIEW,  # the next version starts with an edit
    (S.FAILED, "edit_storyboard"): S.IN_REVIEW,
    (S.IN_REVIEW, "request_changes"): S.DRAFTING,
    (S.IN_REVIEW, "approve"): S.APPROVED,
    (S.IN_REVIEW, "approve_delegated"): S.APPROVED,  # the store allows it; the service checks the grant
    (S.APPROVED, "start_build"): S.BUILDING,
    (S.BUILT, "start_build"): S.BUILDING,
    (S.FAILED, "start_build"): S.BUILDING,
    (S.BUILDING, "finish_build"): S.BUILT,
    (S.BUILDING, "fail_build"): S.FAILED,
    (S.BUILDING, "cancel_build"): S.FAILED,
}
HUMAN_ONLY = {"approve", "request_changes"}
BUILD = {"start_build", "finish_build", "fail_build", "cancel_build"}  # these name their run


def payload(command: str, run: str = "r1") -> dict[str, JsonValue] | None:
    return {"run_id": run} if command in BUILD else None


SYSTEM_ONLY = {"finish_build", "fail_build"}


def at(tmp_path: Path, state: S) -> Store:
    store = Store(tmp_path)
    for command, actor in PATH[state]:
        store.apply(P, command, actor, "cli", payload(command))  # type: ignore[arg-type]
    assert store.state(P) == state
    return store


@pytest.mark.parametrize("state", list(S))
@pytest.mark.parametrize("command", sorted(COMMANDS))
def test_every_transition(tmp_path: Path, state: S, command: str) -> None:
    actor = "human" if command in HUMAN_ONLY else "system" if command in SYSTEM_ONLY else "agent"
    store = at(tmp_path, state)
    if (state, command) in LEGAL:
        event = store.apply(P, command, actor, "cli", payload(command))  # type: ignore[arg-type]
        assert event.accepted and store.state(P) == LEGAL[(state, command)]
    else:
        with pytest.raises(IllegalTransition):
            store.apply(P, command, actor, "cli", payload(command))  # type: ignore[arg-type]
        assert store.state(P) == state
        assert not store.events(P)[-1].accepted  # refused, and on the record


@pytest.mark.parametrize("state", list(S))
@pytest.mark.parametrize("actor", ["agent", "system"])
def test_only_a_human_can_approve(tmp_path: Path, state: S, actor: str) -> None:
    store = at(tmp_path, state)
    with pytest.raises(IllegalTransition, match=f"{actor} may not approve"):
        store.apply(P, "approve", actor, "mcp")  # type: ignore[arg-type]
    assert store.state(P) == state


def test_editing_after_approval_voids_it(tmp_path: Path) -> None:
    store = at(tmp_path, S.APPROVED)
    store.apply(P, "edit_storyboard", "agent", "mcp", {"scene": 3})
    assert store.state(P) == S.IN_REVIEW
    with pytest.raises(IllegalTransition):
        store.apply(P, "start_build", "agent", "mcp")


def test_chain_verifies_and_replay_equals_state(tmp_path: Path) -> None:
    store = at(tmp_path, S.BUILT)
    with pytest.raises(IllegalTransition):
        store.apply(P, "approve", "agent", "mcp")
    store.verify_chain(P)
    assert store.replay(P) == store.state(P) == S.BUILT


@pytest.mark.parametrize(
    "tamper",
    [
        lambda lines: [lines[0].replace('"agent"', '"human"'), *lines[1:]],  # rewrite who did it
        lambda lines: [lines[0], *lines[2:]],  # drop an event
        lambda lines: [lines[1], lines[0], *lines[2:]],  # reorder
    ],
)
def test_tampering_breaks_the_chain(tmp_path: Path, tamper: object) -> None:
    store = at(tmp_path, S.BUILDING)
    path = store.events_path(P)
    lines = path.read_text("utf8").splitlines()
    new = tamper(lines)  # type: ignore[operator]
    path.write_text("\n".join(new) + "\n", "utf8")
    with pytest.raises(ChainBroken):
        store.verify_chain(P)


def rehash(store: Store, change: Callable[[AuditEvent], dict[str, object]]) -> None:
    """Rewrite every event after the first with `change`, recomputing every hash so the chain still holds."""
    events = store.events(P)
    prev, forged = events[0].event_hash, [events[0]]
    for e in events[1:]:
        e = e.model_copy(update={**change(e), "prev_event_hash": prev, "event_hash": ""})
        e = e.model_copy(update={"event_hash": _hash(e)})
        forged.append(e)
        prev = e.event_hash
    store.events_path(P).write_text("".join(e.model_dump_json() + "\n" for e in forged), "utf8")


def test_build_events_name_the_current_run(tmp_path: Path) -> None:
    store = at(tmp_path, S.APPROVED)
    with pytest.raises(IllegalTransition, match="run_id"):
        store.apply(P, "start_build", "agent", "mcp")
    store.apply(P, "start_build", "agent", "mcp", {"run_id": "r1"})
    store.apply(P, "cancel_build", "agent", "mcp", {"run_id": "r1"})
    store.apply(P, "start_build", "agent", "mcp", {"run_id": "r2"})
    for stale in ({"run_id": "r1"}, None):  # run r1's worker reports late, or a report names no run
        with pytest.raises(IllegalTransition, match="not the current build"):
            store.apply(P, "finish_build", "system", "worker", stale)
    assert store.state(P) == S.BUILDING
    store.apply(P, "finish_build", "system", "worker", {"run_id": "r2"})
    assert store.replay(P) == store.state(P) == S.BUILT


def test_replay_rejects_a_rehashed_report_from_another_run(tmp_path: Path) -> None:
    store = at(tmp_path, S.BUILT)
    rehash(store, lambda e: {"payload": {"run_id": "r0"}} if e.command == "finish_build" else {})
    store.verify_chain(P)
    with pytest.raises(ChainBroken, match="transition rules"):
        store.replay(P)


def test_replay_rejects_a_forged_but_rehashed_approval(tmp_path: Path) -> None:
    # Someone rewrites the actor AND recomputes every hash: the chain holds, but replay re-runs the rules.
    store = at(tmp_path, S.APPROVED)
    rehash(store, lambda e: {"actor": "agent"})
    store.verify_chain(P)
    with pytest.raises(ChainBroken, match="transition rules"):
        store.replay(P)


def test_bad_slugs_are_refused(tmp_path: Path) -> None:
    for slug in ["", "../x", "a/b", "a\\b", ".hidden"]:
        with pytest.raises(ValueError):
            Store(tmp_path).apply(slug, "submit_for_review", "agent", "cli")


def _writer(root: str, n: int) -> None:
    store = Store(Path(root))
    for _ in range(n):
        with contextlib.suppress(IllegalTransition):
            store.apply(P, "approve", "agent", "mcp")  # always refused, always logged


def test_two_processes_never_interleave_or_lose_events(tmp_path: Path) -> None:
    n = 25
    procs = [multiprocessing.Process(target=_writer, args=(str(tmp_path), n)) for _ in range(2)]
    for p in procs:
        p.start()
    for p in procs:
        p.join(60)
        assert p.exitcode == 0
    store = Store(tmp_path)
    lines = store.events_path(P).read_text("utf8").splitlines()
    assert len(lines) == 2 * n and all(json.loads(line) for line in lines)
    store.verify_chain(P)
    assert [e.seq for e in store.events(P)] == list(range(1, 2 * n + 1))


def test_readers_wait_for_a_write_in_progress(tmp_path: Path) -> None:
    store = at(tmp_path, S.IN_REVIEW)
    path = store.events_path(P)
    done = path.read_text("utf8")
    result: list[int] = []
    reader = threading.Thread(target=lambda: result.append(len(store.events(P))))
    with store.lock(P):
        path.write_text(done + '{"seq": 2, "half', "utf8")  # a writer is halfway through a line
        reader.start()
        reader.join(0.5)
        assert reader.is_alive()  # the reader waits instead of reading half an event
        path.write_text(done, "utf8")
    reader.join(10)
    assert result == [1]


def test_a_drive_qualified_slug_is_refused(tmp_path: Path) -> None:
    # On Windows, Path("C:/out") / "D:demo" escapes the projects folder.
    for slug in ["D:demo", "c:x", "a b", "x\x00"]:
        with pytest.raises(ValueError):
            Store(tmp_path).apply(slug, "submit_for_review", "agent", "cli")


def test_a_write_cut_off_by_a_crash_is_set_aside_not_lost(tmp_path: Path) -> None:
    store = at(tmp_path, S.IN_REVIEW)
    path = store.events_path(P)
    with path.open("ab") as f:
        f.write(b'{"seq": 2, "half')  # the process died here: no newline, the caller never got an answer
    assert store.state(P) == S.IN_REVIEW  # reads still work
    store.apply(P, "approve", "human", "http")
    assert store.state(P) == S.APPROVED
    store.verify_chain(P)
    kept = list(tmp_path.joinpath(P).glob("events.partial-*.jsonl"))
    assert len(kept) == 1 and kept[0].read_bytes() == b'{"seq": 2, "half'


@pytest.mark.parametrize("char", ["\u2028", "\u2029", "\x85"])
def test_a_unicode_line_break_in_a_note_does_not_split_its_event(tmp_path: Path, char: str) -> None:
    store = at(tmp_path, S.IN_REVIEW)
    note = f"Looks good.{char}Ship it."  # pasted text can carry these; JSON leaves them as they are
    store.apply(P, "approve", "human", "http", {"notes": note})
    assert store.state(P) == S.APPROVED
    assert store.events(P)[-1].payload["notes"] == note
    store.verify_chain(P)
    assert store.apply(P, "start_build", "agent", "cli", payload("start_build")).accepted


def test_a_check_can_refuse_a_legal_command_and_the_refusal_is_logged(tmp_path: Path) -> None:
    store = at(tmp_path, S.IN_REVIEW)

    def unsourced() -> None:
        raise Refused("scene 1 says 73, the research doesn't")

    with pytest.raises(Refused):
        store.apply(P, "edit_storyboard", "agent", "mcp", {"scene": 1}, effect=unsourced)
    last = store.events(P)[-1]
    assert not last.accepted and "73" in last.reason and store.state(P) == S.IN_REVIEW
    assert store.replay(P) == S.IN_REVIEW  # a refused legal command is valid history


def test_the_effect_runs_only_after_the_rules_allow_the_command(tmp_path: Path) -> None:
    store, ran = at(tmp_path, S.IN_REVIEW), []
    with pytest.raises(IllegalTransition):
        store.apply(P, "approve", "agent", "mcp", effect=lambda: ran.append(1))
    assert ran == []  # an agent's approve never reaches the code that writes approval.json
    store.apply(P, "approve", "human", "http", effect=lambda: ran.append(1))
    assert ran == [1]


def test_a_refusal_without_a_message_is_still_a_refusal(tmp_path: Path) -> None:
    store = at(tmp_path, S.IN_REVIEW)

    def silent() -> None:
        raise Refused()

    with pytest.raises(Refused):
        store.apply(P, "approve", "human", "http", effect=silent)
    assert not store.events(P)[-1].accepted and store.state(P) == S.IN_REVIEW


def test_the_write_happens_only_after_its_event_is_on_disk(tmp_path: Path) -> None:
    store, seen = at(tmp_path, S.IN_REVIEW), []

    def check() -> object:
        return lambda: seen.append(store.events_path(P).read_text("utf8").count("\n"))  # the commit step

    store.apply(P, "approve", "human", "http", effect=check)
    assert seen == [2]  # submit and approve are on disk before the file write runs
