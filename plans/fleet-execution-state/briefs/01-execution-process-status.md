# Execution process status that follows the worker process

Issue: PROJ-268
Repository: /root/wt/fleet-execution-state (branch fix/fleet-execution-state). Edit only there. Do not commit.

Read `AGENTS.md`, then the handbook for the report. Read PROJ-268 and its two comments in 876 Projects.

## Problem

The server stores an agent session and an execution process status separately. `projects_session end` ends
the session (`agent-sessions/ended`), but the process status stays `connected`. The fleet board,
`eight76 children`, `eight76 wait` and `fleet-reap` read the process status, so finished workers show as
ghosts. On 2026-12-02 eight finished INV-251 workers stayed `connected` with no live process.

Related symptoms in the same issue:
1. A worker launched with `eight76 delegate` on foxy-boxy is recorded with the parent's machine (hz-main).
2. A worker queued for memory (`INSUFFICIENT_MEMORY`) drops off the fleet board.
3. A hold reason reads `memory pressure 89.78% (limit <20%)`: the limit is inverted or mislabelled.

Start from `apps/api/src/modules/agent-sessions/`, `apps/api/src/modules/delivery/delivery.repository.ts`,
`cli/src/daemon/engine.ts`, `cli/src/daemon/wait-health.ts` and `sdk/src/agent-daemon/format.ts`.

## Requirements

1. Ending a session (any outcome) moves its execution's process status to a terminal value in the same
   transaction. Final execution reports do the same.
2. The daemon reports a worker's process exit (exit code or signal) to the server; the execution leaves
   `connected` within one daemon tick, and a process gone without a report ends as `failed` with the reason.
3. A worker records the machine it runs on, not its parent's.
4. Queued workers appear on the board with their hold reason; the memory-pressure message states the real
   threshold.
5. Tests for each rule. Run the scoped API, CLI and SDK tests and typecheck; report the commands and results.
