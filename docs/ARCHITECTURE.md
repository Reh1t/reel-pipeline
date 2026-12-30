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
at once. The Node stages write `storyboard.json` without that lock. While a stage started through the API runs,
saves and builds are refused (`STALE`) and the caller retries. For a stage started from the CLI, the service reads the
file again just before it saves and refuses if it changed; a write that lands in the few milliseconds after that
check can still be overwritten ([ADR 0004](./adr/0004-workers-stay-as-they-are.md)).

## Modules

| Module | Job |
| --- | --- |
| `studio_api/models.py` | Pydantic types for every file and response (project, storyboard, approval, build run), the storyboard hash, `ErrorCode`. Schemas are exported to `studio_api/schema/`. |
| `studio_api/store.py` | The state machine and its transition rules, and the audit log: `events.jsonl`, one hash-chained event per command that reaches the store, accepted or refused. Replays the log to get a project's state. |
| `studio_api/policy.py` | Loads `policy.yaml` and returns one verdict per rule, with the policy version. |
| `studio_api/service.py` | Commands and queries. Checks the policy, asks the store for the transition, and runs the Node stages. The one writer of `approval.json`. |
| `studio_api/jobs.py` | Builds: idempotency keys, a watcher thread per run, cancel, timeout. Cancel stops the whole process tree only in the process that started the build; from another process (HTTP cancelling an MCP build) it records the run as cancelled, and the worker runs until it exits or its own process's timeout stops it. |
| `studio_api/trace.py` | One span per build stage and per local LLM call: time, tokens, cost ($0.00), error code. |
| `studio_api/app.py` | FastAPI on `127.0.0.1:4318`: the JSON API, the review page and the approve page. |
| `studio_api/mcp_server.py` | FastMCP over stdio: 15 tools (an agent can create and draft a project); only `approve_under_delegation` approves, and only under a person's grant. |
| `studio_api/tui.py` | Textual inbox: projects, policy verdicts, recent events. Opens the approve page; can't approve. |
| `studio_api/delegation.py` | A person's time-limited grant that lets an agent approve (`grant`, `revoke`, `status`, `approve`). |
| `studio_api/cli_build.py` | Puts a build started from the terminal on the audit log, with the same checks as an API build. |
| `studio_api/evals.py` | Scores the draft stage against fictional briefs (by hand, needs Ollama). |
| `scripts/studio/` | The Node stages: research, draft, copy edit, compose, revise, build, and `check.mjs`, the storyboard checks Python calls. |

## A project on disk

`out/projects/<slug>/` (or `STUDIO_PROJECTS_DIR`):

```text
project.json        product, reference, idea, look
research/           the sources every spoken number must come from
storyboard.json     the scenes; written by the stages and by edits through the API
approval.json       written when a person approves (or an agent, under their delegation); holds the hash
events.jsonl        the audit log: each command that reached the store, who sent it, from where, accepted or refused, why
runs/<run_id>.json  one build: stages, state, error;  runs/<run_id>.trace.jsonl: its spans
```

## Life of one project

1. `draft`: the local model writes `storyboard.json` from the research. State: `drafting`.
2. Edits (`edit_scene` over MCP, saves from the review page) go through the service. The policy runs on each one;
   a spoken number with no source in `research/` is refused with `UNSOURCED_CLAIM`, and the refusal is logged.
3. `request_approval` moves the project to `in_review` and returns the approve page's URL. A plan's shots are judged
   here, at `approve` and before a build (not on each `edit_plan`): what they say, and the numbers they show.
4. A person opens `/approve/<slug>` and clicks Approve. The page sends the hash of the storyboard it showed and a
   per-run token; the store refuses anyone but a human. The approval covers that hash only. State: `approved`.
5. `start_build` checks the approval against the current storyboard, then runs `node scripts/studio.mjs build` as a
   watched subprocess. A repeated key returns the same run. State: `building`, then `built` or `failed`.
6. `get_qa_report` and `get_audit_log` show the result and the full history; `chain_ok` says the log is intact.

Any change to an approved storyboard voids the approval: through the API it's an edit; outside the API (a stage, a
hand edit) the service notices on the next `get_storyboard`, edit or save, `run_stage` (compose, revise),
`request_approval`, `approve` or `start_build`; it logs a `system` edit and sends the project back to review. Other
operations (`list_projects`, `check_renderable`, `explain_policy`, the audit log and build queries) don't check, so
until a synchronizing operation runs, a project can still show as approved.

## Errors

One list of codes (`ErrorCode` in `models.py`), the same over HTTP (problem JSON) and MCP. A test fails if a code
has no test that names it.

## Tests

`tests/` (pytest) covers each module, the HTTP and MCP surfaces, and one agent-driven scenario over MCP from the
first read to a verified audit log (`tests/test_agent_scenario.py`). Node tests cover the stages. CI runs both on
every pull request; the evals run by hand.
