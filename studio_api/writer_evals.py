"""Evals for the plan writer (`studio write`, writer plan P-19): each brief in evals/writer/cases is
written into a plan in a throwaway projects folder, with the case's source pack as its research, and the plan
is scored against the targets of writer plan 2.3. Real runs need local Ollama; `--fake` answers every step
with a canned model, so CI tests the whole loop and the scoring without one.

    uv run python -m studio_api.writer_evals [--fake] [--model qwen3.5:9b] [--case yawn] [--no-think] [--keep]
        --no-think: the model answers without reasoning first (recorded as "think" in the result);
        --keep: each case's project, with its write/REPORT.md, stays in out/evals/<run>/
"""

from __future__ import annotations

import argparse
import json
import os
import re
import subprocess
import tempfile
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, ConfigDict, Field

from studio_api.models import write_text
from studio_api.plan_import import word_count
from studio_api.service import ROOT, STUDIO
from studio_api.trace import read_spans, summarize

# BANNED: the writer's own list of openers and stock phrases (P-7, premortem 4a), so the eval scores what the
# writer refuses. Since #453 it holds "let's dive" (not "let's dive in") and no "unlock": older runs differ.
from studio_api.write import BANNED, PROMISE_BY, _norm, _numbers, next_step

CASES = ROOT / "evals" / "writer" / "cases"
RESULTS = ROOT / "evals" / "results"
TIMEOUT = 1800  # seconds per case
PACE = (2.3, 3.2)  # spoken words a second (P-8)
HOOK_WORDS = 12  # most words in the first sentence (P-7, R1)
PLAN_SEC = 360  # most seconds to write a 30 s plan (P-18)
STEPS = ("outline", "script", "choose", "slots", "fix")
NOT_ANSWERS = {"brief", "done", "models", "variants"}  # write/ files that are not a model's answer


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Source(_Strict):
    title: str
    text: str


class Gold(_Strict):
    fact: str
    keys: list[str] = Field(min_length=1)  # regexes; the fact counts as used when every one is found


class Case(_Strict):
    slug: str
    brief: str
    seconds: float = Field(ge=6, le=180)
    style: str = "product"  # the look whose sequences the writer may use
    format: str | None = None  # brief v2: a format, "" to have the writer guess it; None: a pre-v2 brief
    sources: list[Source] = Field(min_length=1)
    gold: list[Gold] = Field(min_length=1)
    false_claims: list[str] = []  # regexes for known-wrong or unsourced wording


class Score(BaseModel):
    case: str
    plan_written: bool = False
    answers: int = 0  # model answers saved
    rejected: int = 0  # answers that failed their schema or checks (kept as <step>.bad-N.json)
    words_per_sec: float | None = None
    pace_ok: bool = False
    hook_words: int = 0
    hook_ok: bool = False
    promise_at: float | None = None  # share of the narration before the line that says the promise
    banned_found: list[str] = []
    gold_used: int = 0
    gold_total: int = 0
    unsourced: list[str] = []  # numbers heard or read that no source has
    false_found: list[str] = []
    problems: list[str] = []  # the writer's own open problems
    seconds: float = 0.0
    llm_calls: int = 0
    tokens_in: int = 0
    tokens_out: int = 0
    error: str = ""


def load_cases() -> list[Case]:
    return [Case.model_validate(yaml.safe_load(p.read_text("utf8"))) for p in sorted(CASES.glob("*.yaml"))]


def setup(case: Case, root: Path, model: str) -> Path:
    """A project whose research is the case's source pack, and the writer's saved brief."""
    project = root / case.slug
    research = project / "research"
    research.mkdir(parents=True)
    sources = []
    for i, s in enumerate(case.sources, 1):
        (research / f"S{i}.txt").write_text(f"{s.title}\n{s.text}\n", "utf8")
        sources.append({"id": f"S{i}", "kind": "user", "url": "", "title": s.title, "file": f"S{i}.txt"})
    (research / "index.json").write_text(json.dumps({"sources": sources}), "utf8")
    (project / "write").mkdir()
    brief = {
        "brief": case.brief,
        "aspect": "9:16",
        "seconds": case.seconds,
        "seed": "eval",
        "model": model,
        "style": case.style,
        **({"format": case.format} if case.format is not None else {}),
    }
    (project / "write" / "brief.json").write_text(json.dumps(brief), "utf8")
    return project


