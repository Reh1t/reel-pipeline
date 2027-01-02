"""The studio's commands and queries: the only place its rules run. HTTP and MCP surfaces call this.

Storyboard checks stay in Node (scripts/studio/check.mjs) so each rule lives in one place; this module adds
what the API needs on top: who did it, the state machine, the audit log, and one writer of approval.json.
"""

from __future__ import annotations

import base64
import json
import math
import os
import re
import subprocess
import time
from collections.abc import Callable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, JsonValue, ValidationError

from studio_api.assets import make_missing_sounds
from studio_api.delegation import active_grant
from studio_api.jobs import Command, Jobs
from studio_api.models import (
    Approval,
    BuildRun,
    ErrorCode,
    Gap,
    ProjectState,
    Sheet,
    Storyboard,
    load,
    sheet_hash,
    storyboard_hash,
    to_json,
    write_text,
)  # fmt: skip
from studio_api.plan import load_plan, plan_problems
from studio_api.plan_ops import PlanConflict, PlanOpError, apply_ops, plan_hash
from studio_api.policy import Verdict, evaluate, load_policy
from studio_api.store import SLUG, Actor, AuditEvent, IllegalTransition, Refused, Store, Surface
from studio_api.trace import Span, TraceSummary, read_spans, summarize

ROOT = Path(__file__).parents[1]
CHECK = ROOT / "scripts" / "studio" / "check.mjs"
STUDIO = ROOT / "scripts" / "studio.mjs"
REVIEW_PAGE = ROOT / "scripts" / "studio" / "review-page.mjs"
STORYBOARD_ASPECTS = (
    "9:16",
    "16:9",
)  # as STORYBOARD_ASPECTS in scripts/studio/formats.mjs; square is plan-only
Stage = Literal["compose", "previews", "revise", "revise-catalog"]
SHEET_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp"}
STAGE_TIMEOUT = 3600  # seconds; a stage marker older than this was left by a crash
Kind = Literal["storyboard", "plan", "sheet"]
KIND_FILES: dict[Kind, str] = {"storyboard": "storyboard.json", "plan": "plan.json", "sheet": "sheet.json"}


def _no_constant(name: str) -> None:
    raise ValueError(f"{name} is not a JSON number")


def _finite(text: str) -> float:
    if not math.isfinite(v := float(text)):  # 1e999 is inf, which the hash cannot encode
        raise ValueError(f"{text} is out of range")
    return v


def _kind_of(folder: Path) -> Kind | None:
    """The first of KIND_FILES the folder holds: a storyboard wins over a plan, a plan over a sheet."""
    return next((k for k, name in KIND_FILES.items() if (folder / name).exists()), None)


def _stage_running(folder: Path) -> bool:
    """A stage holds .stage-running while it rewrites storyboard.json; saves and builds then get STALE."""
    marker = folder / ".stage-running"
    return marker.exists() and time.time() - marker.stat().st_mtime < STAGE_TIMEOUT


API_PORT = 4318  # keep equal to API_PORT in scripts/studio/config.mjs


class StudioError(Refused):
    """An expected failure with a stable code; surfaces turn it into problem JSON or a tool error."""

    def __init__(self, code: ErrorCode, status: int, message: str, detail: JsonValue = None) -> None:
        super().__init__(f"{code}: {message}")
        self.code, self.status, self.message, self.detail = code, status, message, detail


def studio_error(exc: Exception) -> StudioError:
    """Map any failure a command can raise to one StudioError."""
    if isinstance(exc, StudioError):
        return exc
    if isinstance(exc, IllegalTransition):
        forbidden = " may not " in exc.event.reason
        if forbidden:
            return StudioError("FORBIDDEN", 403, exc.event.reason)
        return StudioError("ILLEGAL_TRANSITION", 409, exc.event.reason)
    if isinstance(exc, ValueError):  # a bad slug from the store
        return StudioError("INVALID", 400, str(exc))
    raise exc


class Unsourced(BaseModel):
    scene: int
    text: str


class WordCount(BaseModel):
    scene: int
    n: int


class CheckResult(BaseModel):
    """What scripts/studio/check.mjs prints; validated so a change on the Node side fails loudly here."""

    errors: list[str]
    warnings: list[str]
    gaps: list[Gap]
    unsourced: list[Unsourced]
    blockers: list[str]
    est_sec: float  # estimated narration length
    words: list[WordCount]  # spoken words per scene


def _approved_hash(approval: Path) -> str | None:
    return load(Approval, approval).hash if approval.exists() else None


def _inside(folder: Path, rel: str) -> Path:
    folder = folder.resolve()
    f = (folder / rel).resolve()
    if not f.is_relative_to(folder) or not f.is_file():
        raise StudioError("NOT_FOUND", 404, f"no file {rel!r} in {folder.name!r}")
    return f


