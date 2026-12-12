---
description: Draft a GitHub issue (the spec for one PR) from a short description
argument-hint: <what should change>
---

Draft one GitHub issue for: $ARGUMENTS

1. Read the code this touches first. Name the files.
2. Write: a one-line title; **Why** (2-3 sentences); **Acceptance** (3-6 checkable bullets, at least one is a test);
   **Not in scope** (what this change will not do).
3. Estimate changed lines. Over 500: split into several issues.
4. Show the draft. Create it with `gh issue create` only after the user says so.
