"""Typed models for the studio's project files: project.json, storyboard.json, approval.json.

The Node studio writes these files today. The models must read every existing file and write it back
unchanged, because the approval is tied to a hash of the whole storyboard: one renamed or added key would
void it. So: JSON keys stay camelCase (aliases), unknown keys are rejected (a changed file format fails
loudly and studio_api/schema/ shows the drift), and dumps use only the keys the file had (`to_json`).
"""

from __future__ import annotations

import hashlib
import json
import os
import uuid
from decimal import Decimal
from enum import StrEnum
from pathlib import Path
from typing import Annotated, Any, Literal, TypeVar, get_args

from pydantic import BaseModel, ConfigDict, Field, JsonValue
from pydantic.alias_generators import to_camel

SCHEMA_DIR = Path(__file__).parent / "schema"

# Every stable error code the studio reports: StudioError codes (HTTP problem JSON, MCP tool errors),
# build-run errors and trace spans. A Literal, so mypy refuses a code that is not listed here.
ErrorCode = Literal[
    "NOT_FOUND", "INVALID", "FORBIDDEN", "ILLEGAL_TRANSITION", "STALE",  # requests
    "CHECK_CRASHED", "CHECKS_FAILED", "NOT_APPROVED", "UNSOURCED_CLAIM", "POLICY_BLOCK",  # rules
    "WORKER_EXIT", "TIMEOUT", "CANCELLED", "STAGE_FAILED",  # builds
    "LLM_UNREACHABLE", "LLM_TIMEOUT", "LLM_ERROR", "LLM_INVALID_JSON",  # the local writer (Ollama)
]  # fmt: skip
ERROR_CODES: tuple[str, ...] = get_args(ErrorCode)


class _File(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        validate_by_name=True,
        validate_by_alias=True,
        serialize_by_alias=True,  # camelCase as in the files, over HTTP and MCP alike
        extra="forbid",
        frozen=True,
    )


class Feature(_File):
    name: str
    detail: str
    proof_shot: str
    sources: list[str]


class ProofPoint(_File):
    claim: str
    sources: list[str]


class Findings(_File):
    one_liner: str
    audience: str
    problem: str
    features: list[Feature]
    proof_points: list[ProofPoint]
    tone: str


class Story(_File):
    core_promise: str = ""  # older storyboards have none
    message: str
    hook: str
    arc: list[str]
    cta: str
    format: str
    target_sec: int | float  # the review page saves any number typed, e.g. 40.5
    style_notes: str


class Scene(_File):
    id: int
    say: str
    shows: str
    proves: str
    scene: str  # catalog scene type, or "new"
    fit: str
    new_scene_need: str
    role: str = ""
    footage: str = ""
    model: str = ""  # object-3d / product-assemble model id; empty = the first model
    screen: dict[str, JsonValue] | None = None  # on-screen content; its shape depends on the scene type
    screen_key: str = ""
    beat: str = ""  # story-format beat this scene fills (stakes, action, result, ask); launch has none
    part: str = ""  # a split result: "call" (said on the hit) or "follow"


class Storyboard(_File):
    version: Literal[1] = 1  # files without a version are v1
    project: str
    drafted_by: str
    findings: Findings
    story: Story
    scenes: list[Scene]
    open_questions: list[str]


# A plan timing value: above 0 and finite. Constrained per member so the JSON schema says exclusiveMinimum.
Positive = Annotated[int, Field(gt=0)] | Annotated[float, Field(gt=0, allow_inf_nan=False)]


class PlanFormat(_File):
    aspect: Literal["9:16", "16:9", "1:1", "4:5"]  # as Format in src/kit/motion/tokens.ts
    # fps may be fractional (29.97, 23.976). The target length lives in story.targetSec only.
    fps: Positive = 30


class PlanMusic(_File):
    bpm: Positive | None = None  # needed when a shot's length is given in beats
    track: str = ""


class Layer(_File):
    block: str  # a block id from the registry, e.g. "type.kinetic" or "legacy.end-card"
    params: dict[str, JsonValue] = {}
    asset: str = ""  # what the block shows (footage, photo, model): for now a path under public/


class Word(_File):
    """One spoken word, in seconds from the start of its shot (karaoke captions)."""

    text: str
    start_sec: float
    end_sec: float


