import json
import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from studio_api.app import create_app
from studio_api.models import Storyboard, load, storyboard_hash
from studio_api.service import API_PORT, ROOT, Service

FIXTURE = Path(__file__).parent / "fixtures" / "tally-demo"
P, TOKEN, BASE = "tally-demo", "t" * 32, "http://127.0.0.1:4318"
PAGE = {"Origin": BASE, "Content-Type": "application/json", "X-Review-Token": TOKEN}

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="the storyboard checks run in node")


@pytest.fixture
def api(tmp_path: Path) -> tuple[TestClient, Service]:
    shutil.copytree(FIXTURE, tmp_path / P)
    service = Service(tmp_path)
    return TestClient(create_app(service, TOKEN), base_url=BASE), service


def current_hash(service: Service) -> str:
    return storyboard_hash(load(Storyboard, service.root / P / "storyboard.json"))


@pytest.mark.parametrize(
    "headers",
    [
        {},  # an agent calling the API directly
        {**PAGE, "X-Review-Token": "0" * 32},
        {**PAGE, "Origin": "https://evil.example"},
        {**PAGE, "Content-Type": "text/plain"},  # a cross-site form post
    ],
)
def test_approve_without_the_approve_page_is_refused_and_logged(
    api: tuple[TestClient, Service], headers: dict[str, str]
) -> None:
    client, service = api
    client.post(f"/api/projects/{P}/request-approval")
    body = json.dumps({"hash": current_hash(service), "notes": ""})
    r = client.post(f"/api/projects/{P}/approve", content=body, headers=headers)
    assert r.status_code == 403 and r.json()["code"] == "FORBIDDEN"
    assert not (service.root / P / "approval.json").exists()
    last = service.store.events(P)[-1]
    assert last.command == "approve" and not last.accepted and last.actor == "agent"


def test_a_person_approves_from_the_approve_page(api: tuple[TestClient, Service]) -> None:
    client, service = api
    r = client.post(f"/api/projects/{P}/request-approval")
    assert r.json()["approve_url"] == f"{BASE}/approve/{P}"
    page = client.get(f"/approve/{P}")
    assert page.status_code == 200 and TOKEN in page.text and current_hash(service) in page.text
    body = {"hash": current_hash(service), "notes": "ok"}
    r = client.post(f"/api/projects/{P}/approve", json=body, headers=PAGE)
    assert r.status_code == 200 and r.json()["approvedBy"] == "human", r.text
    last = service.store.events(P)[-1]
    assert (last.command, last.accepted, last.actor, last.surface) == ("approve", True, "human", "http")


def test_errors_are_problem_json(api: tuple[TestClient, Service]) -> None:
    client, _ = api
    r = client.post(f"/api/projects/{P}/scenes/1", json={"changes": {"say": "Tally saves 73 hours a year."}})
    assert r.status_code == 422 and r.json()["code"] == "UNSOURCED_CLAIM" and r.json()["detail"]
    assert client.get("/api/projects/nope").json()["code"] == "NOT_FOUND"
    assert client.get(f"/api/projects/{P}/policy").json()["policy_version"] >= 1
    assert client.post("/api/projects/D:demo/request-approval").status_code in (400, 404)


def test_python_and_node_use_the_same_api_port() -> None:
    config = (ROOT / "scripts" / "studio" / "config.mjs").read_text("utf8")
    assert f"export const API_PORT = {API_PORT};" in config
