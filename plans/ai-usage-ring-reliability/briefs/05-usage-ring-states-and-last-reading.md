# Usage ring states and last reading

Issue: PROJ-1176 · Report: `plans/ai-usage-ring-reliability/reports/05-usage-ring-states-and-last-reading.md`

## Objective

The ring is in the header from the first render the shell allows it, keeps its place through loading and failures, and recovers within seconds. Follow D07. Visual design belongs to the next phase; here the ring keeps its present look plus a muted form.

## Scope

- `src/features/usage/`: `usage-control.tsx`, `use-usage-summary.ts`, `usage-ring.tsx`, `usage-sheet.tsx`, `usage-widget.tsx`, a new `last-usage-summary.ts`, and tests
- `src/features/agents/polling/`: `live-refresh-controller.ts`, `use-live-snapshot.ts` and tests
- `src/components/shell/shell.tsx`, `sidebar.tsx`, `account-sheet.tsx`
- `sdk/src/usage-summary.ts` and test

## Requirements

### 1. Faster retries, opt-in

Add an optional dependency to `LiveRefreshController`:

```ts
/** Delays after consecutive failures; the normal interval applies after the last. */
retryDelaysMs?: readonly number[]
```

Count consecutive failures: add one on an error result, a thrown request or a timeout; reset to zero on success and on `adoptSeed`. In `schedule()`, use `retryDelaysMs[failures - 1] ?? intervalMs()` when failures are above zero, else `intervalMs()`. Keep the 0 to 10% jitter. A 403 uses the normal interval. A 401 counts as a failure. The 304 branch in `run` that publishes `invalid-response` returns early; count it as a failure too.

Without the option, timing is exactly as before.

Pass it through `useLiveSnapshot` as a final optional argument, `options?: { retryDelaysMs?: readonly number[] }`. The usage hook passes `[2_000, 5_000, 10_000, 20_000]` from a module constant.

### 2. A summary that has aged

In `sdk/src/usage-summary.ts`:

```ts
/** A stored summary as it should read at `now`: limits past their reset lose their percentage. */
export function settleUsageSummary(summary: FleetUsageSummary, now: number): FleetUsageSummary
```

- A limit with `resetsAt !== null && resetsAt <= now` gets `usedPercent: null`, `tone: 'neutral'`, `runsOutAt: null`, `status: 'stale'`.
- `worstPercent`, `providers` and `ring` are worked out again from what is left. Pull that part out of `summarizeUsage` into one function used by both.
- When any limit changed, `headline` becomes the "no recent readings" text if no percentage is left; otherwise a plain line without a forecast.

Add `ring.old: boolean`. `summarizeUsage` picks the most-used fresh account-wide limit, as now. When there is none, it picks the most-used account-wide limit that is `stale` or `unreadable`, has a percentage and has not reset, and sets `old: true`. Accounts that are paused or signed out are not candidates; accounts that were not read lately are. The label then ends with `, read <age>`, using `formatAgo`.

### 3. The last reading

`src/features/usage/last-usage-summary.ts`:

```ts
export type UsageViewer = { orgId: string; userId: string }
export function readLastUsageSummary(viewer: UsageViewer, now: number): StoredUsageSummary | null
export function writeLastUsageSummary(viewer: UsageViewer, summary: UsageSummaryResponse, now: number): void
export function clearLastUsageSummaries(): void
```

- `localStorage`, key `876:usage-summary:<orgId>:<userId>`, value `{ savedAt, summary }`.
- Return `null` when it is older than 24 hours, cannot be parsed or fails a Zod check of its shape. Remove it in those cases. An old shape after a release is simply dropped.
- Every access is inside `try`; storage may be blocked or full.
- `clearLastUsageSummaries` removes every key with the prefix.

Write after each successful answer. Clear on a 403, and in both sign-out paths: `sidebar.tsx:138` and `account-sheet.tsx:83`. Search for other sign-out calls to `/api/auth/logout`.

Read it with `useSyncExternalStore` and a `null` server snapshot, so the server HTML and first client render agree.

