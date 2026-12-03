# Finishing the worker state and Run status changes

Issues: PROJ-268, PROJ-266
Repository: /root/wt/fleet-execution-state (branch fix/fleet-execution-state). Edit only there. Do not commit.

Phases 1 and 3 (Briefs 01 and 03 in this folder) were started by workers that stopped partway: Phase 1 ran
out of quota, Phase 3 finished its own scope but the API typecheck failed. Their uncommitted changes
(about 43 files) are in the tree. Do not start over and do not revert their work.

## Tasks

1. Read Briefs 01 and 03 and `git diff` of the tree. List which requirements of each are met, partly met or
   missing.
2. Finish every missing requirement of Brief 01 (execution process status follows the worker process,
   correct machine, queued workers on the board, memory-pressure message).
3. Add the guard Phase 3 left out: ending a root orchestrator session never completes or closes a Run that
   other sessions or ready Briefs still belong to. It lives in the agent-session code.
4. Make the API, CLI and SDK typechecks pass (`NODE_OPTIONS=--max-old-space-size=4096`) and run the scoped
   tests of every touched module. Never run the whole suite.
5. Write `plans/fleet-execution-state/reports/05-finish-worker-state-and-run-status.md`: requirement table
   for Briefs 01 and 03, files changed, commands run and results.
