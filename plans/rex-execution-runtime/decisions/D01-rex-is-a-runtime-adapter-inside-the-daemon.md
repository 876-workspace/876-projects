# Rex replaces the eight76 launcher

## Context

The first version of this plan kept the launcher and added Rex inside it. The owner rejected that on 2026-12-19: the launcher has been unreliable exactly where it had the final say (stale quota and memory readings that refused or queued work for about an hour, false `startup_failed`, dropped exits, offline launches without full access). Rex is a full agent execution runtime: start, supervision, exit reporting, live terminals, multi-host access, an agent skill and hook.

## Decision

- Rex starts and owns every worker and orchestrator process on our machines.
- 876 Projects produces a launch recipe (command, env file, label, advice) and never launches, queues or refuses on estimates.
- eight76 keeps read-only helper commands (`models`, `usage`, `fleet`, `recipe`, `wait`) and `delegate` as "recipe, then `rex run`".
- A per-machine forwarder sends Rex events to Projects. The daemon's queue, admission, spawn, pid scanning and tmux attach are removed in Phase 10 once Phase 6 shows Rex holds up.

## Consequences

- No machine-wide memory gate beyond a live crash floor (D12); each worker carries its own memory cap (D06).
- Quota is learned by trying: a worker on an empty account fails within seconds and the forwarder marks the account.
- Organizations on T3 run the recipe through T3 (D14).

## Alternatives considered

- Rex inside the daemon (first version): keeps the gating that failed.
- Remove eight76 entirely: loses the helpers orchestrators need for usage and models.