### 4. The hook

`useUsageSummary(viewer, enabled)` returns:

```ts
type UsageSummaryState = {
  summary: UsageSummaryResponse | null
  /** `loading` only while there is nothing to show. */
  phase: 'loading' | 'ready' | 'failed' | 'denied'
  /** The shown summary came from storage or the latest request failed. */
  old: boolean
  /** When the shown summary was received, epoch seconds. */
  receivedAt: number | null
  offline: boolean
  refreshing: boolean
  refresh: () => void
  now: number
  timeZone?: string
}
```

| Situation | `summary` | `phase` | `old` |
| --- | --- | --- | --- |
| First request running, nothing stored | `null` | `loading` | false |
| First request running, reading stored | stored, settled | `ready` | true |
| Success | new | `ready` | false |
| Failure, timeout or 401, with a summary | kept, settled | `ready` | true |
| Failure, timeout or 401, none | `null` | `failed` | false |
| 403 | `null` | `denied` | false |

Return a 401 as `{ kind: 'error', status: 401 }` so the controller does not treat it as a refusal. Only 403 is `auth`. Check that the shell's own session handling still sends a signed-out person to sign in; this hook must not be what does it.

Changing organization or user must never show the previous one's summary. The storage key covers stored data; reset the live data by keying the component on `orgId` and `userId`, as `GlobalTimer` does in `shell.tsx`.

### 5. The control

`UsageControl` takes `viewer`. `shell.tsx` has `orgId` and `userId` and passes them in both places (lines 203 and 224). Render nothing only when `phase === 'denied'`, or `phase === 'ready'` and `summary.accounts` is empty.

| Phase | Ring | Accessible name |
| --- | --- | --- |
| `loading` | Dashed, no number, soft pulse that stops with reduced motion | `Usage: loading` |
| `failed` | Dashed, `–` | `Usage could not be loaded` |
| `ready`, not old | Number and tone | `summary.ring.label` |
| `ready`, old, or `ring.old` | Number, muted | the label, ending with its age |

The button is the same size in every state and always opens the sheet. `UsageRing` takes `summary: FleetUsageSummary | null` and `phase`.

### 6. The sheet without a summary

- `loading`: placeholder blocks, using the kit's existing skeleton.
- `failed`: "Usage could not be loaded." and a Retry button. When offline: "You are offline. Usage loads when you reconnect."
- `ready` and old: the footer says when it was read, plus "Could not refresh" when the latest request failed.

Move the Home widget to the same `phase` values. It keeps its messages.

## Constraints

- Follow `src/design-system` components and tokens. `no-arbitrary-values.test.ts` bans arbitrary lengths under `design-system/adaptive`.
- Never show a percentage for a limit that has reset.
- No provider component, event stream or new metric.

## Out of scope

The sheet's layout and colours.

## Verification

- `live-refresh-controller` test, fake timers and fixed `Math.random`: failures retry at 2, 5, 10, 20 and then 60 s; success resets; without the option it stays 60 s; 403 stays 60 s.
- `usage-summary.test.ts`: `settleUsageSummary` before, at and after a reset; ring falls back to an old reading; never to a signed-out account.
- `last-usage-summary.test.ts`: round trip, 24-hour limit, bad JSON, wrong shape, blocked storage, two users apart, clear.
- Hook test: every row of the table in step 4.
- `usage-control.test.tsx`: replace "renders nothing for a viewer without fleet access" with one test for `denied`, and add loading, failed and old. The button is present and opens the sheet in each. Keep "renders nothing when there are no accounts".
- Sign-out tests: storage is cleared.

```bash
pnpm --filter @876/projects exec vitest run src/usage-summary.test.ts
pnpm --filter @876/projects typecheck
pnpm exec vitest run --config vitest.config.ts src/features/usage src/features/agents/polling src/components/shell
pnpm exec tsc --noEmit
```

## Deliverables

- The code and tests above
- The report, saying what a signed-out person sees and what handles it
