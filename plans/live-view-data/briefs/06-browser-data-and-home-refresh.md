# Browser data and Home refresh

## Objective

The web app can read the live records and keep them current with changes, ready for the owner's redesign. Home stops loading itself again at every refresh of its agent card. Nothing looks different.

Read `../guidance/02-worker-setup.md` first: where to work, what you may run and what other workers hold.

## Scope

| File | Change |
| --- | --- |
| `src/app/api/live/orchestrators/route.ts`, `orchestrators/[orchestratorId]/agents/route.ts`, `agents/[agentId]/route.ts`, `agents/[agentId]/todos/route.ts`, `changes/route.ts` | New routes for the browser |
| `src/app/api/_lib/error-status.ts` | `live/not-found` 404, `live/cursor-expired` 410 |
| `src/features/agents/live/apply-live-changes.ts`, `use-live-records.ts` | New: the client data |
| `src/features/home/home-dashboard.tsx` | The refresh |
| `src/app/(app)/_components/home-data.tsx` | The session read starts with the others |
| The tests beside these files | |

Phase 4 must be in your branch. Read `../research/02-what-home-and-the-live-view-load.md` first. For any change to Next.js behaviour, read the matching guide in `node_modules/next/dist/docs/`.

## Current behaviour

- `fetchSnapshot` in `src/features/home/home-dashboard.tsx:358` calls `router.refresh()` at line 370 after each good answer: at once when the page opens, every 60 seconds, and at each return to the tab. Each call repeats every read of Home, with one of about 4 seconds.
- `src/app/(app)/_components/home-data.tsx:86` starts the session list only after the five other reads have ended.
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

### 4. Home

- Remove `router.refresh()` from `fetchSnapshot`, with its dependency.
- Reload Home when the tab becomes visible again, or the window gets the focus, and its data is older than 5 minutes. The age counts from the last time the server sent the page's data: a new `initialNow`, or the mount when that is null. The two events arrive together, so start at most one reload for them. While a reload runs, start no second one; if it brings no new data, wait 5 minutes before the next.
- Put this in a small hook, `src/features/home/use-home-reload.ts`, so that it can be tested with a fake clock.
- The card keeps its own refresh of 60 seconds and its request `/api/agent-sessions?state=live&limit=5`.
- In `home-data.tsx`, the session list joins the `Promise.all`. The rule for who gets it stays.

After this the headline figures no longer change every minute on an open page. Issue PROJ-1381 accepts that.

## Constraints

- No visual change: no class, text, order or spacing.
- The browser never gets a key or calls the API directly.

## Out of scope

The Agents page, a new card, the slow Home snapshot (PROJ-1383), and loading the sections of Home one by one (PROJ-1196).

## Verification

Tests to write or change:

- `apply-live-changes.test.ts`: the table, and the order after a queued agent starts.
- `use-live-records.test.tsx`: the list first, then changes; a 410 reads the list in the same refresh; a full read after 10 minutes.
- `use-home-reload.test.tsx`: a return after 4 minutes does nothing; after 6 minutes one reload for both events; no reload while the page stays open.
- `home-dashboard.test.tsx:100`: this test expects the refresh that is the defect. Replace it: a good answer of the agent card does not call `refresh`. `// Regression: PROJ-1381, Home loaded itself again every minute`.
- `home-data.test.tsx`: the session list starts before the other reads have ended.
- One test for the routes: no access means no SDK call; an organization in the query is refused; two `state[]` values both arrive.

Commands: `pnpm exec vitest run` with these files and `src/features/agents`, then `pnpm exec tsc --noEmit` and `pnpm --filter @876/projects typecheck`.

## Deliverables

The code, the tests, and `plans/live-view-data/reports/06-browser-data-and-home-refresh.md`. If you can run the app, count the requests of an open Home in 3 minutes before and after.
