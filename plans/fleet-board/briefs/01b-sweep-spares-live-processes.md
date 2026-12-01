# Brief 01b: the orphan sweep must spare sessions whose process is alive

Work in `/root/wt/live-view-fix` (branch `fix/live-view`), on top of the uncommitted Brief 01 changes. Read `plans/fleet-board/reports/01-projects-defects-report.md` and `apps/api/src/modules/delivery/delivery.execution-sweep.ts` first.

## Problem (found in review)
`endOrphanExecutions` ends any open execution with 15 minutes of no server activity and no live runtime binding. It never reads the machines' observed processes (`Machine.observedProcesses`, sent by the daemon on every machine heartbeat, each process carrying `executionId`; see `delivery.machine-repository.ts` and `cli/src/daemon/observer.ts`). A live orchestrator whose harness is idle for 15 minutes (waiting on a background worker, or on the user) has no tool calls, so no server activity, and would be ended as lost. The owner's priority is that live orchestrators always show.

## Fix
- Before ending, exclude every execution id that appears in `observedProcesses` of a machine in the same tenant whose last heartbeat is within the cutoff. A process that is alive keeps its session open, whatever its silence.
- Keep the query bounded (read only machines with a fresh heartbeat; select only `observedProcesses`).
- Do the same exclusion in the `onlyUnowned` cancel path in `agent-session.service.ts` `end`: a cancel of an execution a live observed process names returns `agent-sessions/runtime-owned`.

## Tests
- Sweep: a silent execution named by a fresh machine's observed process is not ended; the same execution on a machine whose heartbeat is stale is ended; an unnamed silent one is ended.
- Cancel path: `runtime-owned` for an observed live process.
- Run the scoped sweep and service tests with `--maxWorkers=1 --pool=threads` through `eight76 heavy --class test`, and the same command the Brief 01 report used for `src/modules/delivery/delivery.execution-sweep.test.ts`.

## Constraints
No commits, pushes, deploys, migrations or MCP writes. Never loosen a test. One heavy command at a time.

## Report
Append a section "Brief 01b" to `plans/fleet-board/reports/01-projects-defects-report.md`: change (file:line) and each check with its command and result.
