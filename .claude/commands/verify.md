---
description: Run every check CI runs (Node + Python) and report each result
---

Run these from the repo root and report each one as pass or fail with the failing output. Do not stop at the first failure.

1. `npm run lint`
2. `npm run format:check`
3. `npm run validate`
4. `npm test`
5. `uv run --extra dev ruff check studio_api tests`
6. `uv run --extra dev ruff format --check studio_api tests`
7. `uv run --extra dev mypy`
8. `uv run --extra dev pytest`

Then count the lines this branch changes, the way the PR-size gate does:
`git diff --numstat main...HEAD -- . ':!package-lock.json' ':!*.lock' ':!tests/fixtures/**' ':!studio_api/schema/**'` (sum of added + deleted, must be 500 or fewer).
