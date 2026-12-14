"""An agent drives one project end to end over MCP; only a person approves (issue #36).

Deterministic: an in-memory MCP client plays the agent, a TestClient plays the person on the approve page,
and a fake worker stands in for the build (no Ollama, no GPU).
"""

import asyncio
import json
import shutil
import sys
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient
from fastmcp import Client
from fastmcp.exceptions import ToolError

from studio_api.app import create_app
from studio_api.mcp_server import create_server
from studio_api.service import Service

FIXTURE = Path(__file__).parent / "fixtures" / "tally-demo"
P, TOKEN, BASE = "tally-demo", "t" * 32, "http://127.0.0.1:4318"
PAGE = {"Origin": BASE, "Content-Type": "application/json", "X-Review-Token": TOKEN}  # the approve page
SPAN = {"stage": "render", "model": None, "tokens_in": 0, "tokens_out": 0, "ms": 900, "ok": True}
SPAN["error_code"] = None
WORKER = (  # the build: stage lines on stdout, a trace span, a QA report, as scripts/make.mjs and qa do
    "import json, os, pathlib, sys\n"
    "print('==> [1/2] voice'); print('==> [2/2] render')\n"
    f"open(os.environ['STUDIO_TRACE'], 'a').write(json.dumps({SPAN!r}) + '\\n')\n"
    "qa = pathlib.Path(os.environ['STUDIO_PROJECTS_DIR'], sys.argv[1], 'qa')\n"
    "qa.mkdir(); (qa / 'report.md').write_text('# QA\\nPASS 21 checks\\n')\n"
)

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="the storyboard checks run in node")


def test_an_agent_drives_a_project_end_to_end_and_only_a_person_approves(tmp_path: Path) -> None:
    shutil.copytree(FIXTURE, tmp_path / P)
    service = Service(tmp_path, build_command=lambda slug: [sys.executable, "-c", WORKER, slug])
    person = TestClient(create_app(service, TOKEN), base_url=BASE)

    async def agent(client: Client[Any]) -> None:
        async def call(tool: str, **args: Any) -> Any:
            return (await client.call_tool(tool, args)).structured_content

        assert [p["slug"] for p in (await call("list_projects"))["result"]] == [P]
        assert (await call("get_storyboard", slug=P))["state"] == "drafting"

        with pytest.raises(ToolError, match="UNSOURCED_CLAIM"):  # 73 is not in the research
            await call("edit_scene", slug=P, scene_id=1, changes={"say": "Tally saves 73 hours a year."})
        say = "Snap a receipt and Tally reads it in about 2 seconds."  # 2 seconds is in the research
        await call("edit_scene", slug=P, scene_id=1, changes={"say": say})
        policy = await call("explain_policy", slug=P)
        assert [v["rule_id"] for v in policy["verdicts"] if v["verdict"] == "block"] == []

        asked = await call("request_approval", slug=P)
        assert (asked["state"], asked["approve_url"]) == ("in_review", f"{BASE}/approve/{P}")
        with pytest.raises(ToolError, match="Unknown tool"):  # the agent has no way to approve
            await call("approve", slug=P)
        seen = (await call("get_storyboard", slug=P))["hash"]
        body = json.dumps({"hash": seen, "notes": ""})
        assert person.post(f"/api/projects/{P}/approve", content=body).status_code == 403  # no page token
        # The test stands in for the person, on a temp copy of a fictional project: no real project is approved.
        assert person.post(f"/api/projects/{P}/approve", content=body, headers=PAGE).status_code == 200

        run = await call("start_build", slug=P, idempotency_key="ep-1")
        assert await call("start_build", slug=P, idempotency_key="ep-1") == run  # a retry is the same run
        for _ in range(300):
            status = await call("get_build_status", slug=P, run_id=run["runId"])
            if status["run"]["state"] != "running":
                break
            await asyncio.sleep(0.05)
        assert (status["state"], status["run"]["stages"]) == ("built", ["[1/2] voice", "[2/2] render"])

        trace = await call("get_run_trace", slug=P, run_id=run["runId"])
        assert (trace["summary"]["total"]["ms"], trace["summary"]["total"]["cost_usd"]) == (900, 0.0)
        assert "PASS 21 checks" in (await call("get_qa_report", slug=P))["report"]

        log = await call("get_audit_log", slug=P)
        steps = [(e["command"], e["actor"], e["surface"], e["accepted"]) for e in log["events"]]
        assert steps == [
            ("edit_draft", "agent", "mcp", False),
            ("edit_draft", "agent", "mcp", True),
            ("submit_for_review", "agent", "mcp", True),
            ("approve", "agent", "http", False),
            ("approve", "human", "http", True),
            ("start_build", "agent", "mcp", True),
            ("finish_build", "system", "worker", True),
        ]
        assert log["chain_ok"] is True

    async def go() -> None:
        async with Client(create_server(service)) as client:
            await agent(client)

    asyncio.run(go())
    service.store.verify_chain(P)
