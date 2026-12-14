"""Evals for the draft stage: the local LLM writes a storyboard for each fictional brief in
evals/storyboard/cases, and the studio's own checks score it (no rule is written twice). Needs Ollama, so it
is not run in CI; the scoring is tested there with a fake draft worker.

    uv run python -m studio_api.evals [--model qwen3.5:9b] [--case quillnote]
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import tempfile
import time
from datetime import UTC, datetime
from pathlib import Path

import yaml
from pydantic import BaseModel, ConfigDict

from studio_api.models import Storyboard, load, to_json, write_text
from studio_api.service import ROOT, STUDIO, Service
from studio_api.trace import read_spans, summarize

CASES = ROOT / "evals" / "storyboard" / "cases"
RESULTS = ROOT / "evals" / "results"
_RANK = {"pass": 0, "warn": 1, "block": 2}
TIMEOUT = 3600  # seconds per case


class Case(BaseModel):
    model_config = ConfigDict(extra="forbid")

    slug: str
    product: str  # the facts; the draft may only claim what is here
    idea: str
    scenes: tuple[int, int]  # expected scene count, inclusive
    max_seconds: float  # estimated narration length
    banned: list[str] = []  # overclaims the facts don't support


class Score(BaseModel):
    case: str
    drafted_by: str = ""  # the model that wrote it, from the storyboard
    ok: bool = False  # every check below passed
    valid_json: bool = False
    scenes: int | None = None
    scenes_in_range: bool = False
    unsourced: list[str] = []  # spoken numbers not in the facts
    est_sec: float | None = None
    within_length: bool = False
    policy: dict[str, str] = {}  # rule id -> worst verdict
    policy_version: int | None = None  # the version those verdicts were judged under
    banned_found: list[str] = []
    seconds: float
    llm_calls: int
    tokens_in: int
    tokens_out: int
    error: str = ""


def load_cases() -> list[Case]:
    return [Case.model_validate(yaml.safe_load(p.read_text("utf8"))) for p in sorted(CASES.glob("*.yaml"))]


def setup(case: Case, root: Path) -> None:
    """A project with the case's facts as its only research source, as `studio new` makes one."""
    research = root / case.slug / "research"
    research.mkdir(parents=True)
    (research / "user-info.txt").write_text(case.product, "utf8")
    source = {
        "id": "U1",
        "kind": "user",
        "url": "",
        "title": "Product info you gave",
        "file": "user-info.txt",
    }
    (research / "index.json").write_text(json.dumps({"sources": [source]}), "utf8")
    project = {"slug": case.slug, "product": {"url": "", "info": case.product}, "idea": case.idea}
    (root / case.slug / "project.json").write_text(json.dumps(project), "utf8")


def score(case: Case, service: Service, seconds: float, trace: Path) -> Score:
    """Score the storyboard the draft left, with the same checks and policy the studio enforces."""
    totals = summarize(read_spans(trace)[0]).total
    s = Score(
        case=case.slug,
        seconds=round(seconds, 1),
        llm_calls=totals.spans,
        tokens_in=totals.tokens_in,
        tokens_out=totals.tokens_out,
    )
    try:
        sb = load(Storyboard, service.root / case.slug / "storyboard.json")
    except (OSError, ValueError) as e:
        s.error = str(e)[:500]
        return s
    check = service.check(case.slug, renderable=False)
    judged = service.explain_policy(case.slug)
    s.policy_version = judged.policy_version
    for v in judged.verdicts:
        if _RANK[v.verdict] >= _RANK[s.policy.get(v.rule_id, "pass")]:
            s.policy[v.rule_id] = v.verdict
    text = json.dumps(to_json(sb)).lower()
    s.drafted_by, s.valid_json, s.scenes, s.est_sec = sb.drafted_by, True, len(sb.scenes), check.est_sec
    s.scenes_in_range = case.scenes[0] <= len(sb.scenes) <= case.scenes[1]
    s.unsourced = [f"scene {u.scene}: {u.text}" for u in check.unsourced]
    s.within_length = check.est_sec <= case.max_seconds
    s.banned_found = [b for b in case.banned if b.lower() in text]
    s.ok = s.scenes_in_range and not s.unsourced and s.within_length and not s.banned_found
    s.ok = s.ok and "block" not in s.policy.values()
    return s


