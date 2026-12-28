# CLAUDE.md

Read `AGENTS.md` first: it holds the product rules (studio flow, only the user approves, facts come from research,
QA is measured). This file holds how we change the code.

## Priority when instructions conflict
1. What the user says in the conversation.
2. This file and `AGENTS.md`.
3. Personal memory and tool defaults.

## Hard rules
- **A person approves first.** Never write `approval.json` or call the approve page on the user's behalf. Agents request
  approval; an agent approves only while the person's delegation is active (`python -m studio_api.delegation grant`),
  and only through `approve_delegated` (the MCP tool `approve_under_delegation`), which the log records as the agent's.
  Agents never run `delegation grant`.
- **Local and $0.** No cloud models or paid APIs in the runtime.
- **Never delete user outputs** (renders, takes, projects). New results get a version or timestamp in the name.
- **Commit, push, open issues or PRs only when the user asks.**

## How a change is made
1. One GitHub issue per change, with 3-6 acceptance bullets. The issue is the spec.
2. Plan first: read the files the change touches and list every caller, test and fixture it must reach.
3. Write the failing test, then the smallest change that passes it.
4. Fix root causes: if a value or helper exists twice, merge it into one place.
5. Run `/verify` (all checks below) before every commit.
6. Two AI reviewers read every PR: the Claude review (automatic) and CodeRabbit (comment `@coderabbitai review`;
   its rules are in `.coderabbit.yaml`). Answer every finding with a fix or a reason; `/ship-pr` has the steps.
7. One PR per change, **500 changed lines or fewer** (lockfiles, `tests/fixtures/`, generated `studio_api/schema/` and eval output `evals/results/` excluded; CI enforces it).
   PR body: what, why, what is not included, how it was verified. Plain words, 5-10 lines.
   No unrelated files (lockfile churn, CI tweaks, scratch files).

## Checks (CI runs the same)
- Node: `npm run lint` (eslint on `src` + `scripts`, `tsc`), `npm run format:check`, `npm run validate`, `npm test`
- Python (`studio_api/`, `tests/`): `uv run --extra dev ruff check studio_api tests`,
  `uv run --extra dev ruff format --check studio_api tests`, `uv run --extra dev mypy`, `uv run --extra dev pytest`

## Where things go
- `studio_api/`: typed domain, state, audit log, API and MCP surfaces (Python, Pydantic, mypy strict).
- `scripts/`: Node CLIs and pipeline stages (run as workers). `pipeline/`: Python media stages.
- `src/`: Remotion compositions and the motion kit. Films in `src/motion/films/<slug>/` (client films stay out of git).
- Docs that should be public: `docs/ARCHITECTURE.md`, `docs/WALKTHROUGH.md`, `docs/adr/`, `docs/REVIEWING_CONTRIBUTIONS.md`,
  `docs/templates/`. Other `docs/` files are private plans.
