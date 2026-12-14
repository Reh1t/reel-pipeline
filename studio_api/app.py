"""HTTP surface of the studio API, with the page where a person approves a storyboard.

    python -m studio_api.app        # http://127.0.0.1:4318, approve pages at /approve/<slug>

Routes map 1:1 to studio_api.service. Approve needs the per-run token that only the approve page carries,
from that page's own origin, as JSON: the same guard as the review server (scripts/studio/review.mjs).
A request without it is treated as an agent, and the store refuses (and logs) an agent's approve.
Threat model: this stops approval through the API's tools and from other websites. It does not sandbox a
process with shell access to this machine, which could read the page like a browser does. Stated, not hidden.
"""

from __future__ import annotations

import html
import json
import secrets
from typing import Any

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import HTMLResponse, JSONResponse
from pydantic import BaseModel, JsonValue

from studio_api.models import Approval, BuildRun, Storyboard
from studio_api.service import (
    API_PORT,
    ApprovalRequest,
    AuditLog,
    BuildStatus,
    CheckResult,
    EditResult,
    PolicyReport,
    ProjectSummary,
    QaReport,
    RunTrace,
    Service,
    StoryboardView,
    projects_dir,
    studio_error,
)  # fmt: skip
from studio_api.store import Actor, IllegalTransition, Refused


class EditBody(BaseModel):
    changes: dict[str, JsonValue]


class BuildBody(BaseModel):
    idempotency_key: str  # the same key again returns the same run


class ApproveBody(BaseModel):
    hash: str  # the storyboard the person saw; approval is refused if it changed since
    notes: str = ""


def _items(xs: list[Any]) -> str:
    return "".join(f"<li>{html.escape(str(x))}</li>" for x in xs) or "<li>none</li>"