def run_case(case: Case, model: str, keep: Path | None = None) -> Score:
    """Draft the case's storyboard on local Ollama in a throwaway projects folder, then score it. With `keep`,
    the drafted storyboard is copied there, so the verdicts can be checked later."""
    with tempfile.TemporaryDirectory(prefix=f"eval-{case.slug}-") as tmp:
        root = Path(tmp)
        setup(case, root)
        trace = root / "trace.jsonl"
        env = {**os.environ, "STUDIO_PROJECTS_DIR": str(root), "STUDIO_TRACE": str(trace)}
        service = Service(root)
        args = [
            service.node,
            str(STUDIO),
            "draft",
            case.slug,
            "--no-compose",
            *(["--model", model] if model else []),
        ]
        start = time.monotonic()
        try:
            r = subprocess.run(
                args, env=env, cwd=ROOT, capture_output=True, text=True, encoding="utf8", timeout=TIMEOUT
            )
            failed = f"draft exited {r.returncode}: {(r.stdout + r.stderr)[-400:]}" if r.returncode else ""
        except subprocess.TimeoutExpired:  # score what it left; the other cases still run and get reported
            failed = f"draft timed out after {TIMEOUT} s"
        s = score(case, service, time.monotonic() - start, trace)
        drafted = root / case.slug / "storyboard.json"
        if keep and drafted.exists():
            keep.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(drafted, keep / f"{case.slug}.storyboard.json")
        if failed:
            s.ok, s.error = False, failed
        return s


def report(scores: list[Score], meta: dict[str, str | int]) -> str:
    """A markdown table: one row per case, the checks that failed, time and tokens."""
    head = f"Draft-stage eval, {meta['date']}: model `{meta['model']}`, policy v{meta['policy_version']}, "
    lines = [head + f"commit `{meta['commit']}`.", ""]
    lines += [
        "| case | result | scenes | est. sec | failed checks | time (s) | tokens in/out |",
        "|" + "---|" * 7,
    ]
    for s in scores:
        failed = [
            name
            for name, bad in [
                ("json", not s.valid_json),
                ("scene count", not s.scenes_in_range),
                ("citations", bool(s.unsourced)),
                ("length", not s.within_length),
                ("banned phrase", bool(s.banned_found)),
            ]
            if bad
        ]
        failed += [f"policy:{rule}" for rule, v in s.policy.items() if v == "block"]
        if s.error:
            failed.append("error: " + s.error.strip().splitlines()[-1][:80].replace("|", "/"))
        row = [
            s.case,
            "pass" if s.ok else "fail",
            str(s.scenes),
            str(s.est_sec),
            ", ".join(failed) or "-",
            str(s.seconds),
            f"{s.tokens_in}/{s.tokens_out}",
        ]
        lines.append("| " + " | ".join(row) + " |")
    passed = sum(s.ok for s in scores)
    return "\n".join([*lines, "", f"{passed} of {len(scores)} cases pass every check."]) + "\n"


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0] if __doc__ else None)
    ap.add_argument("--model", default="", help="Ollama model (default: the studio's, or STUDIO_MODEL)")
    ap.add_argument("--case", default="", help="run one case by slug")
    args = ap.parse_args(argv)
    cases = [c for c in load_cases() if not args.case or c.slug == args.case]
    now = datetime.now(UTC)
    name = f"{now:%Y-%m-%d-%H%M%S}" + (
        f"-{args.model.replace(':', '-').replace('/', '-')}" if args.model else ""
    )
    RESULTS.mkdir(parents=True, exist_ok=True)
    while True:  # reserve the run's folder: never share or overwrite another run's files
        try:
            if not any(
                (RESULTS / f"{name}{ext}").exists() for ext in (".json", ".md")
            ):  # older runs: no folder
                (RESULTS / name).mkdir()
                break
        except FileExistsError:
            pass
        name += "-again"
    commit = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True, cwd=ROOT)
    scores: list[Score] = []
    md = ""
    for c in cases:
        print(f"[eval] {c.slug}...", flush=True)
        scores.append(run_case(c, args.model, keep=RESULTS / name))
        model = next((s.drafted_by for s in scores if s.drafted_by), args.model or "unknown")
        meta: dict[str, str | int] = {
            "date": f"{now:%Y-%m-%d}",
            "model": model,
            "commit": commit.stdout.strip(),
        }
        versions = sorted({s.policy_version for s in scores if s.policy_version is not None})
        meta["policy_version"] = (
            ", v".join(map(str, versions)) or "-"
        )  # as judged; two if policy.yaml changed
        data = {"meta": meta, "scores": [s.model_dump() for s in scores]}
        # Saved after every case: a run stopped partway (the GPU watchdog) keeps what it finished.
        write_text(RESULTS / f"{name}.json", json.dumps(data, indent=2) + "\n")
        md = report(scores, meta)
        write_text(RESULTS / f"{name}.md", md)
    print(md)


if __name__ == "__main__":
    main()
