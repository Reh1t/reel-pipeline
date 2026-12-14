"""The review page is a client of the studio API (issue #38): it serves the page, saves and runs stages."""

import json
import os
import re
import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from studio_api.app import create_app
from studio_api.models import ProjectState, Storyboard, load, storyboard_hash
from studio_api.service import Service, StudioError

FIXTURE = Path(__file__).parent / "fixtures" / "tally-demo"
P, TOKEN, BASE = "tally-demo", "t" * 32, "http://127.0.0.1:4318"
PAGE = {"Origin": BASE, "Content-Type": "application/json", "X-Review-Token": TOKEN}
FAKE_STUDIO = """import fs from "node:fs"; import path from "node:path";
const [cmd, slug, ...rest] = process.argv.slice(2);
if (rest.includes("99")) { console.error("ollama not running"); process.exit(3); }
if (rest.includes("--fail")) process.exit(4);
if (cmd === "preview") process.exit(0);
const f = path.join(process.env.STUDIO_PROJECTS_DIR, slug, "storyboard.json");
const sb = JSON.parse(fs.readFileSync(f, "utf8"));
sb.scenes[0].shows = [cmd, ...rest].join(" ");
fs.writeFileSync(f, JSON.stringify(sb, null, 2));
if (rest.includes("98")) { console.error("ollama went away mid-repair"); process.exit(5); } // wrote, failed
if (rest.includes("96")) { fs.writeFileSync(f, JSON.stringify({ ...sb, changesMade: [] })); process.exit(0); }
if (rest.includes("97")) { fs.writeFileSync(f, "{"); process.exit(6); } // left a broken file, failed
"""

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="the review page renders in node")


