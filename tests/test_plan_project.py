"""Plan projects (issue #383): plan.json approved like a storyboard, by a person or under their delegation."""

import asyncio
import json
import subprocess
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from fastmcp import Client
from fastmcp.exceptions import ToolError
from test_plan import plan, shot  # pytest puts tests/ on sys.path

from studio_api.app import create_app
from studio_api.assets import missing_sounds
from studio_api.cli_build import begin, end
from studio_api.delegation import grant
from studio_api.delegation import main as delegation_main
from studio_api.mcp_server import create_server
from studio_api.models import Approval, ProjectState, load
from studio_api.plan import load_plan
from studio_api.plan_ops import plan_hash
from studio_api.service import Service, StudioError
from studio_api.store import IllegalTransition
from studio_api.tui import Inbox

P, TOKEN, BASE = "plan-demo", "t" * 32, "http://127.0.0.1:4318"
PAGE = {"Origin": BASE, "Content-Type": "application/json", "X-Review-Token": TOKEN}


@pytest.fixture
def service(tmp_path: Path) -> Service:
    (tmp_path / P).mkdir()
    write(tmp_path, plan(project=P))
    return Service(tmp_path)


def write(root: Path, data: dict[str, object]) -> None:
    (root / P / "plan.json").write_text(json.dumps(data), "utf8")


def test_a_plan_project_is_listed_and_hashed(service: Service) -> None:
    assert [(p.slug, p.kind) for p in service.list_projects()] == [(P, "plan")]
    view = service.get_plan(P)
    assert view.hash == plan_hash(plan(project=P)) and view.plan["project"] == P


def test_an_unrenderable_plan_cannot_be_handed_in(service: Service) -> None:
    write(service.root, plan(project=P, shots=[]))
    with pytest.raises(StudioError) as e:
        service.request_approval(P, "agent", "mcp")
    assert e.value.code == "CHECKS_FAILED"
    assert service.store.state(P) == ProjectState.DRAFTING


def test_a_person_approves_the_plan_they_saw_and_an_edit_voids_it(service: Service) -> None:
    service.request_approval(P, "agent", "mcp")
    h = service.get_plan(P).hash
    with pytest.raises(IllegalTransition):
        service.approve(P, h, "", "agent", "mcp")
    with pytest.raises(StudioError) as e:
        service.approve(P, "0" * 16, "", "human", "http")
    assert e.value.code == "STALE"
    approval = service.approve(P, h, "ok", "human", "http")
    assert load(Approval, service.root / P / "approval.json").hash == approval.hash == h
    assert service.store.state(P) == ProjectState.APPROVED
    write(service.root, plan(project=P, drafted_by="someone else"))
    assert service.get_plan(P).state == ProjectState.IN_REVIEW


def test_an_agent_approves_only_under_a_live_delegation(service: Service) -> None:
    service.request_approval(P, "agent", "mcp")
    h = service.get_plan(P).hash
    with pytest.raises(StudioError, match="no active delegation"):
        service.approve(P, h, "", "agent", "mcp", "approve_delegated")
    grant(service.root, 1)
    approval = service.approve(P, h, "", "agent", "mcp", "approve_delegated")
    assert approval.approved_by == "agent" and approval.hash == h
    assert service.store.events(P)[-1].payload["delegation"]


SENSITIVE = ["sensitive: true (health): a person checks every quote", "writer check: line 2: too long"]


def test_a_sensitive_plan_is_approved_by_a_person_even_under_a_delegation(service: Service) -> None:
    write(service.root, plan(project=P, openQuestions=SENSITIVE))
    service.request_approval(P, "agent", "mcp")
    h = service.get_plan(P).hash
    grant(service.root, 1)
    with pytest.raises(StudioError, match="by a person only") as e:
        service.approve(P, h, "", "agent", "mcp", "approve_delegated")
    assert e.value.code == "FORBIDDEN" and service.store.state(P) == ProjectState.IN_REVIEW
    assert not service.store.events(P)[-1].accepted  # the refusal is on the record
    assert service.approve(P, h, "", "human", "http").warnings == 2


