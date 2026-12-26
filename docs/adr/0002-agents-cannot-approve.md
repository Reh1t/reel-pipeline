# 0002. Agents cannot approve

Status: accepted. Carried by #26, #28, #31.

## Context

Agents drive the studio: they read, edit, request approval and start builds. The one step that must stay with a
person is saying "yes, render this". A rule in a prompt ("don't approve") is a request, not a control.

## Decision

- **No approve tool** (amended below: one delegated tool). The MCP server exposes 12 tools and none of them approves. `request_approval` returns the
  approve page's URL for a person. A test fails if the tool list changes or a tool name contains "approve" (other
  than `request_approval`).
- **Approval needs a person's page.** `POST /api/projects/<slug>/approve` needs a token made fresh each time the API
  starts (`secrets.token_hex(16)`), which only the review and approve pages carry, sent as JSON to the API's own
  host. If the request has an `Origin` header it must be the page's own; a request without one is judged by the
  token. A request without the token is treated as an agent, and the store refuses (and logs) an approve from anyone
  but a human.
- **Approval covers what the person saw.** The page sends the hash of the storyboard it showed. If the storyboard
  changed since, the approval is refused (`STALE`). Any later edit voids it. A build is refused two ways: a change
  made outside the API sends the project back to review first, so the build is an illegal transition
  (`ILLEGAL_TRANSITION`); otherwise the approval's hash must match the current storyboard (`NOT_APPROVED`).

## Amendment (2026-12-26): delegation, a person first

The owner asked to let an agent approve while they are away. A person runs `python -m studio_api.delegation grant
--hours N` (24 at most). While that grant lasts, `approve_delegated` (CLI, or the MCP tool `approve_under_delegation`,
the one tool besides `request_approval` with "approv" in its name) approves after every check above. The event
is the agent's and carries the grant; `approved_by` is `agent`. Without a live grant the call is refused (`FORBIDDEN`)
before any state change. Image sheets stay person-only. The limit below applies to the grant file too.

## Consequences

- An agent can do everything up to the approval, and nothing past it without a person's click.
- **The limit, stated plainly:** this stops approval through the studio's tools and from other websites. It does
  not sandbox a process that already has shell access to the machine, which could open the page like a browser does.
  That would need the agent to run in a sandbox, which is outside this project. The same note is in `studio_api/app.py`.
