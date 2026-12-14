# 0001. The server owns state

Status: accepted. Carried by #25, #26, #27, #28, #39, #41.

## Context

Before the studio API, the review page server (`review.mjs`) saved `storyboard.json` and wrote `approval.json`
itself, and the CLI stages wrote the same files. Each writer had its own idea of the rules. Adding agents as a third
writer would have meant a third copy of every rule.

## Decision

Every rule runs inside `studio_api`, never in a surface's client. `service.py` runs each command: it checks the
policy and the storyboard, and asks the store for the transition. `store.py` holds the state machine and decides
which transitions are allowed, and for whom. The HTTP layer (`app.py`) decides who a request comes from: a person
only with the page's token and origin, otherwise an agent. The other surfaces (MCP server, terminal inbox) only
translate a request into a service call and the answer back. Each command carries who sent it (`actor`) and from
where (`surface`).

The review page became a client of the API (#39, #41): the old server on port 4317 is gone, and the API serves the
page and every save.

## Consequences

- A rule is written once, and every surface gets it: a number with no source is refused the same way over MCP and
  from the browser.
- A new surface is small. The terminal inbox (#50) is one file and no new rules.
- Files can still change outside the API (a CLI stage, a hand edit). The service detects a change to an approved
  storyboard, logs it as a `system` edit and sends the project back to review. Changes in other states are not
  logged as events yet.