def test_the_writers_notes_are_warnings_in_get_plan_and_the_inbox(service: Service) -> None:
    assert service.get_plan(P).warnings == [] and "warnings" not in Inbox(service).describe(P)
    write(service.root, plan(project=P, openQuestions=SENSITIVE))
    assert service.get_plan(P).warnings == SENSITIVE
    assert "\n".join(["warnings", *(f"  {note}" for note in SENSITIVE)]) in Inbox(service).describe(P)


@pytest.mark.parametrize(
    "asset", ["https://acme.example/a.jpg", "C:\\a.jpg", "/etc/hosts", "../package.json"]
)
def test_an_image_from_outside_public_cannot_be_handed_in(service: Service, asset: str) -> None:
    image = {"layers": [{"block": "media.image", "asset": asset}]}
    write(service.root, plan(project=P, shots=[{**shot("s1", 6.0), **image}]))
    with pytest.raises(StudioError, match="fix 1 problem") as e:
        service.request_approval(P, "agent", "mcp")
    assert "is not a file under public/" in str(e.value.detail)


def test_the_delegation_cli_approves_a_plan(service: Service, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("STUDIO_PROJECTS_DIR", str(service.root))
    grant(service.root, 1)
    assert delegation_main(["approve", P]) == 0
    assert service.store.state(P) == ProjectState.APPROVED


def test_the_inbox_describes_a_plan(service: Service) -> None:
    service.request_approval(P, "agent", "mcp")
    text = Inbox(service).describe(P)
    assert "in_review" in text and "plan: the policy" in text and "image storyboard" not in text


def test_the_approve_page_shows_the_shots_and_approves(service: Service) -> None:
    client = TestClient(create_app(service, TOKEN), base_url=BASE)
    page = client.get(f"/approve/{P}").text
    h = service.get_plan(P).hash
    assert (
        h in page
        and "<td>s1</td>" in page
        and "legacy." in page
        and ">Approve plan</button>" in page
        and "read them yourself" in page
    )
    assert '<button id="ok" onclick="approve()" >' in page
    assert client.post(f"/api/projects/{P}/request-approval", headers=PAGE).status_code == 200
    r = client.post(f"/api/projects/{P}/approve", content=json.dumps({"hash": h}), headers=PAGE)
    assert r.status_code == 200 and r.json()["hash"] == h


def test_the_approve_page_lists_the_writers_notes(service: Service) -> None:
    notes = ["sensitive: true (health): a person checks every quote"]
    write(service.root, plan(project=P, openQuestions=notes))
    client = TestClient(create_app(service, TOKEN), base_url=BASE)
    page = client.get(f"/approve/{P}").text
    assert "Warnings (1)" in page and "sensitive: true (health)" in page
    assert 'onclick="approve()" >' in page  # a warning, not a block (#395 decides what blocks)


def test_storyboard_only_calls_say_it_is_a_plan_project(service: Service) -> None:
    with pytest.raises(StudioError, match="is a plan project") as e:
        service.get_storyboard(P)
    assert e.value.code == "INVALID"


def test_an_agent_reads_the_plan_and_approves_it_over_mcp(service: Service) -> None:
    async def steps(client: Client[Any]) -> Any:
        await client.call_tool("request_approval", {"slug": P})
        h = (await client.call_tool("get_plan", {"slug": P})).structured_content["hash"]
        args = {"slug": P, "storyboard_hash": h}
        return (await client.call_tool("approve_under_delegation", args)).structured_content

    async def go() -> Any:
        async with Client(create_server(service)) as client:
            return await steps(client)

    grant(service.root, 1)
    approval = asyncio.run(go())
    assert approval["hash"] == service.get_plan(P).hash and approval["approvedBy"] == "agent"
    assert (
        TestClient(create_app(service, TOKEN), base_url=BASE).get(f"/api/projects/{P}/plan").json()["state"]
        == "approved"
    )


@pytest.mark.parametrize("number", ["NaN", "1e999"])
def test_a_plan_with_nan_is_invalid_and_voids_an_approval(service: Service, number: str) -> None:
    service.request_approval(P, "agent", "mcp")
    service.approve(P, service.get_plan(P).hash, "", "human", "http")
    (service.root / P / "plan.json").write_text('{"shots": [{"durSec": ' + number + "}]}", "utf8")
    with pytest.raises(StudioError) as e:
        service.get_plan(P)
    assert e.value.code == "INVALID" and service.store.state(P) == ProjectState.IN_REVIEW


SAY = {"op": "set", "shot": "s1", "field": "say", "value": "Two days on one charge."}


def test_edit_plan_writes_logs_and_voids_an_approval(service: Service) -> None:
    service.request_approval(P, "agent", "mcp")
    h = service.get_plan(P).hash
    service.approve(P, h, "", "human", "http")
    r = service.edit_plan(P, [SAY], h, "agent", "mcp")
    assert r.state == ProjectState.IN_REVIEW and r.hash == service.get_plan(P).hash != h
    assert service.get_plan(P).plan["shots"][0]["say"] == SAY["value"]
    last = service.store.events(P)[-1]
    assert (last.command, last.payload["replaced"], last.payload["ops"]) == ("edit_storyboard", h, [SAY])


def test_an_edit_that_changes_nothing_is_refused_and_keeps_the_approval(service: Service) -> None:
    say = {"op": "set", "shot": "s1", "field": "say", "value": "Meet Arden One."}
    service.edit_plan(P, [say], service.get_plan(P).hash, "agent", "mcp")
    service.request_approval(P, "agent", "mcp")
    h = service.get_plan(P).hash
    service.approve(P, h, "", "human", "http")
    before = (service.root / P / "plan.json").read_bytes()
    there_and_back = [{**say, "value": "Hello."}, say]
    for ops in ([], [say], there_and_back):
        with pytest.raises(StudioError, match="changes nothing") as e:
            service.edit_plan(P, ops, h, "agent", "mcp")
        assert e.value.code == "INVALID"
    assert service.store.state(P) == ProjectState.APPROVED
    assert (service.root / P / "plan.json").read_bytes() == before
    service.check_buildable(P, {})  # the approval still counts


@pytest.mark.parametrize(
    ("ops", "seen", "code"),
    [([SAY], "0" * 16, "STALE"), ([{"op": "remove", "shot": "nope"}], None, "INVALID")],
)
def test_a_refused_edit_writes_nothing(service: Service, ops: list[Any], seen: str | None, code: str) -> None:
    before = (service.root / P / "plan.json").read_bytes()
    with pytest.raises(StudioError) as e:
        service.edit_plan(P, ops, seen or service.get_plan(P).hash, "agent", "mcp")
    assert e.value.code == code and (service.root / P / "plan.json").read_bytes() == before


def test_the_plan_routes_read_and_edit(service: Service) -> None:
    client = TestClient(create_app(service, TOKEN), base_url=BASE)
    view = client.get(f"/api/projects/{P}/plan").json()
    r = client.post(f"/api/projects/{P}/plan", json={"ops": [SAY], "hash": view["hash"]})
    assert r.status_code == 200 and r.json()["state"] == "drafting"
    assert client.get(f"/api/projects/{P}/plan").json()["plan"]["shots"][0]["say"] == SAY["value"]
    assert (
        client.post(f"/api/projects/{P}/plan", json={"ops": [SAY], "hash": view["hash"]}).status_code == 409
    )
    bad = {"ops": [{"op": "remove", "shot": "nope"}], "hash": service.get_plan(P).hash}
    assert client.post(f"/api/projects/{P}/plan", json=bad).status_code == 400


def test_an_agent_edits_the_plan_over_mcp(service: Service) -> None:
    async def go() -> Any:
        async with Client(create_server(service)) as client:
            h = (await client.call_tool("get_plan", {"slug": P})).structured_content["hash"]
            done = await client.call_tool("edit_plan", {"slug": P, "ops": [SAY], "plan_hash": h})
            with pytest.raises(ToolError, match="STALE"):
                await client.call_tool("edit_plan", {"slug": P, "ops": [SAY], "plan_hash": h})
            return done.structured_content

    assert asyncio.run(go())["hash"] == service.get_plan(P).hash


def test_only_the_approved_plan_can_be_built(service: Service) -> None:
    service.request_approval(P, "agent", "mcp")
    with pytest.raises(IllegalTransition):  # in review: nothing approved yet
        begin(service, P)
    service.approve(P, service.get_plan(P).hash, "", "human", "http")
    service.check_buildable(P, {})
    stage = service.root / P / ".stage-running"
    stage.touch()
    with pytest.raises(StudioError, match="a stage is rewriting the plan"):
        service.check_buildable(P, {})
    stage.unlink()
    (service.root / P / "approval.json").write_text(
        json.dumps({"approvedAt": "x", "hash": "0" * 16, "notes": "", "warnings": 0, "gaps": []}), "utf8"
    )
    with pytest.raises(StudioError) as e:  # approval.json alone is not proof
        service.check_buildable(P, {})
    assert e.value.code == "NOT_APPROVED" and "current plan" in e.value.message


def test_an_approved_plan_build_is_logged(service: Service) -> None:
    service.request_approval(P, "agent", "mcp")
    service.approve(P, service.get_plan(P).hash, "", "human", "http")
    run_id = begin(service, P)
    assert service.store.state(P) == ProjectState.BUILDING
    end(service, P, run_id, 0)
    assert service.store.state(P) == ProjectState.BUILT


SOUND = "library/sfx/steel-clang.wav"


def sound_plan(
    service: Service, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> tuple[Path, list[list[str]]]:
    """A plan naming a code-made library sound that this public/ lacks; sfx.py runs are recorded, not run."""
    public = tmp_path / "public"
    (public / "library" / "sfx").mkdir(parents=True)
    monkeypatch.setattr("studio_api.plan.PUBLIC", public)
    monkeypatch.setattr("studio_api.assets.PUBLIC", public)
    layers = [{"block": "fx.sound", "asset": SOUND}, {"block": "legacy.end-card"}]
    write(service.root, plan(project=P, shots=[shot("s1", layers=layers), shot("s2"), shot("s3")]))
    runs: list[list[str]] = []
    return public, runs


def test_a_missing_code_made_sound_is_made_before_the_plan_is_handed_in(
    service: Service, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    public, runs = sound_plan(service, tmp_path, monkeypatch)

    def run(cmd: list[str], **kw: Any) -> None:
        runs.append(cmd)
        assert kw["stdout"] == subprocess.DEVNULL  # its prints would break the MCP server's JSON-RPC
        with service.store.lock(P).acquire(timeout=0):  # sfx.py may run for minutes: not under the 30 s lock
            (public / SOUND).write_bytes(b"RIFF")

    monkeypatch.setattr("studio_api.assets.subprocess.run", run)
    service.request_approval(P, "agent", "mcp")
    assert len(runs) == 1 and runs[0][-1] == "--missing"
    assert service.store.state(P) == ProjectState.IN_REVIEW
    (public / SOUND).unlink()
    with pytest.raises(IllegalTransition):  # already in review: refused at once, no sfx.py run first
        service.request_approval(P, "agent", "mcp")
    assert len(runs) == 1


def test_a_sound_that_cannot_be_made_keeps_the_plan_out_of_review(
    service: Service, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    _, runs = sound_plan(service, tmp_path, monkeypatch)

    def run(cmd: list[str], **_: Any) -> None:
        runs.append(cmd)
        raise OSError("no media .venv")

    monkeypatch.setattr("studio_api.assets.subprocess.run", run)
    with pytest.raises(StudioError) as e:
        service.request_approval(P, "agent", "mcp")
    assert e.value.code == "CHECKS_FAILED" and SOUND in json.dumps(e.value.detail)
    assert "no media .venv" in capsys.readouterr().err  # why it could not be made is said, not swallowed
    assert len(runs) == 1 and service.store.state(P) == ProjectState.DRAFTING


def test_a_plan_whose_sounds_are_all_there_runs_nothing(
    service: Service, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    public, runs = sound_plan(service, tmp_path, monkeypatch)
    (public / SOUND).write_bytes(b"RIFF")
    monkeypatch.setattr("studio_api.assets.subprocess.run", lambda cmd, **_: runs.append(cmd))
    service.request_approval(P, "agent", "mcp")
    assert runs == [] and service.store.state(P) == ProjectState.IN_REVIEW


def test_a_sound_written_the_windows_way_is_seen(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("studio_api.assets.PUBLIC", tmp_path)
    layers = [{"block": "fx.sound", "asset": a} for a in ("library\\sfx\\pop.wav", "./library/sfx/key.wav")]
    shots = [shot("s1", layers=layers), shot("s2"), shot("s3")]
    missing = missing_sounds(load_plan(plan(project=P, shots=shots)))
    assert missing == ["library/sfx/key.wav", "library/sfx/pop.wav"]
