import json
import shutil
from pathlib import Path

import pytest

from studio_api.models import ProjectState, Storyboard, load, storyboard_hash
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
    assert sb.scenes[0].say == say and r == {"state": "drafting", "hash": storyboard_hash(sb)}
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
    assert approval == written and approval["approvedBy"] == "human"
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
    assert service.get_storyboard(P)["state"] == "in_review"
    last = service.store.events(P)[-1]
    assert (last.command, last.actor) == ("edit_storyboard", "system")


def test_unknown_projects_and_bad_slugs_are_refused(service: Service) -> None:
    with pytest.raises(StudioError) as exc:
        service.get_storyboard("nope")
    assert exc.value.code == "NOT_FOUND"
    with pytest.raises(ValueError):
        service.request_approval("D:demo", "agent", "mcp")
