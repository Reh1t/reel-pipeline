"""HTTP surface of the studio API, with the pages where a person reviews and approves a storyboard.

    python -m studio_api.app        # http://127.0.0.1:4318: /review/<slug>/ and /approve/<slug>

Routes map 1:1 to studio_api.service. A person's writes (approve, and saves from the review page) need the
per-run token that only these pages carry, from their own origin, as JSON.
A request without it is treated as an agent, and the store refuses (and logs) an agent's approve (an agent
approves only through approve_delegated, under a person's grant: studio_api.delegation).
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
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from pydantic import BaseModel, JsonValue

from studio_api.models import Approval, BuildRun, Storyboard
from studio_api.plan import load_plan, plan_problems
from studio_api.service import (
    API_PORT,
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
    Stage,
    StoryboardView,
    StudioError,
    projects_dir,
    studio_error,
)  # fmt: skip
from studio_api.store import Actor, IllegalTransition, Refused


class EditBody(BaseModel):
    changes: dict[str, JsonValue]


class BuildBody(BaseModel):
    idempotency_key: str  # the same key again returns the same run


class SaveBody(BaseModel):
    storyboard: dict[str, JsonValue]
    hash: str  # the storyboard the page showed; the save is refused if it changed since


class PlanEditBody(BaseModel):
    ops: list[dict[str, JsonValue]]  # studio_api/schema/plan_ops.v1.json
    hash: str  # the plan the caller read; the edit is refused if it changed since


class ComposeBody(BaseModel):
    scene: int | None = None  # 1-based; None: every scene that still needs on-screen content


class ReviseBody(BaseModel):
    notes: str
    catalog_only: bool = False  # redraft with scenes from the catalog only


class ApproveBody(BaseModel):
    hash: str  # the storyboard the person saw; approval is refused if it changed since
    notes: str = ""


def _items(xs: list[Any]) -> str:
    return "".join(f"<li>{html.escape(str(x))}</li>" for x in xs) or "<li>none</li>"


def create_app(service: Service, token: str, port: int = API_PORT) -> FastAPI:
    app = FastAPI(title="NollaFrame studio API")
    hosts = {f"127.0.0.1:{port}", f"localhost:{port}"}
    # DNS rebinding: a page whose name resolves to 127.0.0.1 sends its own Host; refuse it on every route.
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])

    def from_approve_page(request: Request) -> bool:
        h = request.headers
        origin = h.get("origin")
        return (
            h.get("host") in hosts
            and (origin is None or origin in {f"http://{x}" for x in hosts})
            and h.get("content-type", "").split(";")[0].strip() == "application/json"
            and secrets.compare_digest(h.get("x-review-token", ""), token)
        )

    def same_site(request: Request) -> None:
        """Page writes start real work: refuse a browser request from another site (agents send no Origin)."""
        origin = request.headers.get("origin")
        if origin is not None and origin not in {f"http://{x}" for x in hosts}:
            raise StudioError("FORBIDDEN", 403, "cross-site request")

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
        same_site(request)
        return service.edit_scene(slug, scene_id, body.changes, actor_of(request), "http")

    @app.post("/api/projects/{slug}/storyboard")
    def save_storyboard(slug: str, body: SaveBody, request: Request) -> EditResult:
        same_site(request)
        return service.save_storyboard(slug, body.storyboard, body.hash, actor_of(request), "http")

    @app.get("/api/projects/{slug}/plan")
    def get_plan(slug: str) -> PlanView:
        return service.get_plan(slug)

    @app.post("/api/projects/{slug}/plan")
    def edit_plan(slug: str, body: PlanEditBody, request: Request) -> EditResult:
        same_site(request)
        return service.edit_plan(slug, body.ops, body.hash, actor_of(request), "http")

    @app.post("/api/projects/{slug}/compose")
    def compose(slug: str, body: ComposeBody, request: Request) -> EditResult:
        same_site(request)
        return service.run_stage(slug, "compose", actor_of(request), "http", scene=body.scene)

    @app.post("/api/projects/{slug}/previews")
    def previews(slug: str, request: Request) -> EditResult:
        same_site(request)
        return service.run_stage(slug, "previews", actor_of(request), "http")

    @app.post("/api/projects/{slug}/revise")
    def revise(slug: str, body: ReviseBody, request: Request) -> EditResult:
        same_site(request)
        stage: Stage = "revise-catalog" if body.catalog_only else "revise"
        return service.run_stage(slug, stage, actor_of(request), "http", notes=body.notes)

    @app.get("/review/{slug}/", response_class=HTMLResponse)
    def review_page(slug: str) -> str:
        """The review page, carrying this run's token: its saves are the person's."""
        return service.review_page(slug).replace("__REVIEW_TOKEN__", token)

    @app.get("/review/{slug}/files/{rel:path}")
    def review_file(slug: str, rel: str) -> FileResponse:
        return FileResponse(service.project_file(slug, rel))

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
        noun = "plan" if service.kind(slug) == "plan" else "storyboard"
        if service.is_sheet(slug):  # an image storyboard: the person approves the sheet they see here
            sh = service.get_sheet(slug)
            state, h, must_fix, warnings = sh.state.value, sh.hash, [], []
            blocked = True  # until the script below has seen the picture load
            what = f"""<p>Image storyboard <code>{h}</code> · state <b>{state}</b>.
{html.escape(str(sh.sheet.get("notes", "")))}</p>
<p><img id="sheet" src="{sh.src}" alt="storyboard sheet" style="max-width:100%;border:1px solid #ccc"></p>
<p>The automatic checks below don't run on an image storyboard: look at it yourself.</p>"""
        elif service.kind(slug) == "plan":  # the plan's shots, readably; plan_problems are what must be fixed
            pv = service.get_plan(slug)
            # the writer's notes (a sensitive topic, checks it could not fix) are warnings
            loaded = load_plan(pv.plan)
            verdicts = service.explain_policy(slug).verdicts
            told = {
                k: [f"{v.subject}: {v.detail}" for v in verdicts if v.verdict == k] for k in ("block", "warn")
            }
            state, h, warnings = pv.state.value, pv.hash, [*loaded.open_questions, *told["warn"]]
            must_fix = [*plan_problems(loaded), *told["block"]]
            blocked = bool(must_fix)
            rows = "".join(
                "<tr>"
                + "".join(
                    f"<td>{html.escape(str(x))}</td>"
                    for x in (
                        s.id,
                        s.say,
                        ", ".join(layer.block for layer in s.layers),
                        f"{s.dur_sec} s" if s.dur_sec is not None else f"{s.dur_beats} beats",
                    )
                )
                + "</tr>"
                for s in load_plan(pv.plan).shots
            )
            what = f"""<p>Plan <code>{h}</code> · state <b>{state}</b>.</p>
<table border="1" cellpadding="4" style="border-collapse:collapse">
<tr><th>shot</th><th>say</th><th>blocks</th><th>length</th></tr>{rows}</table>
<p>Its numbers are checked against the brief and the research. Read every other claim yourself.</p>"""
        else:
            sb = service.get_storyboard(slug)
            c = service.check(slug)
            state, h, must_fix, warnings = sb.state.value, sb.hash, c.errors + c.blockers, c.warnings
            blocked = bool(must_fix)
            n_scenes = len(Storyboard.model_validate(sb.storyboard).scenes)
            what = f"""<p>Storyboard <code>{h}</code> · state <b>{state}</b> · {n_scenes} scenes.
Review it on the review page first; approving lets the build start.</p>"""
        return f"""<!doctype html><meta charset="utf-8"><title>Approve {html.escape(slug)}</title>
<style>body{{font:15px/1.5 system-ui;max-width:720px;margin:40px auto;color:#111}}
button{{font:inherit;padding:8px 18px}} code{{background:#eee;padding:1px 4px}} .muted{{color:#666}}</style>
<h1>Approve {html.escape(slug)}</h1>
{what}
<h2>Must fix ({len(must_fix)})</h2><ul>{_items(must_fix)}</ul>
<h2>Warnings ({len(warnings)})</h2><ul>{_items(warnings)}</ul>
<p><textarea id="notes" rows="3" cols="70" placeholder="Notes (optional)"></textarea></p>
<button id="ok" onclick="approve()" {"disabled" if blocked else ""}>Approve {noun}</button>
<span id="msg"></span>
<p class="muted">A person approves. Agents request approval; one approves only while you have granted a
time-limited delegation (python -m studio_api.delegation).</p>
<script>
const sheet = document.getElementById("sheet");
if (sheet) addEventListener("load", () => {{  // fires once the picture has loaded or failed
  if (sheet.naturalWidth) document.getElementById("ok").disabled = false;
  else document.getElementById("msg").textContent = "The image can't be shown, so it can't be approved.";
}});
async function approve() {{
  const base = {json.dumps(f"/api/projects/{slug}")};
  const headers = {{"Content-Type": "application/json", "X-Review-Token": {json.dumps(token)}}};
  // A draft must be handed in for review first; done here as the person, then approved.
  if ({json.dumps(state)} === "drafting")
    await fetch(base + "/request-approval", {{method: "POST", headers}});
  const notes = document.getElementById("notes").value;
  const body = JSON.stringify({{hash: {json.dumps(h)}, notes}});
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
    pages = "review: /review/<slug>/, approve: /approve/<slug>"
    print(f"Studio API on http://127.0.0.1:{API_PORT} ({pages}); projects: {projects}")
    uvicorn.run(create_app(Service(projects), secrets.token_hex(16)), host="127.0.0.1", port=API_PORT)


if __name__ == "__main__":
    main()
