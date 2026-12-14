# 0005. What was cut

Status: accepted.

## Context

The studio is a local tool for one person, at $0. Server-grade parts would make it look bigger and work worse for
that person.

## Decision

Left out on purpose, each with what replaces it and when to revisit:

| Cut | Instead | Revisit when |
| --- | --- | --- |
| A database server | Files per project, a file lock per project, the event log as the source of truth | Several people or machines share projects |
| Cloud models and paid APIs | Local Ollama, Kokoro, ComfyUI; cost is $0.00, tokens are still counted | Never for the runtime; it's a product rule |
| Accounts and multi-user auth | One person per machine; a token per API run for the approve page | The studio is served to more than one person |
| A job queue and worker processes | Builds are watched from a thread in the serving process (`jobs.py` says so in a `shortcut:` note) | Several API processes serve the same projects |
| Evals in CI | The draft-stage evals need Ollama and a GPU, so they run by hand; CI tests the scoring with a fake writer | A GPU runner is available |

## Consequences

- No database or queue to run. Drafting needs a local Ollama server (`ollama serve`); the other tools are in the
  [README's prerequisites](../../README.md#prerequisites).
- If the serving process dies mid-build, the run stays `building` until someone cancels it. That works from a new
  process (`test_a_new_process_can_cancel_a_build_it_did_not_start`), but only the run's record: a worker the dead
  process left running has to be stopped by hand, because the new process has no handle to it.
- None of these is hidden: each is in this table, and the code marks its shortcut where one exists.
