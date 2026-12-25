# Page load and navigation measurements in Projects

## Summary

All four measurements are in place, uncommitted on `feature/instant-app-loading-01-measurements-in-projects`. Tests, the typecheck and a production Next.js build pass. Nothing is deployed, so no figure yet shows cold against loaded.

## How it works now

- Each response from the Projects Worker carries `Server-Timing: worker;desc="cold"` or `"warm-<n>"`, where `n` counts the requests that instance has received.
- The server times each access read and writes one `server-steps` line per request with the route pattern: one production request in ten, and every request with a step of 1,000 ms or more.
- The browser records `frame-visible` in the signed-in frame and sends it in the existing `web-vitals` batch, under `timings`, with the launch kind and Worker state. The four other names are accepted but nothing records them yet.
- `scripts/performance/measure-first-byte.mjs` times an address from outside.

## Changes

| Requirement | What changed |
| --- | --- |
| Worker state | `worker.ts` passes all three paths through `withWorkerTiming` |
| Access timing | `timed()` wraps the reads in `context.ts` and `access-context.ts`, in the same order |
| Browser timings | `timings` in the batch schema and route, a queue the reporter drains, `markTiming`, `FrameTiming` |
| Measuring script | New, with tests |

## Changed files

- `worker.ts`
- `src/app/(app)/layout.tsx`
- `src/app/api/vitals/route.ts`, `route.test.ts`
- `src/design-system/adaptive/pwa/vitals.ts`, `vitals.test.ts`, `web-vitals-reporter.tsx`, `web-vitals-reporter.test.tsx` (new), `timing-queue.ts` (new)
- `src/lib/auth/context.ts`, `access-context.ts`
- `src/lib/performance/` (new): `worker-timing`, `server-timing`, `browser-timing` and their tests, `frame-timing.tsx`
- `scripts/performance/measure-first-byte.mjs` and its test (new)

## Verification

| Command or check | Result |
| --- | --- |
| `pnpm exec vitest run --config vitest.config.ts src/lib/performance src/design-system/adaptive/pwa src/app/api/vitals src/lib/auth` | 23 files, 139 tests passed |
| `node --test scripts/performance` | Fails on Node 22.23.2 with `MODULE_NOT_FOUND`: it reads the folder as a module |
| `node --test 'scripts/performance/*.test.mjs'` | 6 passed |
| `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit -p tsconfig.json` | Passed. It ran out of memory while `.next` from the runs below was present; passed again after removing it |
| `pnpm exec next build --webpack`, type check skipped | Passed |
| `next start`, 60 signed-out requests to `/issues/ZZ-<n>` | 3 `server-steps` lines, route `/issues/[issueRef]` |
| `next dev`, signed-out `/` and `/issues/<ref>` | One line each, with the route pattern |
| `prettier --check` on changed files | Passed |
| `eslint` on changed files | 3 errors and 1 warning, the same as on the untouched files: `prefer-const` in `access-context.ts`, two `@ts-ignore` and an anonymous default export in `worker.ts` |
| `esbuild` bundle of `worker.ts` with the OpenNext entry external | Passed |
| OpenNext Workers build | Not run |
| Signed-in page in a browser, showing `frame-visible` | Not run: no API, database or signed-in session here |

### Live figures before deployment

`node scripts/performance/measure-first-byte.mjs https://876-projects.eight76.workers.dev/login --count 10 --gap 2`, run from the build server on 2026-12-24. The address is inferred from the Worker name and the API's subdomain. All 10 answered 200. The Worker state was unknown, as expected before deployment.

| ms | min | median | p75 | p95 |
| --- | --- | --- | --- | --- |
| Connection | 30 | 36 | 43 | 86 |
| First byte | 183 | 790 | 1007 | 1478 |
| Total | 199 | 801 | 1021 | 1491 |

## Deviations

- The steps of a request are kept in a `WeakMap` keyed by Next's per-request store, not in a `cache()` object. `cache()` holds nothing in route handlers, which would log one line per step.
- The route pattern comes from `next/dist/server/app-render/work-async-storage.external`, an internal Next.js module. A Next.js upgrade could move it.
- `src/app/(app)/layout.tsx` is outside the listed scope. It gained `<FrameTiming />`, because `frame-visible` needed a caller. Phase 2 moves the call.
- The timing types and queue are in `src/design-system/adaptive/pwa/`, because the design system cannot import from `src/lib`.
- `markTiming(name, since?)` takes an optional start time for Phases 4 and 5. It records at the moment of the call, so call it once the thing is painted. `frame-visible` uses first contentful paint.
- A batch with timings and no web vitals is now accepted.
- More than 20 timings are dropped with `202` and `accepted: 0`, as more than 20 metrics already are.
- The script also accepts `http` for an address on the same machine.
- The shared rules' fetch and merge steps were not run: this session was told not to commit.

## Known limitations

- `frame-visible` is skipped when the page is hidden, or when the frame was reached by an in-app move from the loaded address.
- The `frame` server step is declared and unused.
- Outside Workers the Worker state is `unknown`.

## Follow-up actions

- Correct the Brief's script test command to `node --test 'scripts/performance/*.test.mjs'`.
- Run a Workers build before release, then the script again for cold and loaded figures.
- Documentation: drafts `endpoint:./vitals` and `feature:./root` are published. `docs.check` still lists every endpoint field as missing, although `docs.write` reported none. A per-path no-impact reason also marked the feature requirement, with a reason that does not fit it; the feature draft was written afterwards. `worker.ts` was refused as a page source as outside the Brief's scope. The module pages are informational and not written.
