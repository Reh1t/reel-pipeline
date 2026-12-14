# 0004. The workers stay as they are

Status: accepted. Carried by #29, #30, #39.

## Context

The studio's stages already worked: Node writes and checks storyboards and renders with Remotion, Python makes the
voice, images and master and measures QA. The new core is Python. Porting the stages, or their checks, would mean
weeks of work and two copies of each rule that would drift apart.

## Decision

- The core runs the stages as subprocesses and never re-implements them. Builds run `node scripts/studio.mjs build`
  as a watched job (`jobs.py`); compose and revise run the same way, under a `.stage-running` marker that makes saves
  and builds wait.
- Storyboard checks stay in Node. Python calls `scripts/studio/check.mjs`, which prints the result as JSON, and
  validates that JSON with a Pydantic model, so a change on the Node side fails loudly in Python instead of being
  misread.

## Consequences

- Each rule lives in one place, in one language.
- Two languages in one repo: Node tests and pytest both run in CI.
- A subprocess call costs time (Node starts on every check), which is fine for a person-paced tool.
- Stages write `storyboard.json` without the store's lock; the service refuses an edit if the file changed while it
  was checking (`STALE`) instead of overwriting it.
