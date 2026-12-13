"""Read a build's trace: one JSON line per step (written by scripts/studio/trace.mjs), summed per stage.

Everything runs locally, so the cost is $0.00 by design; tokens and time are still counted, because free is
not the same as unmeasured.
"""

from __future__ import annotations

from collections import Counter
from pathlib import Path
from typing import Any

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


def summarize(spans: list[Span]) -> dict[str, Any]:
    """Totals per stage (in first-seen order) and overall."""
    stages: dict[str, dict[str, Any]] = {}
    for s in spans:
        empty = {"stage": s.stage, "count": 0, "ms": 0, "tokens_in": 0, "tokens_out": 0, "errors": Counter()}
        row = stages.setdefault(s.stage, empty)
        row["count"] += 1
        row["ms"] += s.ms
        row["tokens_in"] += s.tokens_in
        row["tokens_out"] += s.tokens_out
        if s.error_code:
            row["errors"][s.error_code] += 1
    for row in stages.values():
        row["errors"] = dict(row["errors"])
    total = {
        "spans": len(spans),
        "ms": sum(s.ms for s in spans),
        "tokens_in": sum(s.tokens_in for s in spans),
        "tokens_out": sum(s.tokens_out for s in spans),
        "cost_usd": 0.0,
    }
    errors = dict(Counter(s.error_code for s in spans if s.error_code))
    return {"stages": list(stages.values()), "total": total, "errors": errors}