class Shot(_File):
    id: str
    layers: list[Layer]
    dur_sec: Positive | None = None  # exactly one of dur_sec / dur_beats
    dur_beats: Positive | None = None
    say: str = ""
    beat: str = ""  # the story beat this shot serves
    sequence: str = ""  # the library sequence (and variant) this shot belongs to, e.g. "reveal-detail/b"
    transition_in: str = "cut"
    camera: str = ""  # the camera move inside the shot, e.g. "push" (CameraMotion in src/types.ts)
    proves: str = ""
    audio: str = ""  # the measured voice line, under public/ (set by studio_api.plan_timing)
    words: list[Word] = []  # its word timings (set by studio_api.plan_timing)


SENSITIVE_NOTE = "sensitive: true"  # how the writer's note on a health, money, law or religion topic starts


class Plan(_File):
    """plan.json: the edit plan, the single source of truth for a video (dynamic studio plan, P0)."""

    schema_version: Literal[1] = 1  # files without one are v1; studio_api.plan migrates older versions
    project: str
    drafted_by: str = ""  # who wrote it: a local model, a person, or "import" of a storyboard's drafter
    format: PlanFormat
    music: PlanMusic | None = None
    brand: str = ""
    findings: Findings
    story: Story
    shots: list[Shot]
    open_questions: list[str] = []
    legacy_storyboard: dict[
        str, JsonValue
    ] = {}  # an imported storyboard's other top-level keys, kept as found

    @property
    def sensitive(self) -> bool:
        return any(note.startswith(SENSITIVE_NOTE) for note in self.open_questions)


class Sheet(_File):
    """sheet.json: an image storyboard (a sheet of rendered frames) instead of storyboard.json (#184)."""

    version: Literal[1] = 1
    project: str
    image: str  # path of the sheet image, inside the project folder
    notes: str = ""


class Gap(_File):
    scene: int
    need: str


class Approval(_File):
    """Written when a person presses Approve, or for an agent under their delegation (approve_delegated)."""

    approved_at: str  # ISO 8601 from the browser's clock, kept as written so the file round-trips
    hash: str  # storyboard_hash() of the approved storyboard
    notes: str
    warnings: int
    gaps: list[Gap]
    approved_by: Literal["human", "agent"] = (
        "human"  # agent: under a person's delegation (studio_api.delegation)
    )


class BuildRun(_File):
    """runs/<run_id>.json: one build of an approved storyboard, written by studio_api/jobs.py."""

    run_id: str
    idempotency_key: str  # a repeated start with the same key returns this run instead of starting another
    state: Literal["running", "succeeded", "failed", "cancelled"]
    stages: list[str]  # the worker's "==> [n/4] ..." lines, in order
    started_at: str
    finished_at: str | None
    exit_code: int | None
    error: Literal["WORKER_EXIT", "TIMEOUT", "CANCELLED"] | None
    output_tail: list[str]  # the worker's last lines (stdout and stderr), for a failed build


class Product(_File):
    url: str
    info: str


class Model3D(_File):
    """A project's 3D model for object-3d scenes: a .glb under public/."""

    id: str
    file: str
    pivot: list[int | float] | None = (
        None  # head-dip: the point the parts turn about, [x, y, z] in model units
    )
    parts: list[str] | None = None  # head-dip: the named parts that dip


class Project(_File):
    slug: str
    created_at: str
    product: Product
    idea: str
    reference: str
    look: str = ""
    brand: str = ""
    voice: str = ""
    footage: str = ""
    music: str = ""
    stores: list[str] = []
    avoid: list[str] = []
    captions: bool = False
    format: str = ""  # aspect, e.g. "9:16"
    seconds: int | float = 0  # target length; JSON numbers keep their int or float form
    footage_volume: int | float = 0  # footage's own sound under the voice, 0..1
    story_format: str = ""  # story-format id, e.g. a game format's beats
    models: list[Model3D] = []  # 3D models object-3d / product-assemble scenes may show


class ProjectState(StrEnum):
    """Where a project is in the studio flow. Transitions live in store.py (next change)."""

    DRAFTING = "drafting"
    IN_REVIEW = "in_review"
    APPROVED = "approved"
    BUILDING = "building"
    BUILT = "built"
    FAILED = "failed"


M = TypeVar("M", bound=_File)

SCHEMAS: dict[str, type[_File]] = {
    "project": Project,
    "storyboard": Storyboard,
    "plan": Plan,
    "sheet": Sheet,
    "approval": Approval,
    "build_run": BuildRun,
}


def load(model: type[M], path: Path) -> M:
    return model.model_validate_json(path.read_text("utf8"))