def fake_answer(case: Case, req: dict[str, Any]) -> Any:
    """A canned model: valid answers built from the case's gold facts."""
    promise = case.gold[0].fact[:100]
    middle = " ".join(f"{g.fact}." for g in case.gold[1:3]) or "That is all."
    lines = [f"{promise}.", middle, f"Remember: {promise}."]
    props = req["schema"]["properties"]
    if req["step"] == "format":
        return {"format": props["format"]["enum"][0], "sure": True}
    if req["step"].startswith("script.b"):  # a format's beat line: its least words, the promise when asked
        least = int(re.search(r"(\d+)-\d+ words, spoken", req["prompt"]).group(1))  # type: ignore[union-attr]
        n = int(req["step"][len("script.b") :])
        have = [f"line{'abcdefghij'[n]}", *re.findall(r"word for word: '([^']*)'", req["prompt"])]
        words = " ".join(have).split()
        return {"text": " ".join(words + [case.slug] * max(0, least - len(words))) + "?" * (n == 1)}
    if req["step"] == "outline":
        n = (
            props["beats"].get("minItems", 0)
            if props["beats"].get("minItems") == props["beats"].get("maxItems")
            else 0
        )
        beats = [{"role": r, "idea": r} for r in ("hook", "proof", "close")]
        if n:  # a format: exactly its beats; code sets their roles
            beats = [
                {"role": props["beats"]["items"]["properties"]["role"]["enum"][0], "idea": f"idea {i}"}
                for i in range(n)
            ]
        text = {k: case.slug for k in ("audience", "problem", "hook", "tone", "cta")}
        return {"core_promise": promise, **text, "target_sec": case.seconds, "beats": beats}
    if req["step"] == "script":
        return {"lines": lines}
    if req["step"] == "claims":  # the fake's lines come from the gold facts
        return {"verdicts": []}
    if req["step"] == "choose":
        return {k: v["enum"][0] for k, v in props.items()}
    shots = props["shots"]["properties"] if req["step"] == "fix" else props

    def slot(k: str, schema: Any) -> Any:  # by the slot's schema: on-screen words, steps or a scene
        n = list(shots).index(k)
        picks = {  # the open params: a listed pose or expression, an icon by name
            f: p["enum"][n % len(p["enum"])] if "enum" in p else ["sun", "tree", "heart", "book"][n % 4]
            for f, p in schema["properties"].items()
            if "enum" in p or "pattern" in p
        }
        if "text" in schema["properties"]:
            return {"text": f"{case.slug} fact {'abcdefgh'[n % 8]}{'abcdefgh'[n // 8]}", **picks}  # new words
        if "steps" in schema["properties"]:
            return {"steps": ["Look", "Think"], **picks}
        return {"shows": f'a doodle of "{case.slug}"', **picks}

    slots = {k: slot(k, v) for k, v in shots.items()}
    return {"lines": lines, "shots": slots} if req["step"] == "fix" else slots


def run_case(
    case: Case, model: str, *, fake: bool = False, root: Path | None = None, think: bool = True
) -> Score:
    """Write the case's plan (fake model in-process, else `studio write` on Ollama) and score it."""
    with tempfile.TemporaryDirectory(prefix=f"writer-eval-{case.slug}-") as tmp:
        root = root or Path(tmp)
        project = setup(case, root, model or ("fake" if fake else ""))
        trace = root / f"{case.slug}.trace.jsonl"  # per case: a kept run holds several
        start, failed = time.monotonic(), ""
        if fake:
            for _ in range(40):  # as STEPS_MAX in scripts/studio/write.mjs
                req = next_step(project / "write")
                if "step" not in req:
                    failed = req.get("error", "")
                    break
                (project / "write" / req["file"]).write_text(json.dumps(fake_answer(case, req)), "utf8")
        else:
            env = {**os.environ, "STUDIO_PROJECTS_DIR": str(root), "STUDIO_TRACE": str(trace)}
            args = ["node", str(STUDIO), "write", case.slug, *(["--model", model] if model else [])]
            args += [] if think else ["--no-think"]
            try:
                r = subprocess.run(
                    args, env=env, cwd=ROOT, capture_output=True, encoding="utf8", timeout=TIMEOUT
                )
                out = (r.stdout + r.stderr)[-400:]
                failed = f"write exited {r.returncode}: {out}" if r.returncode else ""
            except subprocess.TimeoutExpired:  # score what it left; the other cases still run
                failed = f"write timed out after {TIMEOUT} s"
        s = score(case, project, time.monotonic() - start, trace)
        s.error = failed or s.error  # the run's own failure, not "no plan.json"
        return s


