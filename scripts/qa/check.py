"""Compare measured metrics against a targets file and print pass / warn / fail.

Usage:
  python scripts/qa/check.py <metrics.json> [--targets qa/targets.json] [--json out.json]

Exit code 1 if any "must" check fails.
Targets format: {"checks": [{"id", "path", "op", "value", "severity": "must"|"should", "why"}]}
  path : dotted path into metrics.json; suffix "#len" uses the length of a list
  op   : "<=", ">=", "between" (value = [lo, hi]), "==", "!="
  profile (optional): the check runs only with --profile <that name> (e.g. a pacing profile: "dense")
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def get(d: dict, path: str):
    use_len = path.endswith("#len")
    cur = d
    for part in path.removesuffix("#len").split("."):
        if not isinstance(cur, dict) or part not in cur:
            return None
        cur = cur[part]
    return len(cur) if use_len and cur is not None else cur


def ok(v, op: str, target) -> bool:
    if v is None:
        return False
    return {
        "<=": lambda: v <= target,
        ">=": lambda: v >= target,
        "==": lambda: v == target,
        "!=": lambda: v != target,
        "between": lambda: target[0] <= v <= target[1],
    }[op]()


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("metrics", type=Path)
    ap.add_argument("--targets", type=Path, default=ROOT / "qa" / "targets.json")
    ap.add_argument("--json", type=Path)
    ap.add_argument("--profile", default="standard", help="run checks tagged with this profile (and untagged ones)")
    a = ap.parse_args()
    m = json.loads(a.metrics.read_text(encoding="utf-8"))
    checks = [c for c in json.loads(a.targets.read_text(encoding="utf-8"))["checks"]
              if c.get("profile", a.profile) == a.profile]

    rows, must_fail = [], 0
    for c in checks:
        v = get(m, c["path"])
        if v is None:  # metric not measured for this video (e.g. no stems / no transcript)
            status = "SKIP"
        else:
            status = "PASS" if ok(v, c["op"], c["value"]) else (
                "FAIL" if c.get("severity", "must") == "must" else "WARN")
        must_fail += status == "FAIL"
        rows.append({"id": c["id"], "status": status, "value": v, "op": c["op"], "target": c["value"],
                     "why": c.get("why", "")})

    w = max(len(r["id"]) for r in rows)
    print(f"QA check: {m.get('video')}")
    for r in rows:
        print(f"  {r['status']:4}  {r['id']:<{w}}  {r['value']!s:>8} {r['op']} {r['target']}")
    n = {s: sum(r["status"] == s for r in rows) for s in ("PASS", "WARN", "FAIL", "SKIP")}
    print(f"  -> {n['PASS']} pass · {n['WARN']} warn · {n['FAIL']} fail · {n['SKIP']} skipped")
    if a.json:
        a.json.write_text(json.dumps({"rows": rows, **n}, indent=1), encoding="utf-8")
    sys.exit(1 if must_fail else 0)


if __name__ == "__main__":
    main()
