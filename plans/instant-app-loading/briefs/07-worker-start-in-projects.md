# Worker start time and size in Projects

Issue: PROJ-1197 · Report: `plans/instant-app-loading/reports/07-worker-start-in-projects.md`

## Objective

A cold Projects Worker answers much sooner. Find what the time is spent on, remove what is not needed, and keep it from growing back.

## Scope

Repository `876-workspace/876-projects`.

- `open-next.config.ts`, `next.config.ts`, `wrangler.jsonc`, `worker.ts`
- `src/instrumentation.ts`, server-side Sentry setup
- `scripts/workers/` (new checks and a build step)
- Imports in shared server modules, where the measurements point to them

## Check first

- Build the Worker: `pnpm exec opennextjs-cloudflare build`, then `pnpm exec wrangler deploy --dry-run --outdir <folder>`. If your environment cannot finish this build, say so at once in a progress report and do sections 2 and 3 from the code; the orchestrator will run the measurements.
- Read the figures from Phase 1 if the orchestrator has added them to `research/01-live-measurements.md`: how many requests an instance serves tells whether instances are lost to memory or spread across machines. Billing's log on 2026-12-23 pointed to spread: 60 of 100 requests were an instance's first, yet one instance served 28. Start time therefore matters more than keeping an instance alive.

## Requirements

### 1. Measure

Record for the unchanged build, in a table:

- size of the server bundle, plain and compressed, and its parts: page manifests, page code, shared chunks, everything else
- `wrangler check startup` time
- CPU for the first and tenth `/login` request in `wrangler dev`, from a CPU profile
- memory after start, and after ten different pages

Name the ten largest packages in the server bundle, and the ten functions with the most time in the first request.

### 2. Reduce, largest first

Take each candidate, measure it, keep it only if it helps, and record the figure either way.

| Candidate | What to look for |
| --- | --- |
| Page manifests | In Console these are 15.3 MB of 42 MB: each page repeats every client component. A step after the Next.js build can store the shared entries once. Compare parsed content before and after for every page; they must be equal |
| Development pages | `src/app/dev/` and any gallery in the production build |
| Server Sentry | `worker.ts` already uses the Cloudflare SDK. Check whether the Node SDK or OpenTelemetry is still in the bundle through `@sentry/nextjs`. Console replaced it with a small server module for this reason |
| Server copies of browser-only code | editors, charts, diagrams, highlighters imported by server components. Load them only in the browser |
| Zod schemas and catalogs built at import | large module-level objects used by one route. Build them on first use |
| Barrel imports | `@876/projects` entry points that pull in the whole SDK for one type or constant |
| Work in the first request | anything done once per instance that the first page waits for |

Do not split the app into several Workers and do not change `placement`. Those belong to the open hosting Decision.

### 3. Guard

`scripts/workers/check-bundle.mjs` compares the built bundle with limits in a small JSON file: total size, page manifests, and a list of packages that must not appear. It runs after the Worker build, and fails with the name and size of what grew. Set each limit 5% above your final figure.

### 4. Version changes while a page is open

A page left open across a deploy can ask for files that no longer exist. `error.tsx` already reloads once for a missing script. Check whether setting `deploymentId` in `next.config.ts` works with the installed OpenNext version, so an in-app move to a newer build becomes a full load. Test it in a built Worker. If it does not work cleanly, leave it out and describe what happened.

## Constraints

- No behaviour change. Server errors must still reach Sentry with the same scrubbing.
- The self-hosted build is unaffected.
- No patched dependency without a test that fails when the dependency changes.

## Tests

- Manifest step: equal content for every page, and a clear failure for a shape it does not know.
- Bundle check: passes at the limit, fails above it, names the cause.
- Server error reporting still sends one scrubbed event.

## Verification

- The section 1 table again for the final build, beside the first.
- `/login`, `/`, `/issues` and one API route answer correctly in `wrangler dev`.
- The tests above and the typecheck.

## Acceptance criteria

- [ ] The report shows where the time and size went, before and after.
- [ ] CPU for a cold `/login` falls by at least 40% at the median, or the report shows what prevents it.
- [ ] A check stops the bundle growing past its limit.
