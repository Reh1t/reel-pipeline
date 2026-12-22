"""Image storyboards (issue #184): a sheet of rendered frames, approved by a person on the approve page."""

import base64
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from studio_api.app import create_app
from studio_api.models import Approval, ProjectState, load
from studio_api.service import Service, StudioError
from studio_api.store import IllegalTransition
from studio_api.tui import Inbox

P, TOKEN, BASE = "trailer-sheet", "t" * 32, "http://127.0.0.1:4318"
PAGE = {"Origin": BASE, "Content-Type": "application/json", "X-Review-Token": TOKEN}


@pytest.fixture
def service(tmp_path: Path) -> Service:
    d = tmp_path / P
    d.mkdir()
    (d / "sheet.png").write_bytes(b"\x89PNG frames v1")
    sheet = {"version": 1, "project": P, "image": "sheet.png", "notes": "first 10 s"}
    (d / "sheet.json").write_text(json.dumps(sheet), "utf8")
    return Service(tmp_path)


def test_a_sheet_project_is_listed_and_its_hash_covers_the_image(service: Service) -> None:
    assert [(p.slug, p.kind) for p in service.list_projects()] == [(P, "sheet")]
    before = service.get_sheet(P).hash
    (service.root / P / "sheet.png").write_bytes(b"\x89PNG frames v2")
    assert service.get_sheet(P).hash != before


def test_an_agent_requests_approval_but_only_a_person_approves(service: Service) -> None:
    req = service.request_approval(P, "agent", "mcp")
    assert req.state == ProjectState.IN_REVIEW and req.approve_url.endswith(f"/approve/{P}")
    h = service.get_sheet(P).hash
    with pytest.raises(IllegalTransition):
        service.approve(P, h, "", "agent", "mcp")
    approval = service.approve(P, h, "ok", "human", "http")
    assert load(Approval, service.root / P / "approval.json").hash == approval.hash == h
    assert service.store.state(P) == ProjectState.APPROVED


def test_a_stale_hash_is_refused_and_a_changed_image_goes_back_to_review(service: Service) -> None:
    service.request_approval(P, "agent", "mcp")
    with pytest.raises(StudioError) as e:
        service.approve(P, "0" * 16, "", "human", "http")
    assert e.value.code == "STALE"
    service.approve(P, service.get_sheet(P).hash, "", "human", "http")
    (service.root / P / "sheet.png").write_bytes(b"\x89PNG frames v2")
    assert service.get_sheet(P).state == ProjectState.IN_REVIEW


def test_the_image_must_be_inside_the_project_folder(service: Service) -> None:
    (service.root / "outside.png").write_bytes(b"x")
    sheet = {"version": 1, "project": P, "image": "../outside.png", "notes": ""}
    (service.root / P / "sheet.json").write_text(json.dumps(sheet), "utf8")
    with pytest.raises(StudioError) as e:
        service.get_sheet(P)
    assert e.value.code == "NOT_FOUND"


def test_a_sheet_has_nothing_to_build(service: Service) -> None:
    service.request_approval(P, "agent", "mcp")
    service.approve(P, service.get_sheet(P).hash, "", "human", "http")
    with pytest.raises(StudioError) as e:
        service.start_build(P, "k1", "agent", "mcp")
    assert e.value.code == "INVALID"


def approved(service: Service) -> Path:
    service.request_approval(P, "agent", "mcp")
    service.approve(P, service.get_sheet(P).hash, "", "human", "http")
    return service.root / P


@pytest.mark.parametrize("damage", ["image deleted", "sheet invalid", "image and approval deleted"])
def test_an_approval_does_not_survive_an_unreadable_sheet(service: Service, damage: str) -> None:
    d = approved(service)
    if damage == "sheet invalid":
        (d / "sheet.json").write_text("{", "utf8")
    else:
        (d / "sheet.png").unlink()
    if damage == "image and approval deleted":
        (d / "approval.json").unlink()
    with pytest.raises((StudioError, ValueError)):
        service.get_sheet(P)
    assert service.store.state(P) == ProjectState.IN_REVIEW


def test_asking_again_after_the_image_changed_records_the_return_to_review(service: Service) -> None:
    (approved(service) / "sheet.png").write_bytes(b"\x89PNG frames v2")
    with pytest.raises(IllegalTransition):  # already in review: nothing to submit
        service.request_approval(P, "agent", "mcp")
    assert service.store.state(P) == ProjectState.IN_REVIEW


def test_only_a_picture_can_be_a_sheet(service: Service) -> None:
    (service.root / P / "sheet.html").write_text("<script>1</script>", "utf8")
    (service.root / P / "sheet.json").write_text(json.dumps({"project": P, "image": "sheet.html"}), "utf8")
    with pytest.raises(StudioError) as e:
        service.get_sheet(P)
    assert e.value.code == "INVALID"


def test_a_storyboard_project_is_not_a_sheet(service: Service) -> None:
    (service.root / P / "storyboard.json").write_text("{}", "utf8")
    with pytest.raises(StudioError) as e:
        service.get_sheet(P)
    assert e.value.code == "NOT_FOUND"


def test_the_inbox_describes_a_sheet(service: Service) -> None:
    service.request_approval(P, "agent", "mcp")
    text = Inbox(service).describe(P)
    assert "in_review" in text and "submit_for_review" in text and "NOT_FOUND" not in text


def test_the_approve_page_shows_the_hashed_image_and_approves_it(service: Service) -> None:
    client = TestClient(create_app(service, TOKEN), base_url=BASE)
    page = client.get(f"/approve/{P}").text
    h = service.get_sheet(P).hash
    # The picture is in the page itself, from the read that gave the hash: no second request can differ.
    assert base64.b64encode(b"\x89PNG frames v1").decode() in page and h in page
    assert '<button id="ok" onclick="approve()" disabled>' in page  # enabled once the picture has loaded
    assert client.get(f"/review/{P}/files/sheet.png").status_code == 404  # a sheet folder serves no files
    body = json.dumps({"hash": h, "notes": "looks right"})
    assert client.post(f"/api/projects/{P}/request-approval", headers=PAGE).status_code == 200
    assert client.post(f"/api/projects/{P}/approve", content=body).status_code == 403  # no token: an agent
    r = client.post(f"/api/projects/{P}/approve", content=body, headers=PAGE)
    assert r.status_code == 200 and r.json()["hash"] == h
