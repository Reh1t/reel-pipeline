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
   `coderabbit review --agent --committed --base main` (takes 2-15 minutes). Fix real findings in new local
   commits and note the rest with a reason; they go in the PR body. No PR exists yet, so nothing is posted.
9. Show the user the diff summary and a PR body: what, why, not included, how verified (5-10 lines, no hype).
10. Push and run `gh pr create` only after the user says so. Then comment `@coderabbitai review` on the PR
    (alone on its line: this repo has under 10 stars, so CodeRabbit does not start on its own and allows
    about one PR review per hour). If it replies that the review limit is reached, either post a CLI review of
    the PR's current head as a PR comment (run it again if commits came after step 8), or comment
    `@coderabbitai review` again once the wait it states has passed.
11. When CI, the Claude review and CodeRabbit have finished for the PR's current head commit, read every comment
    (`gh api --paginate repos/{owner}/{repo}/pulls/<n>/comments`, `.../issues/<n>/comments` and `.../pulls/<n>/reviews`;
    without `--paginate` only the first 30 come back).
    A red `claude-review` means it found a bug or did not read every file (its comment says which): fix the bug, or
    re-run the check. If its bug is wrong, reply with the reason; the check may then stay red.
    For each finding:
    - real: fix it in a new commit, push it, then reply on the finding with the pushed commit;
    - wrong or out of scope: reply with the reason in one or two sentences (no silent dismissals).
    After pushing fixes (the Claude review reruns on every push by itself), comment `@coderabbitai review` again and go back to the start of this step. If CodeRabbit
    reports its review limit, handle it as in step 10: the CLI review on the new commits, posted as a PR comment,
    or a new request once the stated wait has passed.
12. Merge only when the user has said to, CI is green on the current head (`claude-review` may stay red only as in step 11), both reviews cover the current head,
    and no finding is left unanswered.
