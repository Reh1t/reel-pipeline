"""MCP server: the studio's tools for an agent such as Claude Code, over stdio.

    uv run python -m studio_api.mcp_server      # .mcp.json starts it for Claude Code

Every tool acts as actor="agent" on surface "mcp". The agent asks for approval (request_approval) and a
person approves on the page it links to, served by `python -m studio_api.app`. approve_under_delegation
approves only while that person's time-limited delegation is active (ADR-0002, amended).
Errors come back as ToolError "<CODE>: message", with the same codes as the HTTP API.
shortcut: a build started here runs in this server's process (studio_api/jobs.py); if the MCP session ends
mid-build, the project stays "building" until cancel_build. Fine for one person and one agent.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import ParamSpec, TypeVar

from fastmcp import FastMCP
from fastmcp.exceptions import ToolError
from pydantic import JsonValue

from studio_api.models import Approval, BuildRun
from studio_api.service import (
    ApprovalRequest,
    AuditLog,
    BuildStatus,
    CheckResult,
    EditResult,
    PlanView,
    PolicyReport,
    ProjectSummary,
    QaReport,
    RunTrace,
    Service,
    StoryboardView,
    projects_dir,
    studio_error,
)  # fmt: skip
from studio_api.store import IllegalTransition, Refused

T = TypeVar("T")
A = ParamSpec("A")
INSTRUCTIONS = """NollaFrame studio: launch videos from research, a storyboard and a build.
Flow: create_project -> draft_storyboard -> get_storyboard -> edit_scene -> check_renderable ->
request_approval -> (a person approves on the approve page) -> start_build -> get_build_status ->
get_qa_report. Hand the approve_url to the person; only while they have granted a delegation may you use
approve_under_delegation. Spoken numbers must come from the project's research, or edit_scene refuses them."""


def create_server(service: Service) -> FastMCP:
    mcp = FastMCP("nollaframe", instructions=INSTRUCTIONS)

    def call(fn: Callable[A, T], *args: A.args, **kwargs: A.kwargs) -> T:
        try:
            return fn(*args, **kwargs)
        except (Refused, IllegalTransition, ValueError) as exc:
            err = studio_error(exc)
            raise ToolError(f"{err.code}: {err.message}") from exc

    @mcp.tool
    def list_projects() -> list[ProjectSummary]:
        """Every project, its state (drafting, in_review, approved, building, ...) and its kind. A "sheet" (an
        image storyboard) only supports request_approval: it has no scenes to get and nothing to build.
        A "plan" is read with get_plan (approve_under_delegation takes its hash), changed with edit_plan."""
        return call(service.list_projects)

    @mcp.tool
    def create_project(
        product_url: str = "",
        info: str = "",
        idea: str = "",
        name: str = "",
        seconds: int | None = None,
        aspect: str | None = None,
    ) -> ProjectSummary:
        """Make a new project from the product's page (product_url) and/or its facts (info), plus your idea.
        seconds: 6-180; aspect: 16:9, 9:16 or 1:1. No model runs; call draft_storyboard next (the project is
        in list_projects once it has a storyboard)."""
        return call(service.create_project, product_url, info, idea, "agent", "mcp", name, seconds, aspect)

    @mcp.tool
    def draft_storyboard(slug: str, look: str = "") -> EditResult:
        """Research the product and write the first storyboard with the local model. Takes minutes."""
        return call(service.draft, slug, "agent", "mcp", look)

    @mcp.tool
    def get_storyboard(slug: str) -> StoryboardView:
        """The storyboard (scenes: id, say, shows, ...), its hash and the project's state."""
        return call(service.get_storyboard, slug)

    @mcp.tool
    def edit_scene(slug: str, scene_id: int, changes: dict[str, JsonValue]) -> EditResult:
        """Change fields of one scene, e.g. {"say": "..."}. A spoken number the research doesn't contain is
        refused (UNSOURCED_CLAIM). Editing an approved storyboard sends it back to review."""
        return call(service.edit_scene, slug, scene_id, changes, "agent", "mcp")

    @mcp.tool
    def get_plan(slug: str) -> PlanView:
        """A plan project's plan.json (shots: id, layers of blocks, say, durSec/durBeats), hash and state.
        Its say lines are not policy- or research-checked yet: check spoken facts yourself."""
        return call(service.get_plan, slug)

    @mcp.tool
    def edit_plan(slug: str, ops: list[dict[str, JsonValue]], plan_hash: str) -> EditResult:
        """Change a plan with ops (set, setParam, setBlock, swapAsset, move, insert, remove; schema in
        studio_api/schema/plan_ops.v1.json), all or nothing. plan_hash: from get_plan; a stale one is refused.
        Editing an approved plan sends it back to review. Say lines are not policy-checked yet."""
        return call(service.edit_plan, slug, ops, plan_hash, "agent", "mcp")

    @mcp.tool
    def check_renderable(slug: str) -> CheckResult:
        """What blocks approval (errors, blockers) and what only warns."""
        return call(service.check, slug)

    @mcp.tool
    def request_approval(slug: str) -> ApprovalRequest:
        """Hand the storyboard to a person for approval. Give them the returned approve_url."""
        return call(service.request_approval, slug, "agent", "mcp")

    @mcp.tool
    def approve_under_delegation(slug: str, storyboard_hash: str) -> Approval:
        """Approve the storyboard with this hash (a plan: its hash from get_plan), only while a person's
        delegation is active (granted with `python -m studio_api.delegation grant --hours N`). Refused
        (FORBIDDEN) without one, and for a plan on a sensitive topic: then ask the person with
        request_approval. Logged as approve_delegated by the agent."""
        return call(service.approve, slug, storyboard_hash, "delegated", "agent", "mcp", "approve_delegated")

    @mcp.tool
    def start_build(slug: str, idempotency_key: str) -> BuildRun:
        """Build the approved storyboard (voice, images, music, render, QA). A reused key returns its run."""
        return call(service.start_build, slug, idempotency_key, "agent", "mcp")

    @mcp.tool
    def get_build_status(slug: str, run_id: str | None = None) -> BuildStatus:
        """A build's stages, result and last output lines (the latest build if run_id is omitted)."""
        return call(service.get_build_status, slug, run_id)

    @mcp.tool
    def cancel_build(slug: str, run_id: str) -> BuildStatus:
        """Stop a running build."""
        return call(service.cancel_build, slug, run_id, "agent", "mcp")

    @mcp.tool
    def get_run_trace(slug: str, run_id: str) -> RunTrace:
        """Where a build spent its time: each step's ms and tokens, totals per stage, errors. Cost: $0."""
        return call(service.get_run_trace, slug, run_id)

    @mcp.tool
    def explain_policy(slug: str) -> PolicyReport:
        """Each policy rule's verdict on the storyboard (pass, warn or block) and the policy version."""
        return call(service.explain_policy, slug)

    @mcp.tool
    def get_qa_report(slug: str) -> QaReport:
        """The measured QA report of the last build: what passed, warned or failed."""
        return call(service.get_qa_report, slug)

    @mcp.tool
    def get_audit_log(slug: str) -> AuditLog:
        """Every command on the project, accepted or refused, and whether the hash chain is intact."""
        return call(service.get_events, slug)

    return mcp


def main() -> None:
    create_server(Service(projects_dir())).run()


if __name__ == "__main__":
    main()
