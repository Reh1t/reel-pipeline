import json
import shutil
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from studio_api.delegation import GRANT, active_grant, grant, revoke
from studio_api.models import ProjectState, Storyboard, load, storyboard_hash
from studio_api.service import Service, StudioError
from studio_api.store import IllegalTransition

FIXTURE = Path(__file__).parent / "fixtures" / "tally-demo"
P = "tally-demo"

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="the storyboard checks run in node")


def in_review(tmp_path: Path) -> tuple[Service, str]:
    shutil.copytree(FIXTURE, tmp_path / P)
    s = Service(tmp_path)
    s.request_approval(P, "agent", "mcp")
    return s, storyboard_hash(load(Storyboard, tmp_path / P / "storyboard.json"))


def test_without_a_grant_an_agent_still_cannot_approve(tmp_path: Path) -> None:
    s, h = in_review(tmp_path)
    with pytest.raises(StudioError) as exc:
        s.approve(P, h, "", "agent", "mcp", "approve_delegated")
    assert exc.value.code == "FORBIDDEN"
    with pytest.raises(IllegalTransition):  # and the plain approve stays a person's
        s.approve(P, h, "", "agent", "mcp")
    assert s.store.state(P) == ProjectState.IN_REVIEW


def test_under_a_grant_the_agent_approves_and_the_log_says_so(tmp_path: Path) -> None:
    s, h = in_review(tmp_path)
    grant(tmp_path, 2, "away")
    approval = s.approve(P, h, "", "agent", "cli", "approve_delegated")
    assert approval.approved_by == "agent"
    last = s.store.events(P)[-1]
    assert (last.command, last.actor, last.accepted) == ("approve_delegated", "agent", True)
    assert last.payload["delegation"]["note"] == "away"  # type: ignore[index]
    s.check_buildable(P, {})  # a delegated approval of this storyboard may build


def test_a_grant_expires_and_can_be_revoked(tmp_path: Path) -> None:
    grant(tmp_path, 1)
    assert active_grant(tmp_path) is not None
    data = json.loads((tmp_path / GRANT).read_text("utf8"))
    data["expires_at"] = (datetime.now(UTC) - timedelta(minutes=1)).isoformat()
    (tmp_path / GRANT).write_text(json.dumps(data), "utf8")
    assert active_grant(tmp_path) is None
    grant(tmp_path, 1)
    revoke(tmp_path)
    assert active_grant(tmp_path) is None
    with pytest.raises(ValueError):
        grant(tmp_path, 48)


def test_the_cli_approves_a_project_already_in_review_and_refuses_without_a_grant(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from studio_api import delegation

    s, _ = in_review(tmp_path)
    monkeypatch.setattr("studio_api.service.projects_dir", lambda: tmp_path)
    assert delegation.main(["approve", P]) == 3  # no grant: refused, still in review
    assert s.store.state(P) == ProjectState.IN_REVIEW
    grant(tmp_path, 1)
    assert delegation.main(["approve", P]) == 0
    assert Service(tmp_path).store.state(P) == ProjectState.APPROVED
    assert delegation.main(["grant", "--hours", "48"]) == 2


def test_a_hand_edited_grant_past_the_cap_is_not_a_grant(tmp_path: Path) -> None:
    grant(tmp_path, 1)
    data = json.loads((tmp_path / GRANT).read_text("utf8"))
    data["expires_at"] = "2099-01-01T00:00:00+00:00"
    (tmp_path / GRANT).write_text(json.dumps(data), "utf8")
    assert active_grant(tmp_path) is None


def test_grant_from_a_shell_without_a_terminal_is_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    from studio_api import delegation

    monkeypatch.setattr("studio_api.service.projects_dir", lambda: tmp_path)
    monkeypatch.setattr("sys.stdin.isatty", lambda: False)  # an agent's shell, even under pytest -s
    assert (
        delegation.main(["grant", "--hours", "2"]) == 3
    )  # pytest's stdin is not a terminal, as an agent's isn't
    assert active_grant(tmp_path) is None
