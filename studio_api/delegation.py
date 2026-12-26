"""Delegated approval: a person lets an agent approve for a limited time (say, while they are away).

    python -m studio_api.delegation grant --hours 8 [--note "away until 6pm"]   # a person runs this
    python -m studio_api.delegation revoke
    python -m studio_api.delegation status
    python -m studio_api.delegation approve <slug>                              # an agent, only under a grant

Human first: without a grant the agent's approve is refused, exactly as before. Under a grant the approval
runs every check a person's does (current storyboard, no failing checks) and is logged as `approve_delegated`
by the agent, with the grant in the event, so the log always shows who approved. A grant expires on its own.
`revoke` stops new approvals; one already given stays (as a person's would), until the storyboard changes.
Threat model (as in app.py): a process with shell access can also write this file; the grant makes delegation
explicit, time-limited and audited, it is not a sandbox.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path

from pydantic import JsonValue

GRANT = "delegation.json"  # in the projects folder (out/projects/), never published
MAX_HOURS = 24


def _now() -> datetime:
    return datetime.now(UTC)


def grant(root: Path, hours: float, note: str = "") -> dict[str, JsonValue]:
    if not 0 < hours <= MAX_HOURS:
        raise ValueError(f"--hours must be more than 0 and at most {MAX_HOURS}")
    data: dict[str, JsonValue] = {
        "granted_at": _now().isoformat(timespec="seconds"),
        "expires_at": (_now() + timedelta(hours=hours)).isoformat(timespec="seconds"),
        "note": note,
    }
    root.mkdir(parents=True, exist_ok=True)
    (root / GRANT).write_text(json.dumps(data, indent=2) + "\n", "utf8")
    return data


def revoke(root: Path) -> None:
    (root / GRANT).unlink(missing_ok=True)


def active_grant(root: Path) -> dict[str, JsonValue] | None:
    """The grant, while it lasts; None if there is none, it expired, or the file is unreadable."""
    try:
        data = json.loads((root / GRANT).read_text("utf8"))
        expires = datetime.fromisoformat(str(data["expires_at"]))
        # the 24-hour cap holds for a hand-edited file too
        return (
            data
            if isinstance(data, dict) and _now() < expires <= _now() + timedelta(hours=MAX_HOURS)
            else None
        )
    except (OSError, ValueError, KeyError, TypeError):  # TypeError: a time without a zone (hand-written)
        return None


def main(argv: list[str]) -> int:
    from studio_api.models import ProjectState, Storyboard, load, storyboard_hash
    from studio_api.service import Service, StudioError, projects_dir
    from studio_api.store import IllegalTransition

    ap = argparse.ArgumentParser(prog="python -m studio_api.delegation")
    sub = ap.add_subparsers(dest="cmd", required=True)
    g = sub.add_parser("grant")
    g.add_argument("--hours", type=float, required=True)
    g.add_argument("--note", default="")
    sub.add_parser("revoke")
    sub.add_parser("status")
    a = sub.add_parser("approve")
    a.add_argument("slug")
    args = ap.parse_args(argv)
    root = projects_dir()
    if args.cmd == "grant":
        if not 0 < args.hours <= MAX_HOURS:
            print(f"--hours must be more than 0 and at most {MAX_HOURS}", file=sys.stderr)
            return 2
        # A person grants it, typing in their own terminal: an agent's shell has no terminal to type in.
        try:
            typed = input(f"Let agents approve for {args.hours} h? Type yes: ") if sys.stdin.isatty() else ""
        except (EOFError, KeyboardInterrupt):
            typed = ""
        if typed.strip().lower() not in ("y", "yes"):
            print("Not granted: a person runs this in their own terminal and types yes.", file=sys.stderr)
            return 3
        print(f"Agents may approve until {grant(root, args.hours, args.note)['expires_at']}.")
    elif args.cmd == "revoke":
        revoke(root)
        print("Delegation revoked: only a person approves.")
    elif args.cmd == "status":
        g_ = active_grant(root)
        print(f"Delegated until {g_['expires_at']}." if g_ else "No delegation: only a person approves.")
    else:
        if active_grant(root) is None:  # checked before any state change
            print(
                "Not approved: no active delegation; a person approves on the approve page.", file=sys.stderr
            )
            return 3
        service = Service(root)
        try:
            if service.store.state(args.slug) == ProjectState.DRAFTING:
                service.request_approval(args.slug, "agent", "cli")
            sb = load(Storyboard, service._storyboard_path(args.slug))
            service.approve(args.slug, storyboard_hash(sb), "delegated", "agent", "cli", "approve_delegated")
        except (StudioError, IllegalTransition, ValueError) as exc:  # ValueError: a bad slug
            print(f"Not approved: {exc}", file=sys.stderr)
            return 3
        print(f"Approved {args.slug} under the delegation (logged as approve_delegated).")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
