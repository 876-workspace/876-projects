# Worker start time and size in Console

Issue: CON-235 · Report: `plans/instant-app-loading/reports/14-console-worker-start.md`

## Objective

Console's Worker starts in 700 ms or less in the start check, down from 896 ms, and cannot grow back unnoticed.

## Scope

Repository `876-workspace/876`.

- `apps/console/next.config.ts`, `open-next.config.ts`, `scripts/build-workers.mjs`
- `scripts/workers/` (shared build step and bundle check)
- `apps/console/src/app/dev/`, `src/app/design/`

## Check first

- Read `plans/console-startup/report.md` in this repository: the last measurements, what was tried, and why the rest was left.
- Read Phase 7's report and code in `876-projects`. If its manifest step works, use it here.

## Requirements

1. Repeat the report's measurements on current `main`: bundle size and parts, and `wrangler check startup`, three runs each.
2. Page manifests were 15.3 MB of a 42 MB file: 545 files, each repeating about 366 client entries. Add the step from Phase 7, or write it here and note that Projects should take it:
   - it runs after `next build` and before OpenNext bundles
   - entries shared by many pages are stored once, and each page's manifest is put together when that page is first used
   - for every page, the assembled manifest equals the original, checked during the build; any difference fails the build
3. Leave development pages out of production builds. They were about 200 KB. Use a build condition, not a runtime check.
4. Check `api/uploadthing` (508 KB) and `apps/[slug]/execution-policy` (309 KB) for code that belongs in the browser or loads on first use.
5. Run the bundle check from Phase 7 for Console, with its own limits file.
6. The shared cost of starting is compiling. Do not trade it for a slower first request: measure `/login` and `/users` from cold in `wrangler dev` before and after.

## Constraints

- Do not split Console into several Workers.
- Do not change the Prisma runtime swap in `build-workers.mjs`; it works.
- No patched Next.js or OpenNext file without a build failure when the file's shape changes.

## Tests

- Manifest step: equal content for all pages; a clear failure for an unknown shape.
- Development pages answer 404 in a production build.
- The bundle check fails above its limit and names the cause.

## Verification

- Before and after tables from three runs, on the same machine
- `/login`, `/`, `/users`, `/orgs` and one app page answer in `wrangler dev`, as far as your environment allows
- The tests above and Console's typecheck

## Acceptance criteria

- [ ] The start check measures 700 ms or less, or the report shows what prevents it with figures.
- [ ] Cold first requests are no slower than before.
- [ ] The bundle has a limit that fails the build.
