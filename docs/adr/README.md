# Decision records

Each file records one decision: what we chose, why, and what it costs. They were written down on 2026-12-14, after
the code that carries them was merged; each one links the pull requests.

| # | Decision |
| --- | --- |
| [0001](./0001-server-owns-state.md) | The server owns state: every rule runs in `studio_api`, surfaces only call it |
| [0002](./0002-agents-cannot-approve.md) | Agents cannot approve without a person: the person's page, or their time-limited delegation (amended) |
| [0003](./0003-hash-chained-event-log.md) | Every command that reaches the store is an event in a hash-chained log, accepted or refused |
| [0004](./0004-workers-stay-as-they-are.md) | The Node and Python stages stay; the core runs them as subprocesses |
| [0005](./0005-what-was-cut.md) | What was cut: no database server, no cloud, no multi-user auth |

A new decision gets the next number. A changed decision gets a new record that says which one it replaces; old
records stay as they were.
