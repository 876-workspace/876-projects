# Browser data

## Objective

The web app can read the live records and keep them current with changes, ready for the owner's redesign. Nothing looks different. The refresh of Home is Phase 8, `08-home-refresh.md`, and is done before this phase.

Read `../guidance/02-worker-setup.md` first: where to work, what you may run and what other workers hold.

## Built beside the other phases

This phase starts on 2026-12-26 with only the contract (Phase 2) in the branch. Others build the API (Phase 3) and the command line (Phase 5) at the same time.

- Write everything against the SDK client `projects.live` and the types of `sdk/src/types/live-records.ts`, with a fake client in the tests. The type of an agent is `LiveAgentRecord`: read `LiveAgent` below as that name.
- The comparison that gives the order goes in a new file, `sdk/src/live-order.ts`, exported from `sdk/src/contracts.ts` and `index.ts`. The orchestrator makes the API use it afterwards.
- Change nothing in `apps/api`, `cli`, `mcp` or `src/features/home`.
- Do not run the typecheck of the web app: the orchestrator runs it on powerhouse. Run the SDK typecheck with `NODE_OPTIONS=--max-old-space-size=3584`.

## Scope

| File | Change |
| --- | --- |
| `src/app/api/live/orchestrators/route.ts`, `orchestrators/[orchestratorId]/agents/route.ts`, `agents/[agentId]/route.ts`, `agents/[agentId]/todos/route.ts`, `changes/route.ts` | New routes for the browser |
| `src/app/api/_lib/error-status.ts` | `live/not-found` 404, `live/cursor-expired` 410 |
| `src/features/agents/live/apply-live-changes.ts`, `use-live-records.ts` | New: the client data |
| The tests beside these files | |

Read `../research/02-what-home-and-the-live-view-load.md` first. For any change to Next.js behaviour, read the matching guide in `node_modules/next/dist/docs/`.

## Current behaviour

- `useLiveSnapshot` (`src/features/agents/polling/use-live-snapshot.ts`) already handles a hidden tab, an idle one, retries, sign-in and time limits. Its `fetchSnapshot` returns the whole data.
- `src/app/api/agent-sessions/route.ts` is the pattern for a route: access, strict query, SDK call, `private, no-store`.

## Requirements

### 1. Routes

Each route uses `requireApiAccess` with module `delivery`, permission `delivery.view` and `AGENTS_FLAG`, takes the organization only from the session, passes the query on with the names of the API, and returns the list object of the API as `{ data, error: null }`. An unknown parameter gives 422. `expand[]` and `state[]` repeat, so read them with `searchParams.getAll`: `searchParamsOf` keeps only the last value. Send failures through `serviceFailure`; for `live/cursor-expired` the browser needs the code, so its body is `{ "error": message, "code": "live/cursor-expired" }`.

### 2. Applying changes

```ts
/** The list after one answer of `changes`. Pure; returns the same object when nothing changed. */
export function applyLiveChanges<T extends LiveOrchestrator | LiveAgent>(
  current: readonly T[],
  changes: readonly (LiveOrchestrator | LiveAgent | LiveDeleted)[],
  object: T['object']
): readonly T[]
```

| Change | Result |
| --- | --- |
| Record with a known id | Replaces it. Lists that were expanded before (`agents`, `todos`) are dropped, because they may be old |
| Record with a new id | Added |
| `deleted` with a known id | Removed |
| `deleted` with an unknown id, or another `object` | Ignored |

The order afterwards is that of the API: orchestrators by `started_at`, newest first, then id; agents running, queued, failed, finished, then the same. Write the comparison once in the SDK beside the types, and use it in the API too.

### 3. Hook

```ts
export function useLiveRecords(options: {
  /** Without it the hook holds level 1, with it the agents of that orchestrator. */
  orchestrator?: string
  scope?: LiveScope
  initial: LiveCursorList<LiveOrchestrator> | LiveCursorList<LiveAgent> | null
  enabled: boolean
}): { records; orchestrator; now; failed; authRequired; retry }
```

Build it on `useLiveSnapshot`; do not write a second timer. Its `fetchSnapshot` decides what to ask for:

| Situation | Request |
| --- | --- |
| No cursor, or the last full read is 10 minutes old | The list, all pages up to 100 records |
| Else | `changes` with the cursor |
| `changes` answers 410, or `cursor: null` | The list, in the same refresh |

Poll every 15 seconds while an agent runs or is queued, else every 60. Level 2 starts with the running and queued agents and the first page of the others; a changed agent that is not loaded is added. Overload the return type so that a caller gets `LiveOrchestrator[]` or `LiveAgent[]` without a cast.

No page uses the hook in this phase. It is for the redesign, so keep it to what this Brief names.

## Constraints

- No visual change: no class, text, order or spacing.
- The browser never gets a key or calls the API directly.

## Out of scope

The Agents page, a new card, the slow Home snapshot (PROJ-1383), and loading the sections of Home one by one (PROJ-1196).

## Verification

Tests to write or change:

- `apply-live-changes.test.ts`: the table, and the order after a queued agent starts.
- `use-live-records.test.tsx`: the list first, then changes; a 410 reads the list in the same refresh; a full read after 10 minutes.
- One test for the routes: no access means no SDK call; an organization in the query is refused; two `state[]` values both arrive.

Commands: `pnpm exec vitest run` with these files and `src/features/agents`, then `pnpm exec tsc --noEmit` and `pnpm --filter @876/projects typecheck`.

## Deliverables

The code, the tests, and `plans/live-view-data/reports/06-browser-data-and-home-refresh.md`.
