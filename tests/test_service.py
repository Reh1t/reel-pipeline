import json
import shutil
from pathlib import Path
from typing import Any

import pytest
from pydantic import JsonValue

from studio_api.models import ProjectState, Storyboard, load, storyboard_hash, to_json
from studio_api.service import Service, StudioError
from studio_api.store import IllegalTransition

FIXTURE = Path(__file__).parent / "fixtures" / "tally-demo"
P = "tally-demo"
SAY_73 = "Tally saves 73 hours a year."
SHOWS = "A receipt on a desk."

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="the storyboard checks run in node")


@pytest.fixture
def service(tmp_path: Path) -> Service:
    shutil.copytree(FIXTURE, tmp_path / P)
    return Service(tmp_path)


def sb_file(service: Service) -> Path:
    return service.root / P / "storyboard.json"


def current_hash(service: Service) -> str:
    return storyboard_hash(load(Storyboard, sb_file(service)))


def approve_as_human(service: Service) -> dict[str, object]:
    service.request_approval(P, "agent", "mcp")
    return service.approve(P, current_hash(service), "ok", "human", "http")


def test_an_unsourced_number_is_refused_and_logged(service: Service) -> None:
    before = sb_file(service).read_bytes()
    with pytest.raises(StudioError) as exc:
        service.edit_scene(P, 1, {"say": SAY_73}, "agent", "mcp")
    assert (exc.value.code, exc.value.status) == ("UNSOURCED_CLAIM", 422)
    assert sb_file(service).read_bytes() == before  # nothing written
    last = service.store.events(P)[-1]
    assert not last.accepted and last.actor == "agent" and "73" in last.reason


def test_a_sourced_edit_is_saved_and_logs_what_it_replaced(service: Service) -> None:
    old = load(Storyboard, sb_file(service)).scenes[0].say
    say = "Snap a receipt and Tally reads it in about 2 seconds."
    r = service.edit_scene(P, 1, {"say": say}, "agent", "mcp")
    sb = load(Storyboard, sb_file(service))
    assert sb.scenes[0].say == say and (r.state, r.hash) == ("drafting", storyboard_hash(sb))
    last = service.store.events(P)[-1]
    assert last.command == "edit_draft" and last.payload["before"] == {"say": old}


def test_an_agent_cannot_approve_and_the_attempt_is_logged(service: Service) -> None:
    service.request_approval(P, "agent", "mcp")
    with pytest.raises(IllegalTransition):
        service.approve(P, current_hash(service), "", "agent", "http")
    assert not (service.root / P / "approval.json").exists()
    last = service.store.events(P)[-1]
    assert last.command == "approve" and not last.accepted and last.actor == "agent"
    assert service.store.state(P) == ProjectState.IN_REVIEW


def test_a_person_approves_the_storyboard_they_saw(service: Service) -> None:
    written = approve_as_human(service)
    approval = json.loads((service.root / P / "approval.json").read_text("utf8"))
    assert approval == to_json(written) and approval["approvedBy"] == "human"
    assert approval["hash"] == current_hash(service)
    last = service.store.events(P)[-1]
    assert (last.command, last.accepted, last.actor) == ("approve", True, "human")
    assert last.payload["hash"] == approval["hash"]
    service.store.verify_chain(P)


def test_a_storyboard_changed_since_it_was_seen_is_not_approved(service: Service) -> None:
    service.request_approval(P, "agent", "mcp")
    seen = current_hash(service)
    service.edit_scene(P, 1, {"shows": SHOWS}, "agent", "mcp")
    with pytest.raises(StudioError) as exc:
        service.approve(P, seen, "", "human", "http")
    assert exc.value.code == "STALE"
    assert not (service.root / P / "approval.json").exists()


def test_editing_an_approved_storyboard_sends_it_back_to_review(service: Service) -> None:
    approve_as_human(service)
    service.edit_scene(P, 1, {"shows": SHOWS}, "agent", "mcp")
    assert service.store.state(P) == ProjectState.IN_REVIEW


def test_an_edit_made_outside_the_service_voids_the_approval(service: Service) -> None:
    approve_as_human(service)
    data = json.loads(sb_file(service).read_text("utf8"))
    data["scenes"][0]["shows"] = "Changed on the old review page."
    sb_file(service).write_text(json.dumps(data), "utf8")  # what review.mjs's save does
    assert service.get_storyboard(P).state == "in_review"
    last = service.store.events(P)[-1]
    assert (last.command, last.actor) == ("edit_storyboard", "system")


