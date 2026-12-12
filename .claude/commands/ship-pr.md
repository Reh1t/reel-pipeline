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
8. Commit with a plain message (what and why). If the CodeRabbit CLI is installed and signed in, run
   `coderabbit review --agent --committed --base main` and handle each finding as in step 11.
9. Show the user the diff summary and a PR body: what, why, not included, how verified (5-10 lines, no hype).
10. Push and run `gh pr create` only after the user says so. Then comment `@coderabbitai review` on the PR
    (alone on its line: this repo has under 10 stars, so CodeRabbit does not start on its own).
11. When CI, the Claude review and CodeRabbit have finished, read every comment
    (`gh api --paginate repos/{owner}/{repo}/pulls/<n>/comments`, `.../issues/<n>/comments` and `.../pulls/<n>/reviews`;
    without `--paginate` only the first 30 come back). For each finding:
    - real: fix it in a new commit and reply with the commit;
    - wrong or out of scope: reply with the reason in one or two sentences (no silent dismissals).
    Then comment `@coderabbitai review` again for the new commits.
12. Merge only when the user has said to, CI is green and no finding is left unanswered.
