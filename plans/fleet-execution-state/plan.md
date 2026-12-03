# Worker state, plan Run status and agy model checks

Project: PROJ
Issue: PROJ-268
Goal: Fleet shows machines, accounts and quotas

Owner, 2026-12-03: "fix those issues too", about the defects filed while running INV-251.

## Summary

Three defects make an orchestrator unable to trust what 876 says about its workers. Finished workers stay
`connected` and show as ghosts (PROJ-268). agy launches on an account without the requested model exit at
once and stay `pending` (PROJ-267). A plan Run closes while Briefs are still `ready`, and cannot reopen
(PROJ-266). Each phase fixes one defect, with tests, on branch `fix/fleet-execution-state`.

## Phases

### Phase 1
Execution process status follows the worker process. Brief 01. Covers PROJ-268.

### Phase 2
agy launches check the account's models and fail when the process exits. Brief 02. Covers PROJ-267.
Runs after Phase 1, because both change how a worker exit is recorded.

### Phase 3
Plan Runs stay open while Briefs are ready, and a closed Run reopens on relaunch. Brief 03. Covers PROJ-266.
Runs beside Phase 1; it touches the plans and runs modules only.

### Phase 4
Documentation. Brief 04. Pages on worker state, launch checks and Run status, published with `docs.write`.
