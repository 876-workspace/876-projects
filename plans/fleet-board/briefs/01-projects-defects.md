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