def score(case: Case, project: Path, seconds: float, trace: Path) -> Score:
    """Score the plan the writer left against the targets of writer plan 2.3."""
    totals = summarize(read_spans(trace)[0]).total
    s = Score(case=case.slug, seconds=round(seconds, 1), llm_calls=totals.spans, gold_total=len(case.gold))
    s.tokens_in, s.tokens_out = totals.tokens_in, totals.tokens_out
    w = project / "write"
    saved = [f for f in w.glob("*.json") if ".bad-" not in f.name and f.stem not in NOT_ANSWERS]
    s.answers = len(saved) + len(list(w.glob("*.bad-*.json")))  # every step's answer: format, script.b2 ...
    s.rejected = len(list(w.glob("*.bad-*.json")))
    try:
        plan = json.loads((project / "plan.json").read_text("utf8"))
        s.problems = json.loads((w / "done.json").read_text("utf8")).get("problems", [])
    except (OSError, ValueError) as e:
        s.error = str(e)[:300]
        return s
    s.plan_written = True
    curly = str.maketrans({"\u2019": "'", "\u201c": '"', "\u201d": '"'})  # as write.py reads them
    lines = [str(sh["say"]).translate(curly) for sh in plan["shots"] if sh.get("say")]
    slot = ("text", "steps", "shows")  # the slot layer's fields; fixed layers (bg, caption) have none
    tops: list[dict[str, Any]] = [
        next((x.get("params", {}) for x in sh["layers"] if set(x.get("params", {})) & set(slot)), {})
        for sh in plan["shots"]
        if sh.get("layers")
    ]
    quotes = [" ".join(re.findall(r'"([^"]*)"', str(p.get("shows", "")).translate(curly))) for p in tops]
    shown = [  # as write.py: words as written, steps joined, a scene's quoted words
        str(p["text"]) if "text" in p else " ".join(map(str, p["steps"])) if "steps" in p else q
        for p, q in zip(tops, quotes, strict=True)
    ]
    screen = " ".join(shown).translate(curly)
    said = " ".join(lines)
    total = word_count(said)
    s.words_per_sec = round(total / float(plan["story"]["targetSec"]), 2)
    s.pace_ok = PACE[0] <= s.words_per_sec <= PACE[1]
    s.banned_found = [b for b in BANNED if b in said.lower()]
    first = re.split(r"(?<=[.?!])\s", said.strip(), maxsplit=1)[0]
    s.hook_words = word_count(first)
    s.hook_ok = s.hook_words <= HOOK_WORDS and not any(first.lower().startswith(b) for b in BANNED)
    promise = [x for x in _norm(plan["story"]["corePromise"]).split() if len(x) > 3]
    before = 0
    for line in lines:
        if promise and sum(x in _norm(line).split() for x in promise) >= 0.6 * len(promise):
            s.promise_at = round(before / max(total, 1), 2)
            break
        before += word_count(line)
    text = f"{said} {screen}"
    s.gold_used = sum(all(re.search(k, text, re.I) for k in g.keys) for g in case.gold)
    known = _numbers(" ".join([case.brief, *(f"{x.title} {x.text}" for x in case.sources)]))
    s.unsourced = sorted(_numbers(text) - known)
    s.false_found = [f for f in case.false_claims if re.search(f, text, re.I)]
    return s


def _share(n: int, of: int) -> str:
    return f"{n}/{of} ({round(100 * n / of) if of else 0}%)"


