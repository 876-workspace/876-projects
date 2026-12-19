# Our machines and orchestrators on Rex

Issue: PROJ-996
Machines: powerhouse and hz-main (Rex 1.0.1 installed on both 2026-12-19; hz-main's user service needed `XDG_RUNTIME_DIR=/run/user/0`). Repository: local config only, plus the plan's `reports/`. Code defects found become Issues.
Prerequisites: Phases 4 and 5 merged; eight76 rebuilt on both machines.

## Objective

All our work runs on Rex: delegated workers and orchestrator sessions.

## Steps

1. Both machines: set the machine runtime to `rex`; `eight76 doctor` shows Rex supported and the forwarder healthy.
2. Run `rex skill` for each harness account we use (claude, claude2, claude3, codex, agy accounts, opencode) so agents know they run in Rex.
3. Orchestrators: start new orchestrator sessions inside Rex (`rex new orchestrator-<name> -- claude …`); confirm they show in Live View with their block (D09).
4. Delegate all work through Rex for two weeks. Record per day: launches, launches refused or held (target zero), false running states, missed exits, orphaned processes, quota failures found by trying and how fast.
5. Report with the table. If the Goal's success measures hold, record the decision to start Phase 10; otherwise file an Issue per failure class.

## Report

The table, the recommendation, Issues filed.
