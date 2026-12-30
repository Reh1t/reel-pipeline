"""Plan projects (issue #383): plan.json approved like a storyboard, by a person or under their delegation."""

import asyncio
import json
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from fastmcp import Client
from fastmcp.exceptions import ToolError
from test_plan import plan, shot  # pytest puts tests/ on sys.path

from studio_api.app import create_app
from studio_api.cli_build import begin, end
from studio_api.delegation import grant
from studio_api.delegation import main as delegation_main
from studio_api.mcp_server import create_server
from studio_api.models import Approval, ProjectState, load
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


def test_the_delegation_cli_approves_a_plan(service: Service, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("STUDIO_PROJECTS_DIR", str(service.root))
    grant(service.root, 1)
    assert delegation_main(["approve", P]) == 0
    assert service.store.state(P) == ProjectState.APPROVED


def test_the_inbox_describes_a_plan(service: Service) -> None:
    service.request_approval(P, "agent", "mcp")
    text = Inbox(service).describe(P)
    assert "in_review" in text and "pass  claims.must_cite_research  plan" in text


def test_the_approve_page_shows_the_shots_and_approves(service: Service) -> None:
    client = TestClient(create_app(service, TOKEN), base_url=BASE)
    page = client.get(f"/approve/{P}").text
    h = service.get_plan(P).hash
    assert (
        h in page
        and "<td>s1</td>" in page
        and "legacy." in page
        and ">Approve plan</button>" in page
        and "Its numbers are checked" in page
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


def with_facts(root: Path, brief: str, **over: Any) -> Service:
    """A plan written from `brief` by `studio write`, whose first shot has the fields in `over`."""
    (root / P / "write").mkdir()
    (root / P / "write" / "brief.json").write_text(json.dumps({"brief": brief}), "utf8")
    write(root, plan(project=P, shots=[{**shot("hook"), **over}, shot("s2"), shot("s3")]))
    return Service(root)


def text(block: str, **params: Any) -> dict[str, Any]:
    return {"layers": [{"block": block, "params": params}]}


@pytest.mark.parametrize(
    ("over", "number"),
    [
        ({"say": "It lasts 72 hours."}, "72"),
        ({"say": "\u06f7\u06f2 \u06af\u06be\u0646\u0679\u06d2"}, "72"),  # Urdu digits
        (text("type.kinetic", text="72 hours"), "72"),
        (text("diagram.gauge", value=72, label="Charged"), "72"),
        (text("diagram.chart", values=[48, 72], labels=["Old", "New"]), "72"),
        (text("diagram.flow", steps=["Charge", "Use it 72 hours"]), "72"),
        (text("legacy.end-card", screen={"tagline": "72 hours"}), "72"),
    ],
)
def test_a_number_the_facts_do_not_have_blocks_a_plan(
    service: Service, over: dict[str, Any], number: str
) -> None:
    service = with_facts(service.root, "A phone that lasts 48 hours.", **over)
    with pytest.raises(StudioError, match=f"shot hook: {number} is not in the research") as e:
        service.request_approval(P, "agent", "mcp")
    assert e.value.code == "UNSOURCED_CLAIM" and service.store.state(P) == ProjectState.DRAFTING
    page = TestClient(create_app(service, TOKEN), base_url=BASE).get(f"/approve/{P}").text
    assert f"shot hook: {number} is not in the research" in page and 'onclick="approve()" disabled' in page


@pytest.mark.parametrize(
    "over",
    [
        {"say": "It lasts 48 hours, two whole days."},  # the brief has both
        {"say": "\u0664\u0668"},  # 48 in Arabic digits
        text("prop.icon", name="lightbulb", x=0.72, size=0.3),  # a position is not a claim
        text("legacy.end-card", screen={"tagline": "48 hours", "accent": "#3B82F6"}),
    ],
)
def test_numbers_from_the_brief_and_layout_values_pass(service: Service, over: dict[str, Any]) -> None:
    service = with_facts(service.root, "Lasts 48 hours. That is two days.", **over)
    service.request_approval(P, "agent", "mcp")
    assert service.approve(P, service.get_plan(P).hash, "", "human", "http").hash


def test_the_research_counts_as_facts(service: Service) -> None:
    service = with_facts(service.root, "A phone.", say="It lasts 72 hours.")
    research = service.root / P / "research"
    research.mkdir()
    (research / "user-info.txt").write_text("Battery: 72 hours.", "utf8")
    sources = [{"id": "U1", "kind": "user", "file": "user-info.txt"}]
    (research / "index.json").write_text(json.dumps({"sources": sources}), "utf8")
    assert service.request_approval(P, "agent", "mcp").state == ProjectState.IN_REVIEW


def test_a_number_put_in_after_the_request_cannot_be_approved_or_built(service: Service) -> None:
    service.request_approval(P, "agent", "mcp")
    h = service.get_plan(P).hash
    new = {"op": "set", "shot": "s1", "field": "say", "value": "It lasts 72 hours."}
    edited = service.edit_plan(P, [new], h, "agent", "mcp")
    with pytest.raises(StudioError) as e:
        service.approve(P, edited.hash, "", "human", "http")
    assert e.value.code == "UNSOURCED_CLAIM" and not (service.root / P / "approval.json").exists()
    assert service.store.events(P)[-1].payload["policy"]


def test_the_brands_rules_and_a_policy_changed_after_the_approval_hold_for_a_plan(tmp_path: Path) -> None:
    (tmp_path / P).mkdir()
    write(tmp_path, plan(project=P, brand="Glow", shots=[{**shot("s1", 6.0), "say": "Clear skin, daily."}]))
    policy = tmp_path / "policy.yaml"
    rule = {"id": "claims.forbidden_phrases", "severity": "block", "message": "Not for this brand."}
    words = {"id": "scene.max_words", "severity": "warn", "message": "Long.", "max": 2}

    def allow_all_but(*phrases: str) -> None:
        rules = [{**rule, "brands": {"glow": list(phrases)}}, words]
        policy.write_text(json.dumps({"policy_version": 1, "rules": rules}), "utf8")  # JSON is YAML

    allow_all_but("guaranteed")
    service = Service(tmp_path, policy_path=policy)
    service.request_approval(P, "agent", "mcp")
    noted: Any = service.store.events(P)[-1].payload["policy"]
    assert [(v["verdict"], v["subject"]) for v in noted["verdicts"]] == [("warn", "shot s1")]
    service.approve(P, service.get_plan(P).hash, "", "human", "http")
    allow_all_but("clear skin")
    with pytest.raises(StudioError, match='shot s1: "clear skin" in the voice line') as e:
        service.check_buildable(P, {})
    assert e.value.code == "POLICY_BLOCK"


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
