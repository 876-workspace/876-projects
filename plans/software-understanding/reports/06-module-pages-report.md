# Phase 6 report: module pages

| Item | Status |
|---|---|
| 0 Catalog discovery | DONE (API + SDK; CLI/MCP checks listed below) |
| API read models (`/catalog`, `/:entity/book`) | DONE |
| 1 Software tree | DONE (page, tab, tests; browser not run) |
| 2 Module page tabs | DONE except releases in History (no release-to-entity link exists) |
| 3 Differs side by side | DONE |
| 4 Owner actions | DONE |
| 5 Examples in plain fields | DONE |
| 6 Reuse docs parts, links | DONE (module to docs; docs why panel to module) |
| 7 Empty tabs, states | DONE (loading, error, forbidden notice, missing source) |

Context: continued from a first worker that stopped on quota. Searched before adding code: sdk/src/software-catalog.ts, software.seed.ts, software.system-map.ts, docs.why.ts.

## Item 0: catalog discovery
Kept the first worker's work (sdk/src/software-catalog.ts, software.seed.ts catalog mode, cli/src/software-sync.ts, daemon refresh hook, mcp collectors). Fixed: `globMatchesDir` in `sdk/src/software-catalog.ts` did not escape `*`, so `apps/*` workspace patterns matched nothing; every package was missed.
Tests added: `sdk/src/software-catalog.test.ts` (3), `apps/api/src/modules/software/software.seed.catalog.test.ts` (3: confirmed with commit and path, person's wording kept, removed source marked missing only inside its repository).
API read models added: `software.book.ts` (`catalog`, `book`), routes `GET /software-entities/catalog` and `GET /software-entities/:entityRef/book` guarded by `requireProjectAccess('read')`; SDK `software.catalog()` and `software.book()`. Test `software.book.test.ts` (4; second organization and private project).
Commands: `cd apps/api && npx vitest run src/modules/software --maxWorkers=1` (after book test: see final section).
API tsc with 6144 MB: 245 errors, same as baseline, none in the files touched.

## Items 1 to 7: web
Files: `src/app/(app)/projects/[projectId]/software/{page,loading,error}.tsx`, `software/[entityRef]/page.tsx`; `src/features/software/{module-words.ts,module-book-fixture.ts}` and `components/{software-tree,module-book-view,module-tabs,rule-card,rule-actions}.tsx`; `src/lib/client/software.ts` (updateStatement, reportProblem, createExample); web routes `api/projects/[projectId]/statements/[id]` (PATCH), `.../statements/[id]/problem` (POST), `api/projects/[projectId]/examples` (POST); `Software` tab in `project-tabs.tsx` (test list updated); `docs-why-panel.tsx` gets an "Open the module page" link (`moduleRef`), passed by `docs-why-data.tsx`.
Reuse: `DocsWhyPanel` (docs.why decisions) inside Overview and Technical; `docs.why` reader; project tabs, breadcrumb, header, card, StatusDot, button/input/textarea primitives; the existing statement and example APIs.
Decisions taken: tabs are links (`?tab=`) so the page is server-rendered and keyboard-reachable; "Answer" saves the answer as the agreed statement text and clears the question; "Report a problem" creates an Issue in the project, then records `observed: differs` with that Issue, because the server requires an Issue when the code differs. Status is always a sentence next to the dot.
Not done: releases in History (no release link to entities exists); Flows and Settings tabs are read-only (editing stays through the API/MCP).

## Checks (all with PROJECTS_*_URL on 127.0.0.1:55444, `--maxWorkers=1`)
- `apps/api: vitest run src/modules/software src/modules/docs src/modules/knowledge`: 63 files passed, 8 skipped; 564 tests passed. Observed.
- root `vitest run src/features/software src/features/docs src/app/api/projects`: 102 files, 618 tests passed. Observed.
- `cli: vitest run src/cli.test.ts src/daemon/local-tools-refresh`: 22 passed. `mcp: vitest run src/docs-collectors`: 19 passed. `sdk: vitest run src/software-catalog.test.ts`: 3 passed. Observed.
- tsc: root web (6144 MB) 0 errors; sdk, cli, mcp 0 errors; apps/api 245 errors = baseline, none new. Observed. Fixed a first-worker error in `cli/src/cli.ts` (usage `out.log` got two arguments).
- Browser at 390 and 1440 px, light/dark, keyboard only: NOT RUN (no browser here). Keyboard reachability is by construction (links and buttons, labelled fields) and covered by role-based component tests only.
- Database suites (`*-db`): not run; no schema change was made.
## Not done
Releases in History; browser verification; real-data check of catalog sync against a live API (daemon hook `local-tools-refresh` only unit-tested); `plans/.../runbook.md` untouched as instructed.
