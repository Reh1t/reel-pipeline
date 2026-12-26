"""Compare measured metrics against a targets file and print pass / warn / fail.

Usage:
  python scripts/qa/check.py <metrics.json> [--targets qa/targets.json] [--json out.json] [--report report.md]

--report appends the verdicts to measure.py's report.md (a "## Checks" table), replacing an earlier table.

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


def format_checks(metrics: dict, checks: list[dict]) -> list[dict]:
    """The story format's own targets (formats/<id>.json "qa" and rules) on top of the general ones."""
    story = metrics.get("story") or {}
    f = ROOT / "formats" / f"{story.get('format', '')}.json"
    if not story.get("format") or not f.is_file():
        return checks
    fmt = json.loads(f.read_text(encoding="utf-8"))
    qa, out = fmt.get("qa") or {}, []
    for c in checks:  # the format may tighten or loosen a general target
        out.append({**c, "value": qa["peak_sync_sec"]} if c["id"] == "peak_sync" and "peak_sync_sec" in qa else c)
    why = f"the {fmt['id']} format"
    if "evidence_share" in qa:
        out.append({"id": "evidence_share", "path": "story.evidence_share", "op": ">=", "value": qa["evidence_share"],
                    "severity": "should", "why": f"{why}: most of the time shows the real evidence"})
    if "end_card_max_sec" in qa:
        out.append({"id": "end_card_short", "path": "story.end_card_sec", "op": "<=", "value": qa["end_card_max_sec"],
                    "severity": "should", "why": f"{why}: the end card is a short ask, not a hold"})
    if fmt.get("rules", {}).get("first_frame") == "evidence":
        out.append({"id": "opens_on_evidence", "path": "story.first_scene_type", "op": "==", "value": "phone-screen",
                    "severity": "must", "why": f"{why}: the first frame is the evidence (the stakes), not a card"})
    return out


CHECKS_HEADING = "## Checks"


def verdict_table(rows: list[dict], n: dict) -> str:
    """The pass/warn/fail rows as a markdown section for report.md."""
    lines = [CHECKS_HEADING, "", f"{n['PASS']} pass · {n['WARN']} warn · {n['FAIL']} fail · {n['SKIP']} skipped", "",
             "| status | check | value | target | why |", "|---|---|---|---|---|"]
    lines += [f"| {r['status']} | {r['id']} | {r['value']} | {r['op']} {r['target']} | {r['why']} |" for r in rows]
    return "\n".join(lines) + "\n"


def with_verdicts(report: str, table: str) -> str:
    """report.md with `table` as its last section; an earlier Checks section (a re-run) is replaced."""
    head = report.split("\n" + CHECKS_HEADING + "\n")[0].rstrip("\n")
    return f"{head}\n\n{table}"


def self_check() -> None:
    base = [{"id": "peak_sync", "path": "speech.peak_sync_max", "op": "<=", "value": 0.3}]
    got = format_checks({"story": {"format": "moment"}}, base)
    ids = [c["id"] for c in got]
    assert ids == ["peak_sync", "evidence_share", "end_card_short", "opens_on_evidence"], ids
    assert format_checks({"story": {"format": "launch"}}, base) == base, "launch adds nothing"
    assert format_checks({}, base) == base
    rows = [{"id": "loudness", "status": "PASS", "value": -14.1, "op": "between", "target": [-15, -13], "why": "R128"}]
    t = verdict_table(rows, {"PASS": 1, "WARN": 0, "FAIL": 0, "SKIP": 0})
    assert "| PASS | loudness | -14.1 | between [-15, -13] | R128 |" in t, t
    once = with_verdicts("# QA\n\n## Visual\n- x\n", t)
    assert once.endswith(t) and once.count(CHECKS_HEADING) == 1, once
    assert with_verdicts(once, t) == once, "a re-run replaces the table, not adds one"
    print("check.py self-check ok")


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("metrics", type=Path)
    ap.add_argument("--targets", type=Path, default=ROOT / "qa" / "targets.json")
    ap.add_argument("--json", type=Path)
    ap.add_argument("--report", type=Path, help="report.md from measure.py: the verdicts are added to it")
    ap.add_argument("--profile", default="standard", help="run checks tagged with this profile (and untagged ones)")
    a = ap.parse_args()
    m = json.loads(a.metrics.read_text(encoding="utf-8"))
    checks = format_checks(m, [c for c in json.loads(a.targets.read_text(encoding="utf-8"))["checks"]
                               if c.get("profile", a.profile) == a.profile])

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
    if a.report:
        prev = a.report.read_text(encoding="utf-8") if a.report.exists() else ""
        a.report.write_text(with_verdicts(prev, verdict_table(rows, n)), encoding="utf-8")
    sys.exit(1 if must_fail else 0)


if __name__ == "__main__":
    if "--check" in sys.argv:
        self_check()
    else:
        main()