def projects_dir() -> Path:
    """Where projects live: STUDIO_PROJECTS_DIR, else out/projects (the same rule as scripts/studio)."""
    return Path(os.environ.get("STUDIO_PROJECTS_DIR") or ROOT / "out" / "projects")


def approve_url(slug: str) -> str:
    return f"http://127.0.0.1:{API_PORT}/approve/{slug}"


def _write_json(path: Path, data: Any) -> None:
    write_text(path, json.dumps(data, indent=2, ensure_ascii=False) + "\n")


# What each command and query returns: the HTTP API and the MCP tools publish these as their schemas.


class ProjectSummary(BaseModel):
    slug: str
    kind: Kind  # a sheet is only reviewed: no get_storyboard, no build; a plan is read with get_plan
    state: ProjectState


class StoryboardView(BaseModel):
    slug: str
    state: ProjectState
    hash: str
    storyboard: dict[str, JsonValue]  # the file as written: a model would add unset keys and change its hash


class SheetView(BaseModel):
    slug: str
    state: ProjectState
    hash: str
    sheet: dict[str, JsonValue]
    src: str  # the image as a data: URI, from the read that gave `hash`: what is shown is what is approved


class PlanView(BaseModel):
    slug: str
    state: ProjectState
    hash: str
    plan: dict[str, JsonValue]  # the file as written: what plan_hash covers
    warnings: list[str]  # what the writer could not settle or wants a person to look at (openQuestions)


class AuditLog(BaseModel):
    events: list[AuditEvent]
    chain_ok: bool


class EditResult(BaseModel):
    state: ProjectState
    hash: str


class ApprovalRequest(BaseModel):
    state: ProjectState
    approve_url: str


class BuildStatus(BaseModel):
    state: ProjectState
    run: BuildRun | None


class RunTrace(BaseModel):
    run_id: str
    spans: list[Span]
    bad_lines: int
    summary: TraceSummary


class PolicyReport(BaseModel):
    policy_version: int
    verdicts: list[Verdict]


class QaReport(BaseModel):
    report: str


