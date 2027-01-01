# Agents that stay in an untouched tab

## Objective

No agent leaves the page because time passed without new data.

## Scope

- `src/features/agents/polling/use-live-snapshot.ts`, `live-refresh-controller.ts`
- `src/features/agents/agents-page.tsx`, `presence/adapter.ts`, `presence/row-status.ts`
- `src/features/home`, where it uses the same hook

## Current code

After `LIVE_IDLE_AFTER_MS` (5 minutes) without input the hook stops reading, and `now` goes on. `isLiveSession(session, live.now)` then finds the heartbeat older than `AGENT_PROCESS_STALE_MS` (11 minutes), or the last activity older than 15 minutes, and `agents-page.tsx` leaves the session out. A move of the mouse brings it back. Nobody reproduced this yet: do it first, with a fake clock.

## Target design

1. The hook also returns `dataAt`, the server time of the last successful read. Whoever lists or counts agents uses `dataAt`. `now` only draws times.
2. An untouched but visible tab reads every 2 minutes. A hidden tab reads nothing, and reads once when it is shown.
3. An agent that the server calls stalled stays listed, without movement, as "Not heard from for 12m". It leaves when the server ends it or no longer lists it.
4. When the last successful read is older than 3 minutes, one line over the cards says "Last updated 8m ago".

## Tests to write

- No input and no new data for 20 minutes: the same agents are listed.
- The server answers without an agent: it leaves.
- An untouched visible tab reads again after 2 minutes, a hidden one does not.

## Checks

The typecheck of each changed package, ESLint on the changed files, and the tests named here. Write real numbers in the report, also of failures.
