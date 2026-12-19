# Stable order for running agents in the presence list

Issue: PROJ-988. Report: `plans/catalog-sync-and-request-volume/reports/03-stable-agent-order.md`.

## Problem

In the agents list (home card "AGENTS · 2 running"), running workers swap places on every update. `groupRows` in `src/features/agents/presence/row-status.ts` pushes executions into `live`, `queued`, `attention`, `done` in the order the server returns them, and the server orders by last activity, so whichever worker reported last jumps to the top.

## Do

1. In `groupRows`, after grouping, sort `live`, `queued` and `attention` by `startedAt` ascending (oldest first), ties by `id`. Leave `quiet` as `execution-list.tsx` already sorts it. Use whatever field holds start time on `PresenceExecution` (check the type; parse ISO strings if needed). Rows without a start time go last, by id.
2. Check other places that render these groups (`execution-list.tsx`, `plan-map.tsx`, `adapter.ts`) do not re-sort by activity; if one does, make it use the same order.
3. Add tests in `row-status` / `execution-list` tests: two live rows whose `lastActivityAt` order flips keep the same rendered order.

## Scope

`src/features/agents/presence/**` only. No visual changes.

## Verify

`pnpm vitest run src/features/agents/presence` and `pnpm exec tsc --noEmit` for the web app package (scoped).

## Rules

Read `AGENTS.md`. Do not commit, push, deploy, run migrations or write to any database. No run logs or scratch files.
