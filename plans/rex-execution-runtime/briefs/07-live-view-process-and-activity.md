# Process state and agent activity shown separately in Live View

Issue: PROJ-997
Repository: 876-projects, branch `feat/live-view-process-activity` from `main` after the adaptive layer (PROJ-902) and the product module registry (PROJ-822) merge. Do not commit.
Decisions: D02, D09. Design: build only with the adaptive components (`PageHeader`, `ResourceList`, `RecordDetail.Header`, `useSizeClass()`); do not change visual design beyond what those components give. Design changes go to the owner.
Read `sdk/src/runtime/display-state.ts` and `sdk/src/runtime/capabilities.ts` first.

## Objective

Every agent row and session page shows two separate facts: what the process is doing and what the agent is doing.

## Target shape

| Fact | Values | Source |
| --- | --- | --- |
| Process | running, exited with code N, unreachable, unknown | daemon, Rex, T3 |
| Activity | working, blocked, waiting for input, idle, unknown | harness hooks, Rex program status, T3 |

Rules:
- An unreachable machine or Rex server shows "unreachable" with the last seen time; never "ended".
- A harness that does not report activity shows "unknown", never "idle" (capability rule in `capabilities.ts`).
- Exit code shows next to the process state for Rex and process runtimes; T3 shows its own state.
- These facts never change work status (D02).
- Rows live in Live View and Fleet only, both inside the Fleet module; nothing appears when the module is off.

Extend `display-state.ts` with the two facts and their precedence; do not add a parallel table. Update the Live View row, the session detail header and the Fleet agent row to read them.

## Tests

- `display-state` unit tests for every combination above, including stale heartbeat versus newer exit (exit wins) and unreachable machine (no ended state).
- Component tests for the row in phone and desktop size classes.
- Run the changed test files only.

## Report

Files, tests with output, phone and desktop screenshots of a running, an exited and an unreachable worker.
