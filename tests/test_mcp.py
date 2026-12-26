import asyncio
import json
import shutil
import sys
from pathlib import Path
from typing import Any

import pytest
from fastmcp import Client
from fastmcp.exceptions import ToolError

from studio_api.mcp_server import create_server
from studio_api.service import ROOT, Service

FIXTURE = Path(__file__).parent / "fixtures" / "tally-demo"
P = "tally-demo"
TOOLS = {
    "list_projects", "get_storyboard", "edit_scene", "check_renderable", "request_approval",
    "approve_under_delegation",
    "start_build", "get_build_status", "cancel_build", "get_qa_report", "get_audit_log", "explain_policy",
    "get_run_trace",
}  # fmt: skip

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="the storyboard checks run in node")


def run(service: Service, steps: Any) -> Any:
    async def go() -> Any:
        async with Client(create_server(service)) as client:
            return await steps(client)

    return asyncio.run(go())


@pytest.fixture
def service(tmp_path: Path) -> Service:
    shutil.copytree(FIXTURE, tmp_path / P)
    return Service(tmp_path)


def test_the_agent_gets_every_tool_except_approve(service: Service) -> None:
    async def names(client: Client[Any]) -> set[str]:
        return {t.name for t in await client.list_tools()}

    tools = run(service, names)
    assert tools == TOOLS
    # ADR-0002: no tool approves on its own; approve_under_delegation works only under a person's grant
    assert sorted(t for t in tools if "approv" in t) == ["approve_under_delegation", "request_approval"]


def test_an_unsourced_claim_is_a_tool_error_and_on_the_record(service: Service) -> None:
    async def steps(client: Client[Any]) -> Any:
        with pytest.raises(ToolError, match="UNSOURCED_CLAIM"):
            await client.call_tool(
                "edit_scene", {"slug": P, "scene_id": 1, "changes": {"say": "Tally saves 73 hours a year."}}
            )
        return (await client.call_tool("get_audit_log", {"slug": P})).structured_content

    log = run(service, steps)
    last = log["events"][-1]
    assert (last["actor"], last["surface"], last["accepted"]) == ("agent", "mcp", False)


def test_the_agent_requests_approval_and_cannot_grant_it(service: Service) -> None:
    async def steps(client: Client[Any]) -> Any:
        asked = (await client.call_tool("request_approval", {"slug": P})).structured_content
        with pytest.raises(ToolError):
            await client.call_tool("approve", {"slug": P})
        with pytest.raises(ToolError, match=r"NOT_APPROVED|ILLEGAL_TRANSITION"):
            await client.call_tool("start_build", {"slug": P, "idempotency_key": "k1"})
        return asked

    asked = run(service, steps)
    assert asked["state"] == "in_review" and asked["approve_url"].endswith(f"/approve/{P}")
    assert not (service.root / P / "approval.json").exists()


def test_the_server_starts_over_stdio_like_mcp_json_says(service: Service) -> None:
    async def tools() -> set[str]:
        config = {"mcpServers": {"nollaframe": {
            "command": sys.executable, "args": ["-m", "studio_api.mcp_server"], "cwd": str(ROOT),
            "env": {"STUDIO_PROJECTS_DIR": str(service.root)},
        }}}  # fmt: skip
        async with Client(config) as client:
            projects = (await client.call_tool("list_projects", {})).data
            assert [p.slug for p in projects] == [P]  # it serves the folder it was given
            return {t.name for t in await client.list_tools()}

    assert asyncio.run(tools()) == TOOLS
    assert json.loads((ROOT / ".mcp.json").read_text("utf8"))["mcpServers"]["nollaframe"]["args"][-1] == (
        "studio_api.mcp_server"
    )