def report(scores: list[Score], meta: dict[str, str]) -> str:
    """One table per part with its target from the writer plan, then one row per case."""
    n, ok = len(scores), [s for s in scores if s.plan_written]
    answers = sum(s.answers for s in scores)
    promised = sum(s.promise_at is not None and s.promise_at <= PROMISE_BY for s in ok)
    numbers, wrong = sum(len(s.unsourced) for s in scores), sum(len(s.false_found) for s in scores)
    hooks, paced = _share(sum(s.hook_ok for s in ok), n), _share(sum(s.pace_ok for s in ok), n)
    gold = _share(sum(s.gold_used for s in scores), sum(s.gold_total for s in scores))
    valid = _share(answers - sum(s.rejected for s in scores), answers)
    parts = [
        ("P-7 hook", f"first sentence <= {HOOK_WORDS} words, no banned opener: 100%", hooks),
        ("P-8 script", f"{PACE[0]}-{PACE[1]} words/s in >= 95%", paced),
        ("P-8 script", "0 banned phrases", str(sum(len(s.banned_found) for s in scores))),
        ("P-8 script", f"promise by {PROMISE_BY:.0%} in 100%", _share(promised, n)),
        ("P-3 facts", "gold facts used (recall >= 80% once facts are extracted)", gold),
        ("P-10 claims", "0 unsourced numbers, 0 known-wrong claims", f"{numbers} numbers, {wrong} claims"),
        ("P-18 models", ">= 99% answers valid first try", valid),
        (
            "P-18 models",
            f"plan written in <= {PLAN_SEC // 60} min",
            _share(sum(s.seconds <= PLAN_SEC for s in ok), n),
        ),
    ]
    lines = [f"Writer eval, {meta['date']}: model `{meta['model']}`, commit `{meta['commit']}`.", ""]
    lines += [
        "| part | target | result |",
        "|---|---|---|",
        *(f"| {p} | {t} | {r} |" for p, t, r in parts),
        "",
    ]
    lines += [
        "| case | plan | words/s | hook words | promise at | gold | unsourced | wrong claims | banned "
        "| time (s) | tokens in/out | error |",
        "|" + "---|" * 12,
    ]
    for s in scores:
        found = [", ".join(x).replace("|", "/") or "-" for x in (s.unsourced, s.false_found, s.banned_found)]
        error = (s.error.strip().splitlines() or ["-"])[-1][:80].replace("|", "/")
        row = [s.case, "yes" if s.plan_written else "no", s.words_per_sec, s.hook_words, s.promise_at]
        row += [f"{s.gold_used}/{s.gold_total}", *found, s.seconds, f"{s.tokens_in}/{s.tokens_out}", error]
        lines.append("| " + " | ".join(map(str, row)) + " |")
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> None:
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0] if __doc__ else None)
    ap.add_argument("--model", default="", help="Ollama model (default: the studio's, or STUDIO_MODEL)")
    ap.add_argument("--case", default="", help="run one case by slug")
    ap.add_argument("--fake", action="store_true", help="a canned model, no Ollama (tests the harness only)")
    ap.add_argument("--no-think", action="store_true", help="the model answers without reasoning first")
    ap.add_argument(
        "--keep", action="store_true", help="keep each case's project (write/REPORT.md) in out/evals/<run>/"
    )
    args = ap.parse_args(argv)
    cases = [c for c in load_cases() if not args.case or c.slug == args.case]
    if not cases:
        ap.error(f"no case named {args.case!r} in {CASES}")
    now = datetime.now(UTC)
    model = "fake" if args.fake else args.model or os.environ.get("STUDIO_MODEL") or "per-step"
    name = f"{now:%Y-%m-%d-%H%M%S}-writer-{re.sub(r'[:/]', '-', model)}" + (
        "-no-think" if args.no_think else ""
    )
    RESULTS.mkdir(parents=True, exist_ok=True)
    while True:  # reserve the run's file: never overwrite another run's
        try:
            (RESULTS / f"{name}.json").open("x").close()
            break
        except FileExistsError:
            name += "-again"
    commit = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True, cwd=ROOT)
    meta = {
        "date": f"{now:%Y-%m-%d}",
        "model": model,
        "commit": commit.stdout.strip(),
        "think": "off" if args.no_think else "on",
    }
    scores: list[Score] = []
    md = ""
    for c in cases:
        print(f"[writer eval] {c.slug}...", flush=True)
        keep = (
            ROOT / "out" / "evals" / name if args.keep else None
        )  # the run's own folder (out/ is not in git)
        scores.append(run_case(c, args.model, fake=args.fake, root=keep, think=not args.no_think))
        # Saved after every case: a run stopped partway keeps what it finished.
        write_text(
            RESULTS / f"{name}.json",
            json.dumps({"meta": meta, "scores": [s.model_dump() for s in scores]}, indent=2) + "\n",
        )
        md = report(scores, meta)
        write_text(RESULTS / f"{name}.md", md)
    print(md)


if __name__ == "__main__":
    main()