def create_app(service: Service, token: str, port: int = API_PORT) -> FastAPI:
    app = FastAPI(title="NollaFrame studio API")
    hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}

    def from_approve_page(request: Request) -> bool:
        h = request.headers
        origin = h.get("origin")
        return (
            h.get("host") in hosts
            and (origin is None or origin in {f"http://{x}" for x in hosts})
            and h.get("content-type", "").split(";")[0].strip() == "application/json"
            and secrets.compare_digest(h.get("x-review-token", ""), token)
        )

    def actor_of(request: Request) -> Actor:
        return "human" if from_approve_page(request) else "agent"

    async def problem(_: Request, exc: Exception) -> JSONResponse:
        err = studio_error(exc)
        return JSONResponse({"code": err.code, "message": err.message, "detail": err.detail}, err.status)

    for kind in (Refused, IllegalTransition, ValueError):
        app.add_exception_handler(kind, problem)

    @app.get("/api/projects")
    def list_projects() -> list[ProjectSummary]:
        return service.list_projects()

    @app.get("/api/projects/{slug}")
    def get_storyboard(slug: str) -> StoryboardView:
        return service.get_storyboard(slug)

    @app.get("/api/projects/{slug}/check")
    def check(slug: str) -> CheckResult:
        return service.check(slug)

    @app.get("/api/projects/{slug}/events")
    def events(slug: str) -> AuditLog:
        return service.get_events(slug)

    @app.post("/api/projects/{slug}/scenes/{scene_id}")
    def edit_scene(slug: str, scene_id: int, body: EditBody, request: Request) -> EditResult:
        return service.edit_scene(slug, scene_id, body.changes, actor_of(request), "http")

    @app.post("/api/projects/{slug}/request-approval")
    def request_approval(slug: str, request: Request) -> ApprovalRequest:
        return service.request_approval(slug, actor_of(request), "http")

    @app.post("/api/projects/{slug}/approve")
    async def approve(slug: str, request: Request) -> Approval:
        # Read the body ourselves: a cross-site text/plain post must reach the store to be refused and logged.
        human = from_approve_page(request)
        body = ApproveBody.model_validate(await request.json()) if human else ApproveBody(hash="")
        actor: Actor = "human" if human else "agent"
        return await run_in_threadpool(service.approve, slug, body.hash, body.notes, actor, "http")

    @app.post("/api/projects/{slug}/builds")
    def start_build(slug: str, body: BuildBody, request: Request) -> BuildRun:
        return service.start_build(slug, body.idempotency_key, actor_of(request), "http")

    @app.get("/api/projects/{slug}/builds/{run_id}")
    def build_status(slug: str, run_id: str) -> BuildStatus:
        return service.get_build_status(slug, run_id)

    @app.post("/api/projects/{slug}/builds/{run_id}/cancel")
    def cancel_build(slug: str, run_id: str, request: Request) -> BuildStatus:
        return service.cancel_build(slug, run_id, actor_of(request), "http")

    @app.get("/api/projects/{slug}/builds/{run_id}/trace")
    def run_trace(slug: str, run_id: str) -> RunTrace:
        return service.get_run_trace(slug, run_id)

    @app.get("/api/projects/{slug}/policy")
    def explain_policy(slug: str) -> PolicyReport:
        return service.explain_policy(slug)

    @app.get("/api/projects/{slug}/qa")
    def qa_report(slug: str) -> QaReport:
        return service.get_qa_report(slug)

    @app.get("/approve/{slug}", response_class=HTMLResponse)
    def approve_page(slug: str) -> str:
        sb = service.get_storyboard(slug)
        c = service.check(slug)
        must_fix = c.errors + c.blockers
        n_scenes = len(Storyboard.model_validate(sb.storyboard).scenes)
        return f"""<!doctype html><meta charset="utf-8"><title>Approve {html.escape(slug)}</title>
<style>body{{font:15px/1.5 system-ui;max-width:720px;margin:40px auto;color:#111}}
button{{font:inherit;padding:8px 18px}} code{{background:#eee;padding:1px 4px}} .muted{{color:#666}}</style>
<h1>Approve {html.escape(slug)}</h1>
<p>Storyboard <code>{sb.hash}</code> · state <b>{sb.state.value}</b> · {n_scenes} scenes.
Review it on the review page first; approving lets the build start.</p>
<h2>Must fix ({len(must_fix)})</h2><ul>{_items(must_fix)}</ul>
<h2>Warnings ({len(c.warnings)})</h2><ul>{_items(c.warnings)}</ul>
<p><textarea id="notes" rows="3" cols="70" placeholder="Notes (optional)"></textarea></p>
<button onclick="approve()" {"disabled" if must_fix else ""}>Approve storyboard</button>
<span id="msg"></span>
<p class="muted">Only a person approves. Agents can request approval; they have no way to grant it.</p>
<script>
async function approve() {{
  const base = {json.dumps(f"/api/projects/{slug}")};
  const headers = {{"Content-Type": "application/json", "X-Review-Token": {json.dumps(token)}}};
  // A draft must be handed in for review first; done here as the person, then approved.
  if ({json.dumps(sb.state.value)} === "drafting")
    await fetch(base + "/request-approval", {{method: "POST", headers}});
  const notes = document.getElementById("notes").value;
  const body = JSON.stringify({{hash: {json.dumps(sb.hash)}, notes}});
  const r = await fetch(base + "/approve", {{method: "POST", headers, body}});
  const j = await r.json();
  const text = r.ok ? "Approved " + j.hash : (j.message || "Not approved");
  document.getElementById("msg").textContent = text;
}}
</script>"""

    return app


def main() -> None:
    import uvicorn

    projects = projects_dir()
    print(f"Studio API on http://127.0.0.1:{API_PORT} (approve pages: /approve/<slug>); projects: {projects}")
    uvicorn.run(create_app(Service(projects), secrets.token_hex(16)), host="127.0.0.1", port=API_PORT)


if __name__ == "__main__":
    main()
