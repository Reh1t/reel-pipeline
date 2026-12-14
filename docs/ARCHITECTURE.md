# Architecture

NollaFrame's studio turns a product, a reference video and an idea into an approved storyboard and then a video, on
one machine, at $0. This page shows how the parts fit. Commands and options are in the [README](../README.md); the
reasons behind each choice are in the [decision records](./adr/).

## The shape

```text
 surfaces (each its own process)                 core: studio_api/ (Python)
 ┌────────────────────┐  stdio  ┌──────────────┐
 │ Claude Code        │────────▶│ mcp_server.py│──┐
 │ (or any MCP agent) │         │ no approve   │  │
 └────────────────────┘         └──────────────┘  │   ┌──────────────────────────────────────────┐
 ┌────────────────────┐  HTTP   ┌──────────────┐  │   │ service.py   the only place rules run     │
 │ browser:           │────────▶│ app.py       │──┼──▶│ policy.py    policy.yaml, versioned       │
 │ /review, /approve  │         │ token+origin │  │   │ store.py     states + hash-chained log    │
 └────────────────────┘         └──────────────┘  │   │ jobs.py      build runs                   │
 ┌────────────────────┐                           │   │ trace.py     spans, tokens, error codes   │
 │ terminal inbox     │───────── tui.py ──────────┘   │ models.py    Pydantic types + JSON schemas│
 └────────────────────┘                               └───────────────────┬──────────────────────┘
                                                                          │ subprocess
                                          node scripts/studio.mjs (draft, compose, revise, build)
                                          node scripts/studio/check.mjs (storyboard checks)
                                          python pipeline/*, scripts/qa/* (voice, images, mastering, QA)
```

Every surface creates its own `Service` over the same project folders. They never talk to each other; they share
files. The store's per-project lock (a file lock) keeps two API processes from writing a project's events and files
at once. The Node stages write `storyboard.json` without that lock, so the service checks the file again before it
saves and refuses (`STALE`) if a stage changed it ([ADR 0004](./adr/0004-workers-stay-as-they-are.md)).

## Modules

| Module | Job |
| --- | --- |
| `studio_api/models.py` | Pydantic types for every file and response (project, storyboard, approval, build run), the storyboard hash, `ErrorCode`. Schemas are exported to `studio_api/schema/`. |
| `studio_api/store.py` | The state machine and the audit log: `events.jsonl`, one hash-chained event per command, accepted or refused. Replays the log to get a project's state. |
| `studio_api/policy.py` | Loads `policy.yaml` and returns one verdict per rule, with the policy version. |
| `studio_api/service.py` | Commands and queries. Checks the policy, asks the store for the transition, and runs the Node stages. The one writer of `approval.json`. |
| `studio_api/jobs.py` | Builds: idempotency keys, a watcher thread per run, cancel (the whole process tree), timeout. |
| `studio_api/trace.py` | One span per build stage and per local LLM call: time, tokens, cost ($0.00), error code. |
| `studio_api/app.py` | FastAPI on `127.0.0.1:4318`: the JSON API, the review page and the approve page. |
| `studio_api/mcp_server.py` | FastMCP over stdio: 12 tools, none of them approves. |
| `studio_api/tui.py` | Textual inbox: projects, policy verdicts, recent events. Opens the approve page; can't approve. |
| `studio_api/evals.py` | Scores the draft stage against fictional briefs (by hand, needs Ollama). |
| `scripts/studio/` | The Node stages: research, draft, copy edit, compose, revise, build, and `check.mjs`, the storyboard checks Python calls. |

## A project on disk

`out/projects/<slug>/` (or `STUDIO_PROJECTS_DIR`):

```text
project.json        product, reference, idea, look
research/           the sources every spoken number must come from
storyboard.json     the scenes; written by the stages and by edits through the API
approval.json       written only after a person approves; holds the storyboard hash it covers
events.jsonl        the audit log: who did what, from which surface, accepted or refused, and why
runs/<run_id>.json  one build: stages, state, error;  runs/<run_id>.trace.jsonl: its spans
```

## Life of one project

1. `draft`: the local model writes `storyboard.json` from the research. State: `drafting`.
2. Edits (`edit_scene` over MCP, saves from the review page) go through the service. The policy runs on each one;
   a spoken number with no source in `research/` is refused with `UNSOURCED_CLAIM`, and the refusal is logged.
3. `request_approval` moves the project to `in_review` and returns the approve page's URL.
4. A person opens `/approve/<slug>` and clicks Approve. The page sends the hash of the storyboard it showed and a
   per-run token; the store refuses anyone but a human. The approval covers that hash only. State: `approved`.
5. `start_build` checks the approval against the current storyboard, then runs `node scripts/studio.mjs build` as a
   watched subprocess. A repeated key returns the same run. State: `building`, then `built` or `failed`.
6. `get_qa_report` and `get_audit_log` show the result and the full history; `chain_ok` says the log is intact.

Any change to an approved storyboard voids the approval: through the API it's an edit; outside the API (a stage, a
hand edit) the service notices on the next command, logs it as a `system` edit and sends the project back to review.

## Errors

One list of codes (`ErrorCode` in `models.py`), the same over HTTP (problem JSON) and MCP. A test fails if a code
has no test that names it.

## Tests

`tests/` (pytest) covers each module, the HTTP and MCP surfaces, and one agent-driven scenario over MCP from the
first read to a verified audit log (`tests/test_agent_scenario.py`). Node tests cover the stages. CI runs both on
every pull request; the evals run by hand.
