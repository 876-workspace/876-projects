---
target: Fleet / Orchestrator digest
status: draft, unpublished
---

# The orchestrator digest

An orchestrator sees what the fleet is doing without asking a model or polling.

## What it contains

At most 14 lines plus a revision line, under about 300 tokens:

- one line per machine: state, running and waiting requests, free memory
- one `Accounts:` line
- up to 5 claims in your projects, or whose paths overlap yours
- up to 3 of your own queued requests, and a count of others'

You see claims only for Projects you can read. Others' requests appear as a count.

## When you get it

- **Session start**, for a root session only. Workers and sub-agents never receive it.
- **Each prompt**, only if the revision has moved. It is re-read at most every 60 seconds. The revision ignores noise, such as memory changing by less than a gigabyte.
- **`projects_context`**: pass the last revision as `fleet`. The same revision returns `No relevant changes`. A known older revision returns only `+` and `-` lines. An unknown one returns a fresh digest. The last 16 digests are kept to answer this.

`delegate.start` also returns a placement line: "Placed on hz-main (running)" or "Waiting on hz-main: MEMORY_PRESSURE (…)".

## Waiting for a change

```
eight76 wait --fleet [--on claim|execution|account|machine] [--timeout <t>]
```

This is a CLI process that wakes once on a claim started or released, an account's quota exhausted, a machine offline, or an execution admitted or blocked. Routine samples never wake it. No agent turn is used while waiting.
