# Page load and navigation measurements in Projects

Issue: PROJ-1191 · Report: `plans/instant-app-loading/reports/01-measurements-in-projects.md`

## Objective

Every later phase can be judged on numbers: whether a request met a loaded Worker, how long access took, and when a person saw the frame, the response to a tap, and the data.

## Scope

Repository `876-workspace/876-projects`.

- `worker.ts`
- `src/lib/performance/` (new)
- `src/lib/auth/context.ts`, `src/lib/auth/access-context.ts` (timing calls only)
- `src/design-system/adaptive/pwa/vitals.ts`, `web-vitals-reporter.tsx` and their tests
- `src/app/api/vitals/route.ts` and its test
- `scripts/performance/measure-first-byte.mjs` (new) and its test

## Check first

- `worker.ts` still wraps the OpenNext handler and exports `fetch`.
- `VITAL_NAMES`, `vitalsBatchSchema` and `routePattern` are still in `vitals.ts`.
- `/api/vitals` still logs one line per batch and stores nothing.

## Requirements

### 1. Worker state on every page response

In `worker.ts`, count requests in module scope and add `Server-Timing` to the response:

```ts
let served = 0

function workerTiming(): string {
  served += 1
  return served === 1 ? 'worker;desc="cold"' : `worker;desc="warm-${served}"`
}
```

The number after `warm-` is how many requests this Worker instance has served. A low number everywhere means instances are replaced quickly, which Phase 7 needs to know.

Responses from the handler can be immutable: build a new `Response(response.body, response)` and append the header. Keep streaming; never read the body. Leave 101 responses alone. The three existing paths (no DSN, HEAD and OPTIONS, instrumented) must all pass through one function that adds the header.

### 2. Access timing

`src/lib/performance/server-timing.ts`:

```ts
/** Times one named server step. Logs a structured line; never throws and never changes the result. */
export async function timed<T>(step: ServerStep, run: () => Promise<T>): Promise<T>
export type ServerStep = 'session' | 'account' | 'memberships' | 'subscription' | 'app-membership' | 'modules' | 'features' | 'frame'
```

A page cannot add headers after streaming starts, so `timed` writes one log line per request with all steps, through `after()` from `next/server`: `{"type":"server-steps","route":"/issues/[issueRef]","steps":{"session":12,"account":41}}`. Collect steps with a `cache()` object for the request. Sample one request in ten in production; always log when any step passes 1,000 ms. The route is the pattern, never the address. No ids.

Wrap the existing calls in `context.ts` and `access-context.ts`. Do not change their order; Phase 3 does that.

### 3. Browser timings

Add these to the vitals batch as a separate `timings` array, so the web vitals keep their rating fields:

| Name | From | To |
| --- | --- | --- |
| `frame-visible` | navigation start | first paint of the frame or its skeleton |
| `navigation-feedback` | start of an in-app move | active item or progress bar painted |
| `navigation-skeleton` | start of an in-app move | skeleton painted; absent when none was needed |
| `navigation-ready` | start of an in-app move | the page's main data has painted |

```ts
export const TIMING_NAMES = ['frame-visible', 'navigation-feedback', 'navigation-skeleton', 'navigation-ready', 'shell-visible'] as const
export type Timing = { name: (typeof TIMING_NAMES)[number]; value: number; launch: 'browser' | 'installed'; worker: 'cold' | 'warm' | 'unknown' }
```

Provide `markTiming(name)` in `src/lib/performance/browser-timing.ts`. In this phase only `frame-visible` is recorded; Phases 4 and 5 call the rest. Read the Worker state from `performance.getEntriesByType('navigation')[0].serverTiming`.

The API route accepts the new field with the same limits: at most 20 timings, 8 KB, signed-in only, values from 0 to 120,000.

### 4. Measuring script

`node scripts/performance/measure-first-byte.mjs <url> [--count 20] [--gap 2] [--cookie-file <path>] [--json]`

- Uses Node's `https`, one new connection per request, `cache-control: no-cache`.
- Reports connection time, first byte and total, with minimum, median, 75th and 95th percentile, and the share of cold answers from `Server-Timing`. Without that header it reports the state as unknown.
- `--cookie-file` reads one cookie header for a signed-in page. The script never prints it.
- Exits 1 when more than a tenth of requests fail.

## Constraints

- No new analytics provider. Nothing about a person, organization or record leaves the browser.
- The measurements add no request before the first paint.

## Tests

- `worker` helper: first call says cold, later calls warm; an immutable response gains the header; the body still streams.
- `timed`: returns the value, passes errors through, logs once per request, never logs an id.
- `vitals`: a batch with timings is accepted; an unknown name, a negative value and 21 timings are refused.
- Script: percentiles from a fixed list, cold share from sample headers.

## Verification

- `pnpm exec vitest run --config vitest.config.ts src/lib/performance src/design-system/adaptive/pwa src/app/api/vitals src/lib/auth`
- `node --test 'scripts/performance/*.test.mjs'`
- `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p tsconfig.json`

## Acceptance criteria

- [ ] Page responses carry the Worker state.
- [ ] One log line per sampled request lists the access steps.
- [ ] Field batches accept the new timings and hold no private values.
- [ ] The script prints cold share and percentiles for a live address.
