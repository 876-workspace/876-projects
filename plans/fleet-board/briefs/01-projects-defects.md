# Brief 01: end ghost executions

Plan: `plans/fleet-board/plan.md` (read "The rule that governs every phase" and "Defects found"). This brief is Phase 0, plus the ghost executions found on 2026-11-30.

Work only in `/root/wt/plan-fleet-board` (branch `feature/fleet-board`, dependencies installed). Read `AGENTS.md` there first. Another orchestrator is working in `/root/projects/876-projects`; do not touch that checkout, its branch or its processes.

Defects A (MCP reads nothing) and C (launcher hang) belong to the `fix/session-identity-and-cli-hangs` orchestrator. Don't work on them, and don't edit `mcp/src/config.ts`, `mcp/src/format.ts`, `mcp/src/gateway/context.ts`, `mcp/src/index.ts` or `cli/src/integration/*`.

## Defect B: ghost executions

`fleet-reap` on hz-main reports 8 executions with status `running` on machine hz-main and no live process (e.g. `agex_01a22ce880fb77c5a88d924b23abc5b5`, `agex_01a22ce1af88701295faa3687a169dff`). Find why the daemon and server never reconcile them: the daemon observer, heartbeat lapse, `cleanup.ts`, `recovery-report.ts`, or the server's execution lease. Fix it so an execution whose process is gone, with its lease lapsed, is ended as lost (or the existing equivalent state) within one cleanup cycle. Don't fabricate a report for it. Add tests. Don't change the 8 records by hand; the fix must clear them when it runs.

## Efficiency rule (applies to everything you write)

No model turns to learn state, no polling loops in agents, and no added MCP tools. See plan rules 1–6.

## Constraints

- No commits, pushes, branch changes, deploys, migrations against a shared database, or MCP writes. The orchestrator commits after review.
- One heavy command at a time, through `eight76 heavy` (for example `eight76 heavy --class check -- npx tsc --noEmit -p cli`). hz-main has about 3.5 GB free and another orchestrator's worker. Use scoped vitest runs with `--maxWorkers=1`, never the whole suite.
- Never delete, skip or loosen a test. Pre-launch: no compatibility shims or aliases.
- Don't touch `~/.876/profiles.json`, the running daemon, or other agents' processes.

## Report

Write `/root/wt/plan-fleet-board/plans/fleet-board/reports/01-projects-defects-report.md`. Include:
- the root cause of each defect, with file:line evidence;
- the files changed;
- each check with its real command and result;
- anything left for the orchestrator (a hosted-provider change, a rebuild, a deploy).

## Added 2026-11-30 15:40: what the live view shows and what is already known
- **The symptom.** The owner's live view showed ended and merged work as running. For example, Issue INV-235 ("One open-source Projects repository") showed 27 running and 8 queued.
  - 41 stale sessions were cleaned up by hand. 13 still read idle or stalled after `eight76 cancel <id>`, because a cancel goes through the owning daemon and these have none. `eight76 cancel` even answers "is not running" for agex_01a22cb4e7b97243a393782d9855cdb5 and agex_01a22cb3e2907315b064bd23b349cc33, which still show `stalled`.
  - Use those 13 as live reproductions; `projects_read session list` shows them.
- **Causes the storage orchestrator found** (it handed this work to us):
  1. Nothing ends an execution whose process died unless a daemon owns it. #232 (claude3) found this. `fleet-reap` only reports such executions.
  2. An out-of-memory kill or a container restart kills a session without running its stop hook, so no session end is sent.
- **Defect B, extended.** The server reconciles executions with no owning daemon and no heartbeat. After 15 minutes with no heartbeat and no live runtime binding, end them as `lost`, with a reason, in the existing reconcile path. Then:
  - `eight76 cancel` of an execution no daemon owns ends it on the server instead of printing "cancelling" and doing nothing;
  - a `stalled` or `idle` session with a dead or no process stops counting as running in the live view's counts.
- **Defect D, new.** Session start with no Issue silently binds the session to an arbitrary open Issue of another project: the storage orchestrator's session landed on INV-235. Find where the Issue is chosen. With no Issue given, use the project given, or create an Issue there, as the current code does when it creates one. Never pick an open Issue from another project. Add a test.
- The 13 remaining records must clear when your fix runs. Don't edit them by hand.

## Defect E: the Projects API heap leak (added 2026-11-30 16:05)
- **What happens.** On hostbox, `876-projects-api` (`node apps/api/dist/server.js`) grows until the V8 heap is full. It crashed three times on 2026-11-30 with "JavaScript heap out of memory", the last at about 450 MB after 3 h 41 min uptime, and each crash gives clients a 502.
- **Stopgap already applied.** The drop-in `/etc/systemd/system/876-projects-api.service.d/heap.conf` sets `NODE_OPTIONS=--max-old-space-size=768` (`MemoryMax` is 900M).
- **What to do.** Find the leak in the code: caches or maps that are never evicted, per-request listeners, the guidance or session caches, outbox buffers. Fix it. Then cap oversized responses: one `projects_session end` returned about 84 KB for a single session. Add a test that shows memory stays bounded across repeated requests where that's practical.
- **Don't touch hostbox.** Report anything that needs a server change.

## Defects F and G: orchestrator presence (added 2026-11-30 21:35)
- **F. `projects_session start` with an Issue doesn't rebind an existing session.** The SessionStart hook had already created this orchestrator's session (agex_01a22d574d8d754b8e3014a991690139) under INV-235, titled "Agent sessions without an Issue". A later `start` with `issue: PROJ-215`, `role: orchestrator`, a title and tasks returned that session unchanged: still INV-235, same title, tasks dropped. (A later `update` did accept the tasks.)
  - Fix it so `start` with an Issue on an existing open session for the same native ref moves the session to that Issue and project and applies the title.
  - The move must go through Brief 03's claim rules.
- **G. The orchestrator's own shell commands are recorded as delegated workers.** Each Bash or Monitor call of a Claude Code orchestrator appears as a child execution titled "claude-code worker: <command description>", with role implementer, and is never ended. Five such records sat under one orchestrator. Many "Delegated work" records also accumulate idle.
  - Find where the hook classifies a process as a delegated worker and stop classifying the harness's own tool subprocesses that way.
  - Only real child harness sessions launched by the orchestrator count as workers.
- **Visibility.** Both orchestrators on hz-main appear only as "Agent sessions without an Issue" under unrelated Issues (INV-235, PROJ-221). The owner sees no meaningful presence. After D, F and G are fixed, the live view must show each orchestrator under its real Issue, with its title and plan.

## Defect H: closed runs still count as running (added 2026-11-30 21:50)
- **What happens.** Twelve executions under INV-235 still count in the live view's "running" totals. A status update on them fails with "This run is closed and can no longer be changed." Examples: agex_01a22cffe0ee70eba566fbfa9c2efc4e and agex_01a22ccafbaf756c97a6bb3e9cacc155.
- **Fix the live view.** It must not count an execution as running or idle when its run is closed. Closing a run ends its open executions as part of the close, and the reconcile path ends any already left behind.
- **Live check.** After the fix, these 12 records must clear without being edited by hand.
- **The owner's view.** Only two orchestrators are running: this one and the storage orchestrator. The live view must show exactly those two, each under its real Issue: this one under PROJ-215 (agex_01a22d574d8d754b8e3014a991690139), the storage one under its STO Goal. It must show zero phantom workers.