def test_unknown_projects_and_bad_slugs_are_refused(service: Service) -> None:
    with pytest.raises(StudioError) as exc:
        service.get_storyboard("nope")
    assert exc.value.code == "NOT_FOUND"
    with pytest.raises(ValueError):
        service.request_approval("D:demo", "agent", "mcp")


@pytest.mark.parametrize(
    ("scene_id", "changes", "code"),
    [
        (99, {"shows": SHOWS}, "NOT_FOUND"),  # no such scene
        (1, {"id": 2}, "INVALID"),  # ids are fixed
        (1, {"say": 5}, "INVALID"),  # fails the Storyboard model
    ],
)
def test_a_bad_edit_is_refused_logged_and_not_written(
    service: Service, scene_id: int, changes: dict[str, JsonValue], code: str
) -> None:
    before = sb_file(service).read_bytes()
    with pytest.raises(StudioError) as exc:
        service.edit_scene(P, scene_id, changes, "agent", "mcp")
    assert exc.value.code == code and sb_file(service).read_bytes() == before
    assert not service.store.events(P)[-1].accepted


def test_a_storyboard_with_errors_is_not_approved(service: Service) -> None:
    service.edit_scene(P, 1, {"say": ""}, "agent", "mcp")  # a scene with no voice line is an error
    service.request_approval(P, "agent", "mcp")
    with pytest.raises(StudioError) as exc:
        service.approve(P, current_hash(service), "", "human", "http")
    assert exc.value.code == "CHECKS_FAILED"
    assert not (service.root / P / "approval.json").exists()
    assert not service.store.events(P)[-1].accepted and service.store.state(P) == ProjectState.IN_REVIEW


def test_a_save_made_during_the_check_is_not_overwritten(
    service: Service, monkeypatch: pytest.MonkeyPatch
) -> None:
    real = service._run_check

    def check_while_a_person_saves(*args: Any, **kw: Any) -> Any:
        result = real(*args, **kw)
        data = json.loads(sb_file(service).read_text("utf8"))
        data["scenes"][1]["shows"] = "Saved on the review page meanwhile."
        sb_file(service).write_text(json.dumps(data), "utf8")
        return result

    monkeypatch.setattr(service, "_run_check", check_while_a_person_saves)
    with pytest.raises(StudioError) as exc:
        service.edit_scene(P, 1, {"shows": SHOWS}, "agent", "mcp")
    assert exc.value.code == "STALE"
    assert load(Storyboard, sb_file(service)).scenes[1].shows == "Saved on the review page meanwhile."


def test_sync_does_not_void_an_approval_that_became_current(service: Service) -> None:
    approve_as_human(service)
    service.store.apply(P, "edit_storyboard", "agent", "mcp")  # back to review, approval.json unchanged
    service.approve(P, current_hash(service), "", "human", "http")
    n = len(service.store.events(P))
    service.get_storyboard(P)  # approval matches the storyboard: nothing to log
    assert len(service.store.events(P)) == n


def test_a_crashed_storyboard_check_is_reported_not_trusted(
    service: Service, monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setattr("studio_api.service.CHECK", tmp_path / "no-such-check.mjs")
    with pytest.raises(StudioError) as exc:
        service.check(P)
    assert (exc.value.code, exc.value.status) == ("CHECK_CRASHED", 500)


def test_a_storyboard_built_from_a_story_format_can_be_approved(service: Service) -> None:
    # The skeleton tags each scene with its beat, and a split result with its part (call / follow).
    data = json.loads(sb_file(service).read_text("utf8"))
    data["scenes"][0]["beat"] = "stakes"
    data["scenes"][-1]["beat"] = "result"
    data["scenes"][-1]["part"] = "call"
    sb_file(service).write_text(json.dumps(data, indent=2), "utf8")
    approval = approve_as_human(service)
    assert to_json(approval)["hash"] == current_hash(service)
    saved = load(Storyboard, sb_file(service)).scenes[-1]
    assert (saved.beat, saved.part) == ("result", "call")
