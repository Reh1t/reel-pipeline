# 0003. A hash-chained event log

Status: accepted. Carried by #26, #30, #32.

## Context

With agents and people changing the same project, "what happened, and who did it" has to be answerable later, and
an edited history has to be noticed. A status field that gets overwritten can't do either.

## Decision

Every command is an event in `out/projects/<slug>/events.jsonl`, whether it was accepted or refused:
sequence number, time, actor, surface, command, accepted, reason, state before and after, payload. Each event stores
the hash of the event before it (`prev_event_hash`) and its own hash, SHA-256 over the event's canonical JSON.

- A project's state is the replay of its events; there is no separate status to drift.
- `verify_chain` recomputes every hash. `get_audit_log` reports `chain_ok`.
- Policy verdicts are logged with the policy version they ran under, so editing `policy.yaml` never rewrites what
  past events meant (#32).
- Build events name their run (`run_id`), so a late report from an old run can't end a new one (#30).
- Appends happen under a per-project file lock, so two processes can't interleave events.

## Consequences

- Refusals are visible: an agent's refused edit or approve is in the log with the reason.
- The chain shows that history was edited, not who edited it; anyone with write access to the folder can rewrite the
  whole file and its hashes. It's a tamper alarm for a local tool, not a signed ledger.
- The log only grows. For one person's projects that's small; it would need compaction at much larger scale.