@pytest.fixture
def api(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> tuple[TestClient, Service]:
    shutil.copytree(FIXTURE, tmp_path / "projects" / P)
    fake = tmp_path / "fake-studio.mjs"
    fake.write_text(FAKE_STUDIO, "utf8")
    monkeypatch.setattr("studio_api.service.STUDIO", fake)
    service = Service(tmp_path / "projects")
    return TestClient(create_app(service, TOKEN), base_url=BASE), service


def storyboard(service: Service) -> Storyboard:
    return load(Storyboard, service.root / P / "storyboard.json")


def save(client: TestClient, service: Service, headers: dict[str, str], say: str, seen: str = "") -> int:
    data = json.loads((service.root / P / "storyboard.json").read_text("utf8"))
    data["scenes"][0]["say"] = say
    body = json.dumps({"storyboard": data, "hash": seen or storyboard_hash(storyboard(service))})
    return client.post(f"/api/projects/{P}/storyboard", content=body, headers=headers).status_code


def test_the_api_serves_the_review_page_with_its_token_and_no_rule_logic(
    api: tuple[TestClient, Service],
) -> None:
    client, _ = api
    html = client.get(f"/review/{P}/").text
    assert TOKEN in html and "__REVIEW_TOKEN__" not in html
    script = html.rsplit("<script>", 1)[1]
    assert f'const BASE = "/api/projects/{P}";' in script
    calls = re.findall(r"(?<!function )post\(([^,)]+)", script)  # every request goes to the API
    assert calls and all(c.startswith("BASE + ") for c in calls)
    for rule in ("storyboardHash", "createHash", "sha256", "numberSourced", "findNumbers", "checkStoryboard"):
        assert rule not in script


def test_project_files_are_served_and_nothing_outside_the_project(api: tuple[TestClient, Service]) -> None:
    client, service = api
    (service.root / "secret.txt").write_text("not yours", "utf8")
    assert client.get(f"/review/{P}/files/research/index.json").status_code == 200
    assert client.get(f"/review/{P}/files/%2e%2e/secret.txt").status_code == 404
    assert client.get(f"/review/{P}/files/research/nope.png").status_code == 404


def test_a_save_from_the_page_is_checked_locked_and_logged_as_the_person(
    api: tuple[TestClient, Service],
) -> None:
    client, service = api
    assert save(client, service, PAGE, "Snap a receipt and Tally reads it in about 2 seconds.") == 200
    assert storyboard(service).scenes[0].say.endswith("about 2 seconds.")
    last = service.store.events(P)[-1]
    assert (last.command, last.actor, last.surface, last.accepted) == ("edit_draft", "human", "http", True)
    assert save(client, service, {"Content-Type": "application/json"}, "Snap and save.") == 200
    assert service.store.events(P)[-1].actor == "agent"  # no page token: not the person


def test_a_stale_or_unsourced_save_is_refused_and_not_written(api: tuple[TestClient, Service]) -> None:
    client, service = api
    before = (service.root / P / "storyboard.json").read_bytes()
    assert save(client, service, PAGE, "Snap and save.", seen="0" * 64) == 409  # the page is out of date
    assert save(client, service, PAGE, "Tally saves 73 hours a year.") == 422  # 73 is not in the research
    assert (service.root / P / "storyboard.json").read_bytes() == before
    assert [e.accepted for e in service.store.events(P)] == [False, False]


def test_stages_run_through_the_api_and_their_changes_are_logged(api: tuple[TestClient, Service]) -> None:
    client, service = api
    assert client.post(f"/api/projects/{P}/compose", json={"scene": 2}, headers=PAGE).status_code == 200
    assert storyboard(service).scenes[0].shows == "compose --scene 2"
    r = client.post(
        f"/api/projects/{P}/revise", json={"notes": "Shorter hook.", "catalog_only": True}, headers=PAGE
    )
    assert r.status_code == 200
    assert json.loads((service.root / P / "feedback.json").read_text("utf8"))["notes"] == "Shorter hook."
    assert storyboard(service).scenes[0].shows == "draft --revise --catalog-only"
    assert client.post(f"/api/projects/{P}/previews", headers=PAGE).status_code == 200  # stills only
    logged = [(e.command, e.actor, e.payload["stage"]) for e in service.store.events(P)]
    assert logged == [("edit_draft", "human", "compose"), ("edit_draft", "human", "revise")]
    assert not (service.root / P / ".stage-running").exists()  # each stage let go of the project


def test_another_site_cannot_start_a_stage(api: tuple[TestClient, Service]) -> None:
    client, service = api
    before = (service.root / P / "storyboard.json").read_bytes()
    evil = {"Origin": "https://evil.example"}  # a form post from another site: no preflight, no body needed
    assert client.post(f"/api/projects/{P}/previews", headers=evil).status_code == 403
    assert client.post(f"/api/projects/{P}/scenes/1", json={"changes": {}}, headers=evil).status_code == 403
    r = client.post(f"/api/projects/{P}/compose", json={"scene": 1}, headers=evil)
    assert (r.status_code, r.json()["code"]) == (403, "FORBIDDEN")
    assert (service.root / P / "storyboard.json").read_bytes() == before


def test_while_a_stage_runs_saves_stages_and_builds_wait(api: tuple[TestClient, Service]) -> None:
    client, service = api
    marker = service.root / P / ".stage-running"
    marker.write_text("compose", "utf8")  # a compose is rewriting the storyboard
    assert save(client, service, PAGE, "Snap and save.") == 409
    assert (
        client.post(f"/api/projects/{P}/revise", json={"notes": "x"}, headers=PAGE).json()["code"] == "STALE"
    )
    assert not (service.root / P / "feedback.json").exists()  # its notes never overwrote the running one's
    service.request_approval(P, "agent", "mcp")
    service.approve(P, storyboard_hash(storyboard(service)), "", "human", "http")
    with pytest.raises(StudioError, match="STALE"):
        service.start_build(P, "k1", "agent", "mcp")
    os.utime(marker, (0, 0))  # left by a crash long ago: ignored
    assert save(client, service, PAGE, "Snap and save.") == 200


def test_a_stage_that_fails_after_writing_still_logs_what_it_wrote(api: tuple[TestClient, Service]) -> None:
    client, service = api
    r = client.post(f"/api/projects/{P}/compose", json={"scene": 98}, headers=PAGE)
    assert (r.status_code, r.json()["code"]) == (500, "STAGE_FAILED")
    assert "mid-repair" in r.json()["detail"]
    logged = [(e.command, e.payload["hash"]) for e in service.store.events(P)]
    assert logged == [("edit_draft", storyboard_hash(storyboard(service)))]
    r = client.post(
        f"/api/projects/{P}/compose", json={"scene": 96}, headers=PAGE
    )  # exit 0, a file it can't load
    assert (r.status_code, r.json()["code"]) == (500, "STAGE_FAILED") and "changesMade" in r.json()["detail"]
    r = client.post(f"/api/projects/{P}/compose", json={"scene": 97}, headers=PAGE)
    assert r.json()["code"] == "STAGE_FAILED"  # not hidden behind the broken file it left


def test_a_failed_stage_or_one_during_a_build_is_refused(api: tuple[TestClient, Service]) -> None:
    client, service = api
    r = client.post(f"/api/projects/{P}/revise", json={"notes": "x --fail"}, headers=PAGE)
    assert r.status_code == 200  # notes are data, never arguments
    r = client.post(f"/api/projects/{P}/compose", json={"scene": 99}, headers=PAGE)
    assert (r.status_code, r.json()["code"]) == (500, "STAGE_FAILED") and "ollama not running" in r.json()[
        "detail"
    ]
    service.store.apply(P, "submit_for_review", "agent", "mcp")
    service.store.apply(P, "approve", "human", "http")
    service.store.apply(P, "start_build", "agent", "mcp", {"run_id": "r1"})
    assert service.store.state(P) == ProjectState.BUILDING
    before = (service.root / P / "storyboard.json").read_bytes()
    r = client.post(f"/api/projects/{P}/compose", json={"scene": None}, headers=PAGE)
    assert (r.status_code, r.json()["code"]) == (409, "ILLEGAL_TRANSITION")
    assert (service.root / P / "storyboard.json").read_bytes() == before  # the stage never ran
