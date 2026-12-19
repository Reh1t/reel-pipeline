"""Suggest QA targets from reference videos: the spread of every numeric metric across their metrics.json files.

  python scripts/qa/calibrate.py <metrics.json> [<metrics.json> …] [--only story,speech]
  python scripts/qa/calibrate.py --check

Measure each reference first (scripts/qa/measure.py <ref.mp4> <out_dir>). Prints p25 / p50 / p75 per metric
path; copy the values you trust into a format's "qa" block or qa/targets.json. Nothing is written.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np


def leaves(d: object, prefix: str = "") -> dict[str, float]:
    """Numeric leaves as dotted paths (lists are skipped: they are series, not metrics)."""
    if isinstance(d, bool):
        return {}
    if isinstance(d, (int, float)):
        return {prefix: float(d)}
    if isinstance(d, dict):
        out: dict[str, float] = {}
        for k, v in d.items():
            out.update(leaves(v, f"{prefix}.{k}" if prefix else k))
        return out
    return {}


def spread(runs: list[dict], only: list[str] | None = None) -> dict[str, tuple[float, float, float, int]]:
    """path -> (p25, p50, p75, n) over the runs that measured it."""
    vals: dict[str, list[float]] = {}
    for m in runs:
        for k, v in leaves(m).items():
            if not only or k.split(".")[0] in only:
                vals.setdefault(k, []).append(v)
    return {k: (*(round(float(x), 3) for x in np.percentile(v, [25, 50, 75])), len(v)) for k, v in sorted(vals.items())}


def check() -> None:
    runs = [{"story": {"evidence_share": s}, "duration": 10, "visual": {"cuts": [1, 2]}} for s in (0.6, 0.8, 0.9, 1.0)]
    sp = spread(runs, ["story"])
    assert list(sp) == ["story.evidence_share"], sp
    assert sp["story.evidence_share"] == (0.75, 0.85, 0.925, 4), sp
    print("calibrate check ok")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("metrics", type=Path, nargs="+")
    ap.add_argument("--only", default="", help="top-level groups to show, e.g. story,speech")
    a = ap.parse_args()
    runs = [json.loads(p.read_text(encoding="utf-8")) for p in a.metrics]
    only = [x for x in a.only.split(",") if x] or None
    print(f"{'metric':<40} {'p25':>9} {'p50':>9} {'p75':>9}  n")
    for k, (lo, mid, hi, n) in spread(runs, only).items():
        print(f"{k:<40} {lo:>9} {mid:>9} {hi:>9}  {n}")


if __name__ == "__main__":
    if "--check" in sys.argv:
        check()
    else:
        main()