class Service:
    def __init__(
        self,
        projects_dir: Path,
        node: str = "node",
        build_command: Command | None = None,
        timeout: float = 3 * 3600,
        policy_path: Path = ROOT / "policy.yaml",
    ) -> None:
        self.root = projects_dir.resolve()  # Node runs from the repo root, so pass it an absolute path
        self.store = Store(self.root)
        self.node = node
        build = build_command or (lambda slug: [node, str(STUDIO), "build", slug])
        self.jobs = Jobs(self.store, build, timeout)
        self.policy_path = policy_path

    def _judge(self, slug: str, sb: Storyboard) -> tuple[int, list[Verdict]]:
        """The policy's verdicts on a storyboard. policy.yaml is read each call: edits apply at once."""
        policy = load_policy(self.policy_path)
        project = self._storyboard_path(slug).parent / "project.json"
        brand = str(json.loads(project.read_text("utf8")).get("brand", "")) if project.exists() else ""
        check = self._run_check(slug, to_json(sb), renderable=False)
        return policy.policy_version, evaluate(policy, sb, brand, check)

    def _enforce(
        self, slug: str, sb: Storyboard, payload: dict[str, JsonValue], scene: int | None = None
    ) -> None:
        """Log every warning and block on the event (with the policy version), then refuse on a block.
        With `scene`, only that scene and whole-storyboard rules count (an edit answers for its own scene)."""
        version, verdicts = self._judge(slug, sb)
        noted = [v for v in verdicts if v.verdict != "pass" and (scene is None or v.scene in (None, scene))]
        payload["policy"] = {"version": version, "verdicts": [v.model_dump() for v in noted]}
        blocks = [v for v in noted if v.verdict == "block"]
        if blocks:
            unsourced = all(v.rule_id == "claims.must_cite_research" for v in blocks)
            code: ErrorCode = "UNSOURCED_CLAIM" if unsourced else "POLICY_BLOCK"
            msg = "; ".join(f"{v.subject}: {v.detail} ({v.rule_id})" for v in blocks)
            raise StudioError(code, 422, msg, [v.model_dump() for v in blocks])

    def _folder(self, slug: str) -> Path:
        folder = self.store.events_path(slug).parent  # events_path validates the slug
        if _kind_of(folder) is None:
            raise StudioError("NOT_FOUND", 404, f"no storyboard for project {slug!r}")
        return folder

    def kind(self, slug: str) -> Kind:
        kind = _kind_of(self._folder(slug))
        assert kind is not None  # _folder refused a folder without one
        return kind

    def is_sheet(self, slug: str) -> bool:
        """An image storyboard (sheet.json, #184): approved like a storyboard; nothing to check or build."""
        return self.kind(slug) == "sheet"

    def _plan(self, slug: str) -> tuple[dict[str, Any], str]:
        """plan.json as written and its hash; refused unless it validates as a plan."""
        path = self._folder(slug) / "plan.json"
        try:
            data = json.loads(path.read_text("utf8"), parse_constant=_no_constant, parse_float=_finite)
            load_plan(data)
        except (OSError, ValueError) as e:  # ValidationError is a ValueError
            raise StudioError("INVALID", 400, f"{slug}/plan.json is not a valid plan", str(e)[-2000:]) from e
        return data, plan_hash(data)

    def _sheet(self, slug: str) -> tuple[Sheet, str, bytes]:
        folder = self._folder(slug)
        sheet = load(Sheet, folder / "sheet.json")
        if Path(sheet.image).suffix.lower() not in SHEET_TYPES:
            raise StudioError("INVALID", 400, f"the sheet image must be one of {', '.join(SHEET_TYPES)}")
        image = _inside(folder, sheet.image).read_bytes()
        return sheet, sheet_hash(sheet, image), image

    def _current_hash(self, slug: str) -> str | None:
        """None for a sheet or plan that can't be read: no approval covers it."""
        kind = self.kind(slug)
        if kind != "storyboard":
            try:
                return self._sheet(slug)[1] if kind == "sheet" else self._plan(slug)[1]
            except (StudioError, OSError, ValueError):
                return None
        return storyboard_hash(load(Storyboard, self._storyboard_path(slug)))

    def _storyboard_path(self, slug: str) -> Path:
        path = self.store.events_path(slug).parent / "storyboard.json"  # events_path validates the slug
        if not path.exists() and path.with_name("plan.json").exists():
            raise StudioError(
                "INVALID", 400, f"{slug!r} is a plan project: it has no storyboard (see get_plan)"
            )
        if not path.exists():
            raise StudioError("NOT_FOUND", 404, f"no storyboard for project {slug!r}")
        return path

    def _run_check(self, slug: str, data: dict[str, Any], renderable: bool) -> CheckResult:
        r = subprocess.run(
            [self.node, str(CHECK), slug, *(["--renderable"] if renderable else [])],
            input=json.dumps(data),
            capture_output=True,
            text=True,
            encoding="utf8",
            env={**os.environ, "STUDIO_PROJECTS_DIR": str(self.root)},
            cwd=ROOT,
            timeout=300,
        )
        if r.returncode:
            raise StudioError("CHECK_CRASHED", 500, "the storyboard check crashed", r.stderr[-2000:])
        return CheckResult.model_validate_json(r.stdout)

    def _sync(self, slug: str) -> None:
        """storyboard.json can still change outside the API (a CLI stage, a hand edit): if that changed an
        approved storyboard, log it and send it back to review, so "approved" never covers unseen content."""
        if self.store.state(slug) != ProjectState.APPROVED:
            return
        approval = self._folder(slug) / "approval.json"
        approved = _approved_hash(approval)
        current = self._current_hash(slug)
        if current is not None and approved == current:
            return

        def still_stale() -> None:  # re-read under the lock: a re-approval may have landed in between
            now = self._current_hash(slug)
            if now is not None and _approved_hash(approval) == now:
                raise Refused("the approval is current again")

        payload: dict[str, JsonValue] = {"source": "the storyboard changed outside the API", "hash": current}
        self.store.apply(slug, "edit_storyboard", "system", "cli", payload, effect=still_stale)

    # queries

    def list_projects(self) -> list[ProjectSummary]:
        if not self.root.exists():
            return []
        return [
            ProjectSummary(slug=d.name, kind=kind, state=self.store.state(d.name))
            for d in sorted(self.root.iterdir())
            if SLUG.fullmatch(d.name) and (kind := _kind_of(d)) is not None
        ]

    def get_storyboard(self, slug: str) -> StoryboardView:
        self._sync(slug)
        sb = load(Storyboard, self._storyboard_path(slug))
        state = self.store.state(slug)
        return StoryboardView(slug=slug, state=state, hash=storyboard_hash(sb), storyboard=to_json(sb))

    def get_sheet(self, slug: str) -> SheetView:
        if not self.is_sheet(slug):
            raise StudioError("NOT_FOUND", 404, f"project {slug!r} is not an image storyboard")
        self._sync(slug)
        sheet, h, image = self._sheet(slug)
        src = (
            f"data:{SHEET_TYPES[Path(sheet.image).suffix.lower()]};base64,{base64.b64encode(image).decode()}"
        )
        return SheetView(slug=slug, state=self.store.state(slug), hash=h, sheet=to_json(sheet), src=src)

    def get_plan(self, slug: str) -> PlanView:
        if self.kind(slug) != "plan":
            raise StudioError("NOT_FOUND", 404, f"project {slug!r} is not a plan project")
        self._sync(slug)
        data, h = self._plan(slug)
        notes = load_plan(data).open_questions
        return PlanView(slug=slug, state=self.store.state(slug), hash=h, plan=data, warnings=notes)

    def check(self, slug: str, renderable: bool = True) -> CheckResult:
        """Everything that blocks approval (errors, blockers) and what only warns. renderable=False skips the
        render checks (on-screen content composed and valid), e.g. to judge only the writing."""
        sb = load(Storyboard, self._storyboard_path(slug))
        return self._run_check(slug, to_json(sb), renderable=renderable)

    def get_events(self, slug: str) -> AuditLog:
        events = self.store.events(slug)
        try:
            self.store.verify_chain(slug)
            chain_ok = True
        except Exception:
            chain_ok = False
        return AuditLog(events=events, chain_ok=chain_ok)

    # commands

    def edit_scene(
        self, slug: str, scene_id: int, changes: dict[str, JsonValue], actor: Actor, surface: Surface
    ) -> EditResult:
        """Change fields of one scene. A spoken number the research doesn't contain is refused."""
        payload: dict[str, JsonValue] = {"scene": scene_id, "changes": changes}

        def change(data: dict[str, Any]) -> None:
            scene = next((s for s in data["scenes"] if s["id"] == scene_id), None)
            if scene is None:
                raise StudioError("NOT_FOUND", 404, f"no scene {scene_id} in {slug!r}")
            if "id" in changes:
                raise StudioError("INVALID", 400, "a scene's id can't be changed")
            payload["before"] = {k: scene.get(k) for k in changes}  # the log keeps what an edit replaced
            scene.update(changes)

        return self._save(slug, payload, change, actor, surface, scene=scene_id)

    def save_storyboard(
        self, slug: str, storyboard: dict[str, JsonValue], seen_hash: str, actor: Actor, surface: Surface
    ) -> EditResult:
        """Replace the whole storyboard (the review page's Save), with the same checks as edit_scene.
        Refused if it changed since `seen_hash` was read, so a stale page never overwrites newer work."""

        def change(data: dict[str, Any]) -> None:
            data.clear()
            data.update(storyboard)

        return self._save(slug, {"replaced": seen_hash}, change, actor, surface, seen=seen_hash)

    def edit_plan(
        self, slug: str, ops: list[dict[str, JsonValue]], seen_hash: str, actor: Actor, surface: Surface
    ) -> EditResult:
        """Apply plan_ops to plan.json, all or nothing; refused (STALE) if it changed since `seen_hash`.
        Logged like a storyboard edit: after review it voids the approval, so an edit that changes nothing is
        refused (INVALID)."""
        if self.kind(slug) != "plan":
            raise StudioError("NOT_FOUND", 404, f"project {slug!r} is not a plan project")
        self._sync(slug)
        payload: dict[str, JsonValue] = {"ops": list[JsonValue](ops), "replaced": seen_hash}
        done: dict[str, str] = {}

        def effect() -> object:
            plan = self._plan(slug)[0]
            try:
                new = apply_ops(plan, ops, seen_hash)
                same = apply_ops(plan, [], seen_hash)  # as an edit saves it: only its form may differ
            except PlanConflict as e:
                raise StudioError("STALE", 409, str(e)) from e
            except PlanOpError as e:
                raise StudioError("INVALID", 400, str(e)) from e
            done["hash"] = plan_hash(new)
            if done["hash"] == plan_hash(same):
                raise StudioError("INVALID", 400, "the edit changes nothing")
            return lambda: _write_json(self._folder(slug) / "plan.json", new)

        command = "edit_draft" if self.store.state(slug) == ProjectState.DRAFTING else "edit_storyboard"
        self.store.apply(slug, command, actor, surface, payload, effect=effect)
        return EditResult(state=self.store.state(slug), hash=done["hash"])

    def _save(
        self,
        slug: str,
        payload: dict[str, JsonValue],
        change: Callable[[dict[str, Any]], None],
        actor: Actor,
        surface: Surface,
        scene: int | None = None,
        seen: str | None = None,
    ) -> EditResult:
        """Apply `change` to the storyboard: validated, policy-checked, written under the lock and logged."""
        path = self._storyboard_path(slug)
        self._sync(slug)
        drafting = self.store.state(slug) == ProjectState.DRAFTING
        done: dict[str, str] = {}

        def effect() -> object:
            snapshot = path.read_bytes()
            current = Storyboard.model_validate_json(snapshot)
            if _stage_running(path.parent):
                raise StudioError("STALE", 409, "a stage is rewriting the storyboard; retry when it finishes")
            if seen is not None and storyboard_hash(current) != seen:
                raise StudioError("STALE", 409, "the storyboard changed since the page was opened; reload it")
            data = to_json(current)
            change(data)
            try:
                sb = Storyboard.model_validate(data)
            except ValidationError as exc:
                raise StudioError("INVALID", 400, "the edited storyboard isn't valid", str(exc)) from exc
            self._enforce(slug, sb, payload, scene=scene)
            # Stages (compose, revise) write storyboard.json without the store lock; refuse rather than
            # overwrite a write made during the check. A few ms remain between this read and the write.
            if path.read_bytes() != snapshot:
                raise StudioError("STALE", 409, "storyboard.json changed while checking the edit; retry")
            done["hash"] = storyboard_hash(sb)
            return lambda: _write_json(path, to_json(sb))

        command = "edit_draft" if drafting else "edit_storyboard"  # an edit after review voids the approval
        self.store.apply(slug, command, actor, surface, payload, effect=effect)
        return EditResult(state=self.store.state(slug), hash=done["hash"])

    def run_stage(
        self,
        slug: str,
        stage: Stage,
        actor: Actor,
        surface: Surface,
        scene: int | None = None,
        notes: str = "",
    ) -> EditResult:
        """Run a Node studio stage (compose, previews, revise) and log the storyboard it leaves behind.

        The stage can take minutes, longer than the store lock waits, so it holds a marker instead: while it
        runs, saves, builds and other stages on this project are refused (STALE), so none is overwritten.
        """
        path = self._storyboard_path(slug)
        self._sync(slug)
        if self.store.state(slug) == ProjectState.BUILDING:
            raise StudioError("ILLEGAL_TRANSITION", 409, f"cannot {stage} while a build is running")
        marker = path.parent / ".stage-running"
        with self.store.lock(slug):  # saves check the marker under the same lock: none lands mid-stage
            if _stage_running(path.parent):
                raise StudioError(
                    "STALE", 409, "another stage is running on this project; retry when it ends"
                )
            marker.write_text(stage, "utf8")
        try:
            return self._stage(slug, stage, path, actor, surface, scene, notes)
        finally:
            marker.unlink(missing_ok=True)

    def _stage(
        self,
        slug: str,
        stage: Stage,
        path: Path,
        actor: Actor,
        surface: Surface,
        scene: int | None,
        notes: str,
    ) -> EditResult:
        if stage.startswith("revise"):  # draft --revise reads the notes from feedback.json
            _write_json(path.parent / "feedback.json", {"at": datetime.now(UTC).isoformat(), "notes": notes})
        args = {
            "compose": ["compose", slug, *(["--scene", str(scene)] if scene else [])],
            "previews": ["preview", slug],
            "revise": ["draft", slug, "--revise"],
            "revise-catalog": ["draft", slug, "--revise", "--catalog-only"],
        }[stage]
        before = path.read_bytes()
        r = self._node(args)
        failed = StudioError("STAGE_FAILED", 500, f"{stage} failed", (r.stdout + r.stderr)[-2000:])
        try:
            sb_hash = storyboard_hash(load(Storyboard, path))
        except ValueError as e:
            if r.returncode:  # the stage's own error says more than what it left half-done
                raise failed from None
            raise StudioError(
                "STAGE_FAILED", 500, f"{stage} left a storyboard that does not validate", str(e)[-2000:]
            ) from None
        if path.read_bytes() != before:  # log what the stage wrote, even if it failed after writing
            drafting = self.store.state(slug) == ProjectState.DRAFTING
            command = "edit_draft" if drafting else "edit_storyboard"
            self.store.apply(slug, command, actor, surface, {"stage": stage.split("-")[0], "hash": sb_hash})
        if r.returncode:
            raise failed
        return EditResult(state=self.store.state(slug), hash=sb_hash)

    def _node(self, args: list[str]) -> subprocess.CompletedProcess[str]:
        """Run a Node studio command on this service's projects."""
        try:
            return subprocess.run(
                [self.node, str(STUDIO), *args],
                capture_output=True,
                text=True,
                encoding="utf8",
                env={**os.environ, "STUDIO_PROJECTS_DIR": str(self.root)},
                cwd=ROOT,
                timeout=STAGE_TIMEOUT,
            )
        except subprocess.TimeoutExpired:
            raise StudioError("TIMEOUT", 504, f"{args[0]} ran over {STAGE_TIMEOUT // 60} minutes") from None

    def create_project(
        self,
        product_url: str,
        info: str,
        idea: str,
        actor: Actor,
        surface: Surface,
        name: str = "",
        seconds: int | None = None,
        aspect: str | None = None,
    ) -> ProjectSummary:
        """Make an empty project (no model runs): the product's page and/or facts, the idea and the format."""
        product_url = re.sub(r"^https?://", lambda m: m[0].lower(), product_url.strip(), flags=re.IGNORECASE)
        if product_url and not re.fullmatch(r"https?://\S+", product_url, re.IGNORECASE):
            raise StudioError("INVALID", 400, "product_url must start with http:// or https://")
        if not (product_url or info.strip()):
            raise StudioError("INVALID", 400, "give product_url or info (the product's facts)")
        # the CLI reads a value starting with "--" as a flag; a leading space keeps it text ("--- Pricing")
        info, idea = (" " + v if v.startswith("--") else v for v in (info, idea))
        if name and not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", name):
            raise StudioError("INVALID", 400, "name must be lowercase letters, digits and dashes")
        if aspect == "1:1":
            raise StudioError(
                "INVALID", 400, "square (1:1) is only for plan videos; storyboard videos are 9:16 or 16:9"
            )
        if aspect is not None and aspect not in STORYBOARD_ASPECTS:
            raise StudioError("INVALID", 400, "aspect must be 9:16 or 16:9")
        if seconds is not None and not 6 <= seconds <= 180:
            raise StudioError("INVALID", 400, "seconds must be from 6 to 180")
        args = ["new", "--product", product_url, "--info", info, "--idea", idea]
        args += [*(["--name", name] if name else []), *(["--seconds", str(seconds)] if seconds else [])]
        args += ["--aspect", aspect] if aspect else []
        r = self._node(args)
        made = re.search(r'Created project "([^"]+)"', r.stdout)
        if r.returncode or not made:
            raise StudioError("INVALID", 400, "the project was not created", (r.stdout + r.stderr)[-2000:])
        slug = made[1]
        self.store.apply(slug, "edit_draft", actor, surface, {"stage": "create"})
        return ProjectSummary(slug=slug, kind="storyboard", state=self.store.state(slug))

    def draft(self, slug: str, actor: Actor, surface: Surface, look: str = "") -> EditResult:
        """Research the product and write the first storyboard with the local model (minutes on a laptop GPU).
        Once a storyboard exists, change it with edit_scene or a revision instead."""
        folder = self.store.events_path(slug).parent  # events_path validates the slug
        path = folder / "storyboard.json"
        if not (folder / "project.json").exists():
            raise StudioError("NOT_FOUND", 404, f"no project {slug!r}")
        if look and not SLUG.fullmatch(look):
            raise StudioError("INVALID", 400, "look must be a look's name, e.g. metaphor or game")
        marker = folder / ".stage-running"
        with self.store.lock(slug):
            if path.exists():
                try:
                    load(Storyboard, path)
                except ValueError:
                    raise StudioError(
                        "INVALID", 400, f"{path} does not validate: fix it, or move it away and draft again"
                    ) from None
                raise StudioError("INVALID", 400, "this project already has a storyboard: edit it instead")
            if _stage_running(folder):
                raise StudioError(
                    "STALE", 409, "another stage is running on this project; retry when it ends"
                )
            marker.write_text("draft", "utf8")
        failed: StudioError | None = None
        sb_hash: str | None = None
        try:
            r = self._node(["research", slug])
            if r.returncode:
                failed = StudioError("STAGE_FAILED", 500, "research failed", (r.stdout + r.stderr)[-2000:])
            else:
                self._node(["brand", slug, "--once"])  # as start does: a kit that exists is kept
                marker.touch()  # each stage gets its own STAGE_TIMEOUT before the marker looks stale
                r = self._node(["draft", slug, *(["--look", look] if look else [])])
                if r.returncode:
                    failed = StudioError("STAGE_FAILED", 500, "draft failed", (r.stdout + r.stderr)[-2000:])
            # a storyboard the draft wrote is on the record, even if a step failed or it does not validate
            if path.exists():
                try:
                    sb_hash = storyboard_hash(load(Storyboard, path))
                except ValueError as e:
                    self.store.apply(slug, "edit_draft", actor, surface, {"stage": "draft", "hash": None})
                    failed = failed or StudioError(
                        "STAGE_FAILED", 500, "draft left a storyboard that does not validate", str(e)[-2000:]
                    )
        finally:
            marker.unlink(missing_ok=True)
        if sb_hash:
            self.store.apply(slug, "edit_draft", actor, surface, {"stage": "draft", "hash": sb_hash})
        if failed or not sb_hash:
            raise failed or StudioError("STAGE_FAILED", 500, "draft wrote no storyboard")
        return EditResult(state=self.store.state(slug), hash=sb_hash)

    def project_file(self, slug: str, rel: str) -> Path:
        """A file inside the project folder (stills, research shots); anything outside it is not found."""
        return _inside(self._storyboard_path(slug).parent, rel)

    def review_page(self, slug: str) -> str:
        """The review page's HTML, rendered by the Node studio (one renderer); the token is a placeholder."""
        self._storyboard_path(slug)  # a known project with a storyboard
        r = subprocess.run(
            [self.node, str(REVIEW_PAGE), slug],
            capture_output=True,
            text=True,
            encoding="utf8",
            env={**os.environ, "STUDIO_PROJECTS_DIR": str(self.root)},
            cwd=ROOT,
            timeout=300,
        )
        if r.returncode:
            raise StudioError("STAGE_FAILED", 500, "the review page failed to render", r.stderr[-2000:])
        return r.stdout

    def request_approval(self, slug: str, actor: Actor, surface: Surface) -> ApprovalRequest:
        """Hand the storyboard to a person. Only they can approve, on the page at approve_url."""
        if self.is_sheet(slug):  # a sheet has no narration for the policy to judge
            self._sync(slug)
            self._sheet(slug)
            skipped: dict[str, JsonValue] = {"policy_skipped": "image storyboard"}
            self.store.apply(slug, "submit_for_review", actor, surface, skipped)
            return ApprovalRequest(state=self.store.state(slug), approve_url=approve_url(slug))
        if self.kind(slug) == "plan":
            self._sync(slug)
            # code-made library sounds are made here, not left for the person to find on the page; before the
            # project lock, which times out after 30 s while sfx.py may run for minutes
            if self.store.state(slug) == ProjectState.DRAFTING:  # the one state it can be handed in from
                make_missing_sounds(load_plan(self._plan(slug)[0]))

            def renderable() -> None:
                problems: list[JsonValue] = [*plan_problems(load_plan(self._plan(slug)[0]))]
                if problems:
                    raise StudioError("CHECKS_FAILED", 409, f"fix {len(problems)} problem(s) first", problems)

            # shortcut: the policy judges storyboards only; a plan's say lines are not policy-checked yet
            plan_payload: dict[str, JsonValue] = {"policy_skipped": "plan"}
            self.store.apply(slug, "submit_for_review", actor, surface, plan_payload, effect=renderable)
            return ApprovalRequest(state=self.store.state(slug), approve_url=approve_url(slug))
        path = self._storyboard_path(slug)
        self._sync(slug)
        payload: dict[str, JsonValue] = {}
        effect = lambda: self._enforce(slug, load(Storyboard, path), payload)  # noqa: E731
        self.store.apply(slug, "submit_for_review", actor, surface, payload, effect=effect)
        return ApprovalRequest(state=self.store.state(slug), approve_url=approve_url(slug))

    def approve(
        self, slug: str, seen_hash: str, notes: str, actor: Actor, surface: Surface, command: str = "approve"
    ) -> Approval:
        """Approve the storyboard the person saw (`seen_hash`); refused if it changed since.

        The store refuses anyone but a human (for approve_delegated, an agent) before this runs; a delegated
        approve also needs an active grant. Then approval.json is written.
        """
        if self.is_sheet(slug):
            if command == "approve_delegated":  # refused inside the store, so the refusal is on the record

                def person_only() -> None:
                    raise StudioError("FORBIDDEN", 403, "an image sheet is approved by a person only")

                self.store.apply(slug, command, actor, surface, {"hash": seen_hash}, effect=person_only)
            return self._approve_sheet(slug, seen_hash, notes, actor, surface)
        if self.kind(slug) == "plan":
            return self._approve_plan(slug, seen_hash, notes, actor, surface, command)
        path = self._storyboard_path(slug)
        self._sync(slug)
        written: list[Approval] = []
        payload: dict[str, JsonValue] = {"notes": notes, "hash": seen_hash}

        def effect() -> object:
            self._delegated(command, payload)
            sb = load(Storyboard, path)
            if storyboard_hash(sb) != seen_hash:
                raise StudioError("STALE", 409, "the storyboard changed since the page was opened; reload it")
            c = self._run_check(slug, to_json(sb), renderable=True)
            problems: list[JsonValue] = [*c.errors, *c.blockers]
            if problems:
                raise StudioError("CHECKS_FAILED", 409, f"fix {len(problems)} problem(s) first", problems)
            approval = Approval(
                approved_at=datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z"),
                hash=storyboard_hash(sb),
                notes=notes,
                warnings=len(c.warnings),
                gaps=c.gaps,
                approved_by="agent" if command == "approve_delegated" else "human",
            )
            written.append(approval)
            return lambda: _write_json(path.parent / "approval.json", to_json(approval))

        self.store.apply(slug, command, actor, surface, payload, effect=effect)
        return written[0]

    def _delegated(self, command: str, payload: dict[str, JsonValue]) -> None:
        """An agent's approve needs a live grant, recorded on its event."""
        if command != "approve_delegated":
            return
        grant = active_grant(self.root)
        if grant is None:
            raise StudioError("FORBIDDEN", 403, "no active delegation: a person approves on the approve page")
        payload["delegation"] = grant

    def _approve_plan(
        self, slug: str, seen_hash: str, notes: str, actor: Actor, surface: Surface, command: str
    ) -> Approval:
        self._sync(slug)
        written: list[Approval] = []
        payload: dict[str, JsonValue] = {"notes": notes, "hash": seen_hash}

        def effect() -> object:
            self._delegated(command, payload)
            data, h = self._plan(slug)
            if h != seen_hash:
                raise StudioError("STALE", 409, "the plan changed since the page was opened; reload it")
            plan = load_plan(data)
            if command == "approve_delegated" and plan.sensitive:
                raise StudioError(
                    "FORBIDDEN", 403, "a plan on a sensitive topic is approved by a person only"
                )
            problems: list[JsonValue] = [*plan_problems(load_plan(data))]
            if problems:
                raise StudioError("CHECKS_FAILED", 409, f"fix {len(problems)} problem(s) first", problems)
            now = datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")
            by: Literal["human", "agent"] = "agent" if command == "approve_delegated" else "human"
            approval = Approval(
                approved_at=now, hash=h, notes=notes, warnings=len(plan.open_questions), gaps=[],
                approved_by=by,
            )  # fmt: skip
            written.append(approval)
            return lambda: _write_json(self._folder(slug) / "approval.json", to_json(approval))

        self.store.apply(slug, command, actor, surface, payload, effect=effect)
        return written[0]

    def _approve_sheet(
        self, slug: str, seen_hash: str, notes: str, actor: Actor, surface: Surface
    ) -> Approval:
        self._sync(slug)
        written: list[Approval] = []

        def effect() -> object:
            h = self._sheet(slug)[1]
            if h != seen_hash:
                raise StudioError("STALE", 409, "the sheet changed since the page was opened; reload it")
            now = datetime.now(UTC).isoformat(timespec="milliseconds").replace("+00:00", "Z")
            approval = Approval(
                approved_at=now, hash=h, notes=notes, warnings=0, gaps=[], approved_by="human"
            )
            written.append(approval)
            return lambda: _write_json(self._folder(slug) / "approval.json", to_json(approval))

        payload: dict[str, JsonValue] = {"notes": notes, "hash": seen_hash}
        self.store.apply(slug, "approve", actor, surface, payload, effect=effect)
        return written[0]

    # builds

    def start_build(self, slug: str, key: str, actor: Actor, surface: Surface) -> BuildRun:
        """Build the approved storyboard or plan. The same `key` again returns its run, not a second build."""
        if self.is_sheet(slug):
            raise StudioError("INVALID", 400, "an image storyboard has nothing to build")
        self._sync(slug)
        return self.jobs.start(slug, key, actor, surface, lambda payload: self.check_buildable(slug, payload))

    def check_buildable(self, slug: str, payload: dict[str, JsonValue]) -> None:
        """Refuse a build of anything but the storyboard a person approved. Runs under the project lock
        (as start_build's effect), so no edit slips in. approval.json alone is not proof: any process can
        write it, so the hash must also be the one in the log's last accepted approve: a person's, or an
        agent's under a delegation (approve_delegated)."""
        folder = self._folder(slug)
        approval = folder / "approval.json"
        sb = None if self.kind(slug) == "plan" else load(Storyboard, self._storyboard_path(slug))
        current = self._plan(slug)[1] if sb is None else storyboard_hash(sb)
        # _read: this runs under the store lock already (events() would wait on it)
        approves = [
            e for e in self.store._read(slug) if e.command in ("approve", "approve_delegated") and e.accepted
        ]
        logged = approves[-1].payload.get("hash") if approves else None
        what = "storyboard" if sb is not None else "plan"
        if not approval.exists() or load(Approval, approval).hash != current or logged != current:
            raise StudioError("NOT_APPROVED", 409, f"approve the current {what} first", approve_url(slug))
        if _stage_running(folder):
            raise StudioError("STALE", 409, f"a stage is rewriting the {what}; build when it finishes")
        if sb is not None:  # shortcut: the policy judges storyboards only (as at a plan's request_approval)
            self._enforce(slug, sb, payload)  # the policy may have changed since the approval

    def get_build_status(self, slug: str, run_id: str | None = None) -> BuildStatus:
        """The project's state and one run (the latest if no run_id): stages so far, result, last output."""
        runs = self.jobs.runs(slug)
        run = self.jobs.get(slug, run_id) if run_id else (runs[-1] if runs else None)
        if run_id and run is None:
            raise StudioError("NOT_FOUND", 404, f"no build {run_id!r} in {slug!r}")
        return BuildStatus(state=self.store.state(slug), run=run)

    def cancel_build(self, slug: str, run_id: str, actor: Actor, surface: Surface) -> BuildStatus:
        self.jobs.cancel(slug, run_id, actor, surface)
        return self.get_build_status(slug, run_id)

    def get_run_trace(self, slug: str, run_id: str) -> RunTrace:
        """A build's steps with their time and tokens, totals per stage, and any error codes."""
        if self.jobs.get(slug, run_id) is None:
            raise StudioError("NOT_FOUND", 404, f"no build {run_id!r} in {slug!r}")
        spans, bad = read_spans(self.jobs.trace_path(slug, run_id))
        return RunTrace(run_id=run_id, spans=spans, bad_lines=bad, summary=summarize(spans))

    def explain_policy(self, slug: str) -> PolicyReport:
        """Every rule's verdict on the current storyboard, passes included, and the policy version."""
        version, verdicts = self._judge(slug, load(Storyboard, self._storyboard_path(slug)))
        return PolicyReport(policy_version=version, verdicts=verdicts)

    def get_qa_report(self, slug: str) -> QaReport:
        """The QA report of the last build (qa/report.md): measured checks, pass/warn/fail."""
        report = self._storyboard_path(slug).parent / "qa" / "report.md"
        if not report.exists():
            raise StudioError("NOT_FOUND", 404, f"no QA report for {slug!r} yet; build it first")
        return QaReport(report=report.read_text("utf8"))
