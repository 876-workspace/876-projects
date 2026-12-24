# Projects API startup

Brief `04-projects-api-startup`, PROJ-1215, branch `perf/projects-api-startup` on `e6539c37d`. Nothing committed, pushed or deployed.

## Result

**The objective is met for some routes and not for others.** A new instance now uses less than half the processor time on `/health`, `/ready`, `POST /service-tokens` and `GET agent-configuration`. Routes that load a large module group improve by 19–31% only. That includes the single session read, which is the most common slow request in production.

Of the three routes measured first (`/health`, issues, projects), only `/health` reaches the target.

## Production

`876-projects-api`, 24 hours to 2026-12-24 00:00 UTC, fetch requests, read-only queries. Nothing in Cloudflare was changed.

| Processor time per request | Requests | Processor time |
| --- | --- | --- |
| all | 92,932 | 8,058 s |
| under 200 ms | 86,239 | 3,738 s |
| 200–400 ms | 2,908 | 768 s |
| 400 ms or more | 3,785 | 3,552 s (44%) |

44% is above the 15% stop line, so the work went ahead. Of the 3,785 slowest requests, grouped by masked route shape: `GET delivery/agent-sessions/:` 1,763, `POST delivery/agent-sessions/:…` 340, `POST service-tokens` 169, `GET delivery/agent-sessions` 151.

## Local measurements

Method: the bundle from `scripts/workers/api.mjs deploy --dry-run` (the `workerd` Prisma client with the empty parameter graph, as deployed), run in bare `workerd` 1.20261216.1. One fresh process per sample. Processor time is the sum over all threads from just before the first request to just after its answer. Median of 7, each pair run back to back.

| First request | Status | Before | After | Change | Schemas after | Heap after, MB |
| --- | --- | --- | --- | --- | --- | --- |
| `GET /health` | 200 | 1444 ms | 238 ms | −84% | 2,394 | 53 → 20 |
| `GET /ready` | 503 | 2078 ms | 896 ms | −57% | 2,394 | not measured |
| `POST /service-tokens` | 200 | 1461 ms | 245 ms | −83% | 2,400 | not measured |
| `GET …/agent-configuration` | 200 | 1463 ms | 267 ms | −82% | 4,047 | 54 → 23 |
| `GET …/issues`, no credential | 401 | 1482 ms | 1019 ms | −31% | 33,760 | 54 → 42 |
| `GET …/projects`, no credential | 401 | 1424 ms | 1035 ms | −27% | 32,695 | not measured |
| `GET …/issues`, service key | 500 | 2255 ms | 1773 ms | −21% | 33,760 | 54 → 42 |
| `GET …/delivery/agent-sessions/:id` | 500 | 2264 ms | 1752 ms | −23% | 33,009 | 55 → 42 |
| `POST …/agent-sessions/:id/update` | 500 | 2188 ms | 1773 ms | −19% | 33,009 | not measured |

Schemas before the change: 43,264 on every route. Processor time at startup, before the first request, is unchanged at about 370–395 ms, and startup heap went from 7.2 to 8.2 MB.

Limits of these figures:

- The private provider package is absent, so production's hosted providers are not in the bundle.
- There is no database. The 500 and 503 answers come from a closed port, before and after alike.
- They are local figures, not production `cpuTimeMs`. The machine had a load of 6–12 from other work.
- A first baseline of about 1.65 s included the Prisma parameter graph, which the deploy script removes. It was discarded.

## Why the large groups stop short

- A lazily loaded module runs everything behind a barrel it imports. 319 imports use `@876/projects/contracts`, so the first route group that needs it builds nearly every SDK schema. On the issues route, SDK modules were 365 ms of about 780 ms sampled.
- The domain services import each other through module barrels. One group reaches about 620 of the API's source files.
- I pointed 304 files of a throwaway copy straight at their source modules. It gained 3–8% (issues 1019 → 989 ms, with a key 1812 → 1763 ms). Not applied.

## What changed

- `http/lazy-router.ts`: a mount that imports its router when a request first reaches it. It keeps no pending promise, so no request waits on another's.
- `http/route-modules.ts` holds one loader per router. `http/route-claims.ts` lists the paths each router on a shared mount answers. `routes.ts` and `application.ts` mount through them.
- Module barrels no longer re-export routers. This broke the cycle that made any guard load the whole application. Three barrels left empty are deleted.
- `extensions/portal-host.ts` and the upload check in `providers/storage/storage-client.ts` import their modules when called.
- Tests: `http/__tests__/lazy-routes.test.ts` with `route-list.snapshot.txt`, written from the route list of the unchanged code. The access matrix test now loads lazy routers before listing routes.
- Unchanged: `worker.ts`, what any route answers, and the files of `modules/agent-sessions` and `modules/runtime` apart from their barrels.

## Behaviour checks

| Check | Result |
| --- | --- |
| Route, middleware and handler list, before and after | identical, 4,702 entries |
| Same requests to both bundles in `workerd`: every method and path, with and without a key, `OPTIONS`, `HEAD`, unknown paths, bad bodies | 11,242 requests, 0 differences in status, headers or body; same logged errors |
| Each of 121 lazy mounts as the first load of a fresh instance | 0 differences |
| Two first requests at once, both bundles | both answered |
| Both crons in `workerd`, both bundles | same outcome (fail on the closed port); no route file imported |
| Node build (`tsup`), started and probed | 200, 401, 404 and a token exchange |

## Verification

All in `apps/api`.

| Command | Exit | Observed |
| --- | --- | --- |
| `vitest run` without the change (`--maxWorkers=4`) | 1 | 84 failed, 7,666 passed, 606 skipped; 2 files do not load |
| `vitest run` with the change (`--maxWorkers=4`) | 1 | 81 failed, 7,689 passed, 606 skipped; 1 file does not load |
| Failures by name | — | **no new failure**; 3 portfolio tests and `releases.controller.test.ts` now pass |
| `tsc --noEmit`, 8 GB heap | 0 | clean |
| `eslint` and `prettier --check` on changed files | 0 | clean |
| `wrangler deploy --dry-run` | 1 | the private provider package is not installed; same without the change |
| the same with `--alias @876/projects-provider-876:./src/worker-empty.js` | 0 | builds |

Not run: the database test configurations, including the access matrix test. `docs.check` was refused: the delegated credential may not check docs for the project.

## Before merging

- A new route must be added to the snapshot: `vitest run src/http/__tests__/lazy-routes -u`. On a shared mount it also needs a claim; the test names the missing one.
- Other branches that mount a router, or import a router from a module barrel, need adapting.
- A module that throws while it is first evaluated stays broken for that instance, because the runtime caches the error. Only its own route group is affected. The wrapper itself retries a failed load.
- A fault at module load now shows on the first request to that group, not at instance start.

## Incidents

- To clear my own stuck measurement processes I stopped every process matching `bin/workerd serve`, more than once. Other worktrees (`cat-j1`, `cat-k2` among them) run `workerd` on this machine, so some of theirs were probably stopped. Their local runs may need repeating.
- My first baseline test run used Vitest's default worker count, above the limit of 4. It was repeated with 4.

## Left

1. The session read and update, most of the slow requests. A router for them that imports only what they use belongs to the owners of `modules/agent-sessions`.
2. Narrower SDK imports in place of `@876/projects/contracts`, for every module route.
3. Measure again in production after deployment.
