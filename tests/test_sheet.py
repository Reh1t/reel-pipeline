"""Image storyboards (issue #184): a sheet of rendered frames, approved by a person on the approve page."""

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from studio_api.app import create_app
from studio_api.models import Approval, ProjectState, load
from studio_api.service import Service, StudioError
from studio_api.store import IllegalTransition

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
    assert [p.slug for p in service.list_projects()] == [P]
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


def test_the_approve_page_shows_the_sheet_and_approves_it(service: Service) -> None:
    client = TestClient(create_app(service, TOKEN), base_url=BASE)
    page = client.get(f"/approve/{P}").text
    h = service.get_sheet(P).hash
    assert f'src="/review/{P}/files/sheet.png"' in page and h in page
    assert client.get(f"/review/{P}/files/sheet.png").content == b"\x89PNG frames v1"
    body = json.dumps({"hash": h, "notes": "looks right"})
    assert client.post(f"/api/projects/{P}/request-approval", headers=PAGE).status_code == 200
    r = client.post(f"/api/projects/{P}/approve", content=body, headers=PAGE)
    assert r.status_code == 200 and r.json()["hash"] == h
