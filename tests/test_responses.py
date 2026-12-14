"""Every route and tool returns a named model, and HTTP and MCP send the same JSON for it."""

import asyncio
import json
import shutil
import sys
import time
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from fastmcp import Client

from studio_api.app import create_app
from studio_api.mcp_server import create_server
from studio_api.models import Storyboard, load, storyboard_hash
from studio_api.service import Service

FIXTURE = Path(__file__).parent / "fixtures" / "tally-demo"
P = "tally-demo"
WORKER = "print('==> [1/4] voice')"

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="the storyboard checks run in node")


@pytest.fixture
def service(tmp_path: Path) -> Service:
    shutil.copytree(FIXTURE, tmp_path / P)
    return Service(tmp_path, build_command=lambda slug: [sys.executable, "-c", WORKER])


def mcp(service: Service, tool: str, args: dict[str, Any]) -> Any:
    async def go() -> Any:
        async with Client(create_server(service)) as client:
            return (await client.call_tool(tool, args)).structured_content

    return asyncio.run(go())


def test_a_build_reads_the_same_over_http_and_mcp(service: Service) -> None:
    service.request_approval(P, "agent", "mcp")
    sb_hash = storyboard_hash(load(Storyboard, service.root / P / "storyboard.json"))
    service.approve(P, sb_hash, "", "human", "http")
    http = TestClient(create_app(service, "t" * 32), base_url="http://127.0.0.1:4318")
    run_id = http.post(f"/api/projects/{P}/builds", json={"idempotency_key": "k1"}).json()[
        "runId"
    ]  # camelCase
    for _ in range(300):
        status = http.get(f"/api/projects/{P}/builds/{run_id}").json()
        if status["run"]["state"] != "running":
            break
        time.sleep(0.05)
    assert mcp(service, "get_build_status", {"slug": P, "run_id": run_id}) == status
    again = http.post(
        f"/api/projects/{P}/builds", json={"idempotency_key": "k1"}
    ).json()  # same key, same run
    assert mcp(service, "start_build", {"slug": P, "idempotency_key": "k1"}) == again == status["run"]


def test_every_api_route_has_a_named_response_schema(service: Service) -> None:
    spec = TestClient(create_app(service, "t" * 32)).get("/openapi.json").json()
    untyped = [
        f"{method.upper()} {path}"
        for path, ops in spec["paths"].items()
        if path.startswith("/api/")
        for method, op in ops.items()
        if "$ref" not in json.dumps(op["responses"]["200"])
    ]
    assert untyped == []


def test_every_mcp_tool_declares_its_output_fields(service: Service) -> None:
    async def go() -> list[Any]:
        async with Client(create_server(service)) as client:
            return await client.list_tools()

    untyped = [t.name for t in asyncio.run(go()) if "$ref" not in json.dumps(t.output_schema or {})
               and "required" not in (t.output_schema or {})]  # fmt: skip
    assert untyped == []
