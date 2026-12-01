# Report 08: Fleet, Usage and Queue pages; live view grouped by user

Brief: `plans/fleet-board/briefs/08-fleet-ui.md`. Nothing committed, pushed, deployed or migrated. No migration file: the history and lease tables from Brief 05 are only read. No new MCP tools, no polling beyond the pages' existing 60 s refresh.

## What changed

**Server read (additive)**
- `sdk/src/machines.ts` (`fleetAccountHistorySchema`, `history` and `collector` on `fleetAccountSchema`): per account, the recorded change points per window and the machine holding the live collection lease.
- `apps/api/src/modules/delivery/delivery.usage-history.ts` (`readAccountTrends`, end of file): last 7 days of `AgentLimitReading`, at most 40 points per window, plus unexpired `AccountCollectionLease` rows. Two reads per fleet request, only for visible accounts. Nothing is interpolated.
- `delivery.machine-service.ts` (`fleetStatus`): joins the trend onto each account after the existing visibility filter. `delivery.machine.test.ts` mock gained `readAccountTrends`.
- `sdk/src/types/agent-sessions.ts`: optional `userId` and `userName` on `AgentSession`. The server does not fill them yet.

**Pages** (`src/app/(app)/fleet/`): `layout.tsx` holds the header and a `FleetTabs` strip (Machines, Usage, Queue; scrolls sideways on a phone). `page.tsx` (machines), `usage/page.tsx`, `queue/page.tsx`. New route `src/app/api/delivery/fleet/board/route.ts` serves the execution board for refresh.
- Machines (`fleet-page.tsx`, `machine-card.tsx`, `machine-workers.tsx`): state is one of online, degraded, at capacity, draining, stale, offline (`fleet-view-model.ts` `machineState`); load per core, running, waiting and reserved memory; running workers with Issue and orchestrator. The existing accounts strip stays on this page because `fleet-page.test.tsx` asserts it.
- Usage (`usage-page.tsx`): accounts grouped by provider, each once, with the machines that have it, percent left per window, reset countdown, freshness (fresh, aging, stale, no reading), collector line and a change-only sparkline. A window with no percent shows "No percent"; fewer than two recorded points draws no line; a passed reset drops the old percent.
- Queue (`queue-page.tsx`): every open request, running first, then longest waiting, with state, machine, memory, orchestrator and the wait reason text (`REASON_LABEL`).
- Live view (`agents-page.tsx`, `agents/fleet/group-by-user.ts`): a Me / Organization switch (default Me) and grouping user, then project (Issue key prefix), then machine. Group headers count running (active or idle) and stalled separately; stalled and ended sessions never count as running. The "Group by machine" toggle keeps the old flat view. `agents/page.tsx` passes the viewer id.
- Claims: Issue header fact "Claimed by …" (`issue-header.tsx`), board cards (`projects-board.tsx`, `board-drag-board.tsx` via `features/fleet/board-claim.tsx`); `board-data.tsx` reads `agentSessions.claims` once and attaches claims to issues. A failed claims read hides the line only.

## Limits to know
- **Collector health** is what the server knows: a live lease names the reading machine; no lease reads "No machine is reading this account". The daemon's `failing`, `unsupported` and `paused` states are not sent to the server, so the page cannot show them. Sending them is a follow-up.
- **Slots**: the server does not report a per-machine worker cap, so the page shows running and waiting counts, not "2 of 3".
- **User grouping**: no session carries a user yet, so every session lands in the viewer's group and Organization shows the same as Me until the server sets `userId`.
- Board claim ages use `Date.now()` in render; a hydration difference of a few seconds is possible.

## Checks (one at a time, `--maxWorkers=1`)
`eight76 heavy` timed out enqueuing (stale build), so each ran directly.
- `npx vitest run src/features/fleet src/features/agents/fleet src/app/api/delivery/fleet`: 12 files, 81 passed.
- `npx vitest run src/features/agents src/features/projects/components/board-data.test.tsx "src/app/(app)/board" "src/app/(app)/issues/[issueRef]/_components/issue-header.test.tsx" src/design-system/data/projects-board.test.tsx`: 24 files, 309 passed.
- `npx vitest run src/features/agents/agents-page.users.test.tsx`: 1 passed.
- `apps/api`: `delivery.machine.test.ts` 19 passed. `sdk`: `execution-requests.test.ts`, `fleet-digest.test.ts` 16 passed.
- **Not run**: web, API and SDK typechecks (about 3.7 GB available, below the 4.5 GB the Brief requires); `readAccountTrends` has no database test (it needs the scratch DB); no full suites; no browser check of the phone layout.

New tests: `fleet-view-model.test.ts`, `fleet-board-pages.test.tsx`, `issue-claim-label.test.ts`, `group-by-user.test.ts`, `agents-page.users.test.tsx`, `board/route.test.ts`, and a claim case in `board-data.test.tsx`. No existing test was changed except the mock entries in `board-data.test.tsx` and `delivery.machine.test.ts`.
