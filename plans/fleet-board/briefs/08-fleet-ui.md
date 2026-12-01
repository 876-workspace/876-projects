# Brief 08: Fleet, Usage and Queue pages; live view grouped by user (plan Phase 5, PROJ-105)

Work only in `/root/wt/plan-fleet-board` (branch `feature/fleet-board`), on top of the committed earlier phases. Read `AGENTS.md`, `plans/fleet-board/plan.md` (all of "The rule that governs every phase", Decisions, "Issue claims", "Taken from ChatGPT's second plan") and the reports of earlier briefs in `plans/fleet-board/reports/`. Search for the existing owner before adding behaviour; extend, never duplicate.

Constraints: no commits, pushes, deploys, applied migrations or MCP writes; additive migration files only. Checks one at a time through `eight76 heavy --class check`, typechecks with `NODE_OPTIONS=--max-old-space-size=4096` only when `free -m` shows at least 4.5 GB available (otherwise `--max-wait 30m`; another orchestrator shares hz-main); scoped vitest with `--maxWorkers=1`, never the full suite. Never delete, skip or loosen a test. No compatibility shims. No model turns, polling loops or new MCP tools.

Read the frontend guidance in `AGENTS.md` and the existing `src/features/fleet/*` and live view code; extend them in the existing design system.
- Fleet overview: machines (load, memory, reserved memory, disk, slots, running workers with Issue and orchestrator, state online/degraded/at capacity/draining/stale/offline).
- Usage: the 7 accounts by provider, each shown once with its instances; remaining, reset countdown, freshness label, collector health, change-only history sparkline; unsupported windows are never invented.
- Queue: every request with state and the reason it waits; Issue claims on Issue pages and the board.
- Live view: group by user, then project and machine, with a Me / Organization switch (only the owner today); stalled or dead sessions must not count as running.
- Phone layout included. Component tests for each page; no full web suite.

Report: `plans/fleet-board/reports/08-fleet-ui-report.md` with what changed (file:line), the migration file if any, and every check with its real command and result.
