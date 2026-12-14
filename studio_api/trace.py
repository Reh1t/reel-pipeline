"""Read a build's trace: one JSON line per step (written by scripts/studio/trace.mjs), summed per stage.

Everything runs locally, so the cost is $0.00 by design; tokens and time are still counted, because free is
not the same as unmeasured.
"""

from __future__ import annotations

from collections import Counter
from pathlib import Path

from pydantic import BaseModel, ConfigDict, ValidationError

from studio_api.models import ErrorCode


class Span(BaseModel):
    model_config = ConfigDict(extra="ignore")  # per-stage extras (load_ms) stay in the file only

    stage: str
    model: str | None
    tokens_in: int
    tokens_out: int
    ms: int
    ok: bool
    error_code: ErrorCode | None


def read_spans(path: Path) -> tuple[list[Span], int]:
    """A trace file's spans, and how many lines could not be read (a step killed mid-write, a bad code)."""
    if not path.exists():
        return [], 0
    spans, bad = [], 0
    for line in path.read_text("utf8").splitlines():
        if not line.strip():
            continue
        try:
            spans.append(Span.model_validate_json(line))
        except ValidationError:
            bad += 1
    return spans, bad


class StageTotal(BaseModel):
    stage: str
    count: int
    ms: int
    tokens_in: int
    tokens_out: int
    errors: dict[ErrorCode, int]


class TraceTotal(BaseModel):
    spans: int
    ms: int
    tokens_in: int
    tokens_out: int
    cost_usd: float = 0.0  # local models: free, by design


class TraceSummary(BaseModel):
    stages: list[StageTotal]
    total: TraceTotal
    errors: dict[ErrorCode, int]


def _errors(spans: list[Span]) -> dict[ErrorCode, int]:
    return dict(Counter(s.error_code for s in spans if s.error_code))


def summarize(spans: list[Span]) -> TraceSummary:
    """Totals per stage (in first-seen order) and overall."""
    by_stage: dict[str, list[Span]] = {}
    for s in spans:
        by_stage.setdefault(s.stage, []).append(s)
    stages = [
        StageTotal(
            stage=stage,
            count=len(group),
            ms=sum(s.ms for s in group),
            tokens_in=sum(s.tokens_in for s in group),
            tokens_out=sum(s.tokens_out for s in group),
            errors=_errors(group),
        )
        for stage, group in by_stage.items()
    ]
    total = TraceTotal(
        spans=len(spans),
        ms=sum(s.ms for s in spans),
        tokens_in=sum(s.tokens_in for s in spans),
        tokens_out=sum(s.tokens_out for s in spans),
    )
    return TraceSummary(stages=stages, total=total, errors=_errors(spans))
