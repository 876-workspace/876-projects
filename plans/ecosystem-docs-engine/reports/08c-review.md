# Phase 8c review: D1–D6 fixes

Reviewer: Claude Sonnet (read-only). Date: 2026-11-19. Scope: uncommitted working tree on `feature/ecosystem-docs-engine`, excluding `plans/mcp-tool-surface` and `scripts/agent-tools/fleet-reap.sh`.

## Verdict: accept, with two non-blocking fixes (F1, F2) and one follow-up that must happen before publishing (F3)

I reran the touched tests:

| Suite | Result |
|---|---|
| `sdk` `src/docs-markdoc` | 34/34 pass |
| web `src/features/docs`, `(app)/projects/[projectId]/docs`, `llms.txt/route.test.ts` | 50 files, 390/390 pass |
| API `src/modules/docs/__tests__` and `src/modules/software`, integration excluded | 50 files, 488/488 pass |

I did not run the DB-backed `docs.units.integration.test.ts`, which needs `PROJECTS_DOCS_DB_TESTS=1` and a database. No dependencies, version fields or weakened assertions were added. The only existing assertion that changed is the §4.2 #3 valid fixture, which got a blank line to satisfy the new D3 rule (see F3).

## Per defect

- **D1: correct and complete.** `docsMenuLabel` now lives in `docs-catalog.ts`, which has no `'use client'`. Both consumers import it from there, and the client export is gone.
  - The render half of the new server test would also pass on the old code. Vitest does not apply the RSC client-module boundary, so `renderToStaticMarkup` happily calls the client export.
  - The test still fails on the old code, through the static checks. `'docsMenuLabel' in docsSetMenuModule` would be true. The import scan would flag lowercase `docsMenuLabel` imported from the client module `docs-set-menu.js`.
  - So the regression guard is real but indirect (see F1).
- **D2: correct, and the test is honest.** `docsUnitsSourceObservation` builds a valid `ProjectSourceObservation`, used for both create and update. `safeParse` with skip in `projectCapabilities` and `listProjectSources` handles legacy rows.
  - `docs.write-project-config.test.ts` drives the real `writeBatch`. It mocks only the Prisma transaction and `publishBatch`, and captures the row `writeBatch` actually wrote. It parses that row with the real `projectSourceObservationSchema` and runs the real `getProjectConfig`, `projectCapabilities` and `listProjectSources`. The old code would throw on the parse, so the test fails there.
  - The legacy-row test covers both the skip and a valid row alongside it.
  - Gap: the non-null `vcs` mapping is untested (see F2).
- **D3: renderer, sanitize and generator are correct.**
  - The validator rule accepts a blank-line-separated block, several consecutive enum lines, nested attributes, and enum values with no description.
  - It rejects an enum value placed inline after prose, and one followed by trailing text. I confirmed this with an ad-hoc scan, now deleted.
  - The rule does reject a pattern that used to be valid. That is intended, but see F3.
  - The renderer tests assert no `<li>` or `<div>` inside `<p>`, and that every enum-value sits directly under `<ul>`.
- **D4: correct.** A reader without `docs.maintain` is redirected to `/projects/<id>/docs` before any data load, and a test covers it. The redirect runs before `requireProjectsContext`, which is fine.
- **D5: correct.** The description blockquote and its fallback are removed, with explicit non-inclusion assertions.
- **D6: plausible.** Layout classes and assertions are in place. Nothing verified it at 390 px in a real browser.

## Findings

### F1 (low): D1 render assertions do not guard the bug
`src/features/docs/components/docs-set-view.server.test.tsx:21-72`
The `renderToStaticMarkup` test passes on the old code. The static-source test at `:74-117` carries the whole guard.
Fix: say so in a comment above the first test, for example "markup test checks output only; the RSC client-boundary regression is guarded by the static checks below". Optionally add `expect(docsSetMenuModule).not.toHaveProperty('docsMenuLabel')` inside the first test too. No behaviour change is needed.

### F2 (low): no test maps a non-null `vcs` into the observation
`apps/api/src/modules/docs/docs.units.repository.ts:111-137`, `apps/api/src/modules/docs/__tests__/docs.write-project-config.test.ts:150-169`
The tests only use `vcs: null` and `worktree: null`. A mapping slip, such as a missing `remoteUrl` or a wrong `provider` enum, would be caught only by `tsc`.
Fix: add one case to the "builds a docs-units observation" test with `vcs: { provider: 'git', branch: 'main', revision: 'abc' }` and `worktree: 'wt'`. Use whatever provider value `DocsSourceEvidence` allows. Assert that `projectSourceObservationSchema.parse` succeeds.

### F3 (medium, process, not a code defect): 9 of the 10 staged pages that use `{% enum-value %}` now fail write-time validation
Run through `validateMarkdoc`, these staged pages each report an `enum-value` error, and each unit would be refused by `docs.write` until fixed:
- `staging/CONS/internals/console-rbac-pattern.md:37`
- `staging/CORE/internals/plan-and-subscription-data-model.md:42`
- `staging/CORE/operations/edge-provider-configuration.md:21`
- `staging/CRM/internals/crm-service-and-auth-boundaries.md:78`
- `staging/ENT/internals/work-profile-and-iam-boundaries.md:76`
- `staging/PERS/reference/personalization-api.md:87`
- `staging/PROJ/internals/projects-domain-entities.md:39`
- `staging/PROJ/operations/self-hosting-configuration.md:39`
- `staging/PROJ/reference/ai-plans-and-subscriptions-api.md:40`

The 08c report acknowledges this. The fix is mechanical: insert one blank line before the first `{% enum-value %}` in each attribute. Do it before the Phase 7 publish. The writer's brief should also say it.

Each `enum-value` in a bad attribute reports its own error, for example 11 errors in one file. The single `fixHint` is correct. Optional: report only the first offending `enum-value` per attribute, to keep the write response short.

## Cleanup
Nothing is left running. No git changes were made, and the temporary scan file was removed.
