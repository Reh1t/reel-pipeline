---
description: Take one issue from failing test to a reviewed, CI-ready PR
argument-hint: <issue number>
---

Ship issue #$ARGUMENTS as one small PR.

1. `gh issue view $ARGUMENTS`. Restate the acceptance bullets.
2. Plan: list the files, callers, tests and fixtures the change must reach. Stop and ask if it will exceed 500 lines.
3. Branch from `main`: `git switch -c <type>/<short-name> main`.
4. Write the failing test(s) first and run them to see them fail.
5. Make the smallest change that passes. Merge duplicates you touch instead of adding another copy.
6. Run `/verify`. Fix everything it reports.
7. Review your own diff for bugs and for code that does not need to exist; fix what you find.
8. Commit with a plain message (what and why). Show the user the diff summary and a PR body:
   what, why, not included, how verified (5-10 lines, no hype).
9. Push and run `gh pr create` only after the user says so.
