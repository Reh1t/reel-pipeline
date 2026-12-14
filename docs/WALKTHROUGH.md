# Walkthrough: from 0.1.0 to 0.2.0

0.1.0 was a working studio: a CLI and a review page, one person at the keyboard. 0.2.0 puts a typed core under it,
so an agent can drive the whole studio, only a person can approve, and every step is logged and measured. This page
says what was built, what changed from the plan, how the data stays correct, and what broke on the way. The design is
in [ARCHITECTURE.md](./ARCHITECTURE.md); the decisions in [adr/](./adr/).

The work ran as a public sprint, 2026-12-12 to 2026-12-14, in pull requests #10 to #52. The code was written with
Claude Code; a person decided every merge.

## What was in scope

1. **Gates first** (#10-#16): CI on every pull request, strict Python checks (ruff, mypy `--strict`, pytest), a
   500-line limit per PR, two AI reviewers, and the security fixes the first look found.
2. **The core** (#25-#27): typed models, the state machine with a hash-chained log, the service layer.
3. **The surfaces** (#28, #31, #50): the HTTP API with the review and approve pages, the MCP server for agents, the
   terminal inbox.
4. **Builds and rules** (#30, #32-#34): build jobs, guardrails as data (`policy.yaml`), tracing, one list of error
   codes, typed responses.
5. **Proof** (#37, #47, #48): an agent-driven test over MCP in CI, and evals for the model-written draft stage.

## What changed from the plan, and why

- **The service layer was split three ways** (#29, #27, #28). It went over the 500-line limit twice; the limit held.
- **Build jobs came before the MCP server**, so the agent's build tools wrap jobs that exist instead of stubs.
- **No Python copy of the storyboard checks.** Python calls the Node checks through `scripts/studio/check.mjs`, so
  each rule lives in one place ([ADR 0004](./adr/0004-workers-stay-as-they-are.md)).
- **Typed responses slipped a day** and landed on their own (#34).
- **Revise and compose run in the request**, under a `.stage-running` marker, not as background jobs: they take
  seconds to minutes and a person is waiting for them.
- **Evals run by hand**, not in CI: they need Ollama and a GPU. CI tests the scoring with a fake writer.

## How the data stays correct

| Risk | What prevents it | Where |
| --- | --- | --- |
| A crash leaves a half-written file | Writes go to a unique temp file, then replace the target in one step | `models.write_text` (#12, #52) |
| Two API processes write one project | A per-project file lock; readers wait for it too. Node stages don't take it: while one runs through the API, saves get `STALE` | `store.py` (#26), `service.py` |
| History is edited quietly | Hash-chained events; replay re-runs the rules | `store.py` ([ADR 0003](./adr/0003-hash-chained-event-log.md)) |
| A crash cuts a log line in half | The cut-off line is moved aside to its own file (kept) and work goes on | `store.py` (#26) |
| An approval covers content nobody saw | The approve page sends the hash it showed; any later change voids it | `service.py` ([ADR 0002](./adr/0002-agents-cannot-approve.md)) |
| A file changes outside the API | Checked when the storyboard is read or edited, approval is asked or given, or a build starts; an approved storyboard goes back to review | `service.py` (#27) |
| A double click starts two builds | An idempotency key returns the existing run | `jobs.py` (#30) |
| An old build's late report ends a new one | Every build event names its run | `jobs.py` (#30) |
| Changing the rules rewrites the past | Each verdict is logged with the policy version | `policy.py` (#32) |

## Edge cases found and fixed

Each one has a test that failed before the fix.

- **Python and JavaScript write numbers differently** (#25). `2.0` is "2.0" in Python and "2" in JavaScript, and
  `0.00001` is "1e-05" against "0.00001". The approval is tied to a hash of the storyboard, so one character apart
  meant an approval that no longer matched. Python now writes numbers the JavaScript way, tested against real Node
  output.
- **An emoji key sorts differently** (#25): JavaScript compares UTF-16 units, Python code points. Same fix, same test.
- **The review page accepted writes from any website** (#12). Now: Origin and Host checks, JSON only, a size limit,
  and a per-run token for approve.
- **A project named `D:demo` escaped the projects folder** on Windows (#26). Slugs are checked before any path is
  built; the failing test really did write outside its temp folder before the fix.
- **The JSON reader's pattern had lost its backslashes** (#11): `/{[sS]*}/` instead of `/{[\s\S]*}/`, so a model
  reply with prose around the JSON failed. Three copies of the reader became one, with tests. A separate regex
  that CodeQL flagged for missing escaping was fixed in #16.
- **Repeated keys in `policy.yaml` silently dropped a rule** (#32): YAML keeps only the last one. The loader now
  refuses the file.
- **HTTP said `runId` and MCP said `run_id`** for the same build (#34). One test now holds both surfaces equal.
- **The error-code check found two codes no test named** on its first run (#33).
- **A revise added keys the schema doesn't have and locked the project** (#43); found by a live run of the whole flow.
- **Two writers shared one temp file** for a build's run file, and a cancel could be written over (#52). Found as a
  CI failure that looked random.

## Numbers at 0.2.0

Every number here comes from a command you can rerun.

- **Pull requests:** 29 merged (#10 to #52). All within the 500-line limit as CI counts it (lockfiles, fixtures,
  generated schemas and eval results excluded); median 161 changed lines, largest 490.
  `gh pr list --state merged --json number,additions,deletions` and each PR's file list.
- **Tests:** 209 Python, 61 Node. `uv run --extra dev pytest`, `npm test`.
- **CI:** about one minute on `main`.
- **Draft-stage eval:** 4 of 6 fictional briefs pass every check (`qwen3.5:9b`, policy v1). The two misses are in
  the README and in [`evals/results/`](../evals/results/).

## Known limits

- LLM calls made by `studio start` aren't traced; only builds write a trace.
- A storyboard changed outside the API is logged only if the project was approved, and a CLI stage can still
  overwrite a save in the few milliseconds after its last check.
- A cancel from a different process (HTTP cancelling an MCP build) records the run as cancelled but leaves its
  worker running until it ends or times out.
- If the API process dies mid-build, cancelling from a new process fixes the record, not a worker left running
  ([ADR 0005](./adr/0005-what-was-cut.md)).
- Approval is guarded against the studio's tools and other websites, not against a process with shell access
  ([ADR 0002](./adr/0002-agents-cannot-approve.md)).
- Open issues for contributors: captions as SRT/VTT (#17), Linux and macOS reports (#18, #19), other languages (#20),
  a CPU dev container (#21), a before/after scene (#22), the voice-stack upgrade (#24), Piper voices (#2), word timing
  for acronyms (#5), avatar images (#6).