def write_text(path: Path, text: str) -> None:
    """Temp file, then rename, so a reader never sees a half-written file. Each write has its own temp file:
    two writers of one file (two threads, or two processes) never share one."""
    tmp = path.with_name(f"{path.name}.tmp-{uuid.uuid4().hex}")
    try:
        tmp.write_text(text, "utf8", newline="\n")
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)  # only left if the write or rename failed


def to_json(model: _File) -> dict[str, Any]:
    """The file's content: camelCase keys, and only the keys it was loaded or built with."""
    return model.model_dump(mode="json", by_alias=True, exclude_unset=True)


def _js_float(v: float) -> str:
    """A float as JavaScript writes it (ECMAScript Number::toString).

    2.0 -> "2", 1e21 -> "1e+21", 1e-5 -> "0.00001". Both languages print the shortest digits that round-trip;
    only the layout differs, so this takes Python's digits and lays them out the JavaScript way.
    """
    if v == 0:
        return "0"  # JSON.stringify(-0) is "0"
    sign, digit_tuple, exp = Decimal(repr(v)).normalize().as_tuple()
    assert isinstance(exp, int)  # finite: JSON has no NaN or Infinity
    digits = "".join(map(str, digit_tuple))
    k, n = len(digits), len(digits) + exp  # n: position of the decimal point
    if k <= n <= 21:
        text = digits + "0" * (n - k)
    elif 0 < n <= 21:
        text = f"{digits[:n]}.{digits[n:]}"
    elif -6 < n <= 0:
        text = "0." + "0" * -n + digits
    else:
        mantissa = digits[0] + (f".{digits[1:]}" if k > 1 else "")
        text = f"{mantissa}e{'+' if n - 1 > 0 else '-'}{abs(n - 1)}"
    return ("-" if sign else "") + text


def _utf16(key: str) -> bytes:
    """JavaScript's default sort compares UTF-16 code units; Python compares code points."""
    return key.encode("utf-16-be", "surrogatepass")


def _stable(v: Any) -> str:
    """Same text as stable() in scripts/studio/storyboard.mjs: sorted keys, no spaces, JS escaping."""
    if isinstance(v, list):
        return "[" + ",".join(_stable(x) for x in v) + "]"
    if isinstance(v, dict):
        return (
            "{"
            + ",".join(f"{json.dumps(k, ensure_ascii=False)}:{_stable(v[k])}" for k in sorted(v, key=_utf16))
            + "}"
        )
    if isinstance(v, float):
        return _js_float(v)
    # shortcut: ints above 2**53 would differ (JS reads them as floats); storyboards hold small numbers.
    return json.dumps(v, ensure_ascii=False)


def storyboard_hash(storyboard: Storyboard | dict[str, Any]) -> str:
    """Content fingerprint, equal to storyboardHash() in Node: what approval.json's `hash` refers to."""
    data = to_json(storyboard) if isinstance(storyboard, Storyboard) else storyboard
    return hashlib.sha256(_stable(data).encode("utf8")).hexdigest()[:16]


def sheet_hash(sheet: Sheet, image: bytes) -> str:
    """An image storyboard's approval hash: sheet.json plus the image bytes, so editing either voids it."""
    image_digest = hashlib.sha256(image).hexdigest()
    return hashlib.sha256((_stable(to_json(sheet)) + image_digest).encode("utf8")).hexdigest()[:16]


def json_schemas() -> dict[str, dict[str, Any]]:
    from studio_api.plan_ops import OPS  # here, not at the top: plan_ops imports this module

    out = {f"{name}.v1.json": m.model_json_schema(by_alias=True) for name, m in SCHEMAS.items()}
    out["plan_ops.v1.json"] = _plain(
        OPS.json_schema(by_alias=True)
    )  # what the local writer sends to edit a plan
    return out


def _plain(schema: Any) -> Any:
    """Drop OpenAPI's `discriminator` (not JSON Schema); each op's `const` already tells oneOf apart."""
    if isinstance(schema, dict):
        return {k: _plain(v) for k, v in schema.items() if k != "discriminator"}
    return [_plain(v) for v in schema] if isinstance(schema, list) else schema


if (
    __name__ == "__main__"
):  # python -m studio_api.models: rewrite studio_api/schema/ after a deliberate change
    SCHEMA_DIR.mkdir(exist_ok=True)
    for file, schema in json_schemas().items():
        (SCHEMA_DIR / file).write_text(json.dumps(schema, indent=2) + "\n", "utf8", newline="\n")
        print(SCHEMA_DIR / file)
