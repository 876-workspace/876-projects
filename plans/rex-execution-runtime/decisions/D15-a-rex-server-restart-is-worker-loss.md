# A Rex server restart is worker loss

## Context

Phase 1 (rows 9 and 10): restarting or stopping `rex.service` kills every running worker, even one in its own systemd scope, and sends no `child_exited`. After the restart, each block comes back with the same id and label but a fresh shell. Events have no replay or cursor (row 8). With `--keep-open`, a block keeps its exit (`rex wait`, `process.last_exit`) after the program ends.

## Decision

- Every worker runs with `--keep-open` and the exit-file wrapper; the forwarder reads `rex wait` or `process.last_exit`, records the exit, then closes the block.
- A session is the same worker only if block id **and** child pid (from `rex block call process` right after creation) match. A label match alone is never enough.
- A Rex server restart ends every running session as `lost` (detail: Rex server restarted) and the restart is a new attempt.
- Rex is upgraded or restarted only when the board shows no running worker on that machine. `eight76 doctor` warns when a Rex upgrade is pending.
- Recipes run harnesses so they leave no detached children holding the terminal (row 11).

## Consequences

The daemon's advantage that workers survive its restart does not carry over to Rex restarts. The forwarder itself can restart freely; only the Rex server cannot.
