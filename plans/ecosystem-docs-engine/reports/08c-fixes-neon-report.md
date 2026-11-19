# Phase 8c: Browser-check defect fixes (D1–D6)

Fixer: Gemini 4 Neon. Date: 2026-11-19. Branch: `feature/ecosystem-docs-engine` (working tree only; nothing committed, pushed, stashed, reset, or switched; `plans/mcp-tool-surface` and `scripts/agent-tools/fleet-reap.sh` left untouched).

Source report: `plans/ecosystem-docs-engine/reports/08b-browser-check.md`.

## Defect fixes

### D1 — High: doc set landing pages crashed calling client export `docsMenuLabel` from Server Component
- Moved `docsMenuLabel` into non-client `src/features/docs/docs-catalog.ts`.
- Updated `src/features/docs/components/docs-set-view.tsx` and `src/features/docs/components/docs-set-menu.tsx` to import `docsMenuLabel` from `../docs-catalog.js`, and deleted the export from `'use client'` module `docs-set-menu.tsx`.
- Added unit coverage for `docsMenuLabel` in `src/features/docs/docs-catalog.test.ts`.
- Added a Node-environment server render & RSC boundary test in `src/features/docs/components/docs-set-view.server.test.tsx` (`renderToStaticMarkup(<DocsSetView ... />)` for both product sets and project sets, plus static boundary checks verifying `docs-set-view.tsx` has no `'use client'`, never imports non-component helpers from `'use client'` modules, and `docs-set-menu.tsx` no longer exports `docsMenuLabel`).

### D2 — High: `docs.write` broke `getProjectConfig` and Guides set with 400 on fresh projects
- Added `docsUnitsSourceObservation(source)` in `apps/api/src/modules/docs/docs.units.repository.ts` and stored that valid `ProjectSourceObservation` (`kind: 'workspace'`, `packageIdentity: null`, `manifests: []`, plus `key`, `rootPath`, `worktree`, `vcs`, `trust`, `observedAt`) on both `create` and `update` in `tx.projectSource.upsert`, while keeping `DocsSourceEvidence` unchanged for `publishBatch`.
- Updated `apps/api/src/modules/software/software.sources.ts` (`projectCapabilities` and `listProjectSources`) to parse `source.observation` with `projectSourceObservationSchema.safeParse` and skip unreadable/legacy rows instead of throwing.
- Added a DB-backed integration test (`writeUnits` then `getProjectConfig` on a fresh project) in `apps/api/src/modules/docs/__tests__/docs.units.integration.test.ts` (runs when `PROJECTS_DOCS_DB_TESTS=1`).
- Added a repository/service-level and mock-free parse test in `apps/api/src/modules/docs/__tests__/docs.write-project-config.test.ts` (runs without a live DB; captures the row persisted by real `writeBatch`, validates it with real `projectSourceObservationSchema.parse`, runs real `getProjectConfig` -> real `software.projectCapabilities` -> real `listProjectSources`, and verifies legacy pre-D2 rows are skipped without failing capability inference).

### D3 — Medium: invalid HTML (`<li>`/`<div>` inside `<p>`) and hydration error on endpoint pages with enum values
- Added block-child validation in `sdk/src/docs-markdoc/validate.ts`: rejects any `{% enum-value %}` inside `{% attribute %}` that is not a block child (direct block child or standalone pure-tag paragraph), emitting a one-sentence teaching error (`code: 'invalid-parent'`, `tag: 'enum-value'`) instructing the writer to insert a blank line before the first `{% enum-value %}`.
- Updated `sdk/src/docs-markdoc/validate.test.ts`: added the blank line in the §4.2 #3 valid fixture and added tests rejecting inline `{% enum-value %}` after prose without a blank line or mid-sentence, while accepting blank-line-separated, multi-line, and standalone `{% enum-value %}` children.
- Updated `apps/api/src/modules/docs/docs.reference-generators.ts` (`renderAttributeMarkdoc`) to emit a blank line between `attr.description` and `{% enum-value %}` so generated reference Markdoc passes the new validator rule.
- Updated `src/features/docs/markdoc/components/attribute-tags.tsx` (`Attribute`) with `splitAttributeChildren` to flatten `Fragment` and `<p>` children before splitting `EnumValue` (and nested `Attribute`), trimming empty whitespace paragraphs and rendering enum items inside `<ul className="divide-line divide-y">`.
- Updated `src/features/docs/markdoc/sanitize.ts` (`normalizeNode` for `Attribute`) to also lift `EnumValue` and `Attribute` tags out of `<p>` so `__enumCount`/`__hasNested` and normalized trees stay consistent for legacy stored pages.
- Added DOM, direct `<Attribute>`, and `renderToStaticMarkup` tests in `src/features/docs/markdoc/markdoc-renderers.test.tsx` asserting no `<li>` or `<div>` appears inside `<p>` and every `[data-markdoc-tag="enum-value"]` renders directly inside `<ul>`.
- Note: existing Phase 7 staged files under `plans/ecosystem-docs-engine/staging/` were not bulk-modified here; they render cleanly via the `Attribute`/`sanitize.ts` fix, and will need a blank line before `{% enum-value %}` when published through the updated write-time validator.

### D4 — Low: reader opening `/docs/maintain` was sent to `/no-access`
- Updated `src/app/(app)/projects/[projectId]/docs/maintain/page.tsx` to call `requireAppAccess({ module: 'projects' })` (removing the `permission: 'docs.maintain'` requirement) and check `if (!canAccess(access, 'docs.maintain')) redirect(base)` to `/projects/${encodeURIComponent(projectId)}/docs`.
- Updated `src/app/(app)/projects/[projectId]/docs/maintain/page.test.tsx` and added a test confirming a reader without `docs.maintain` is redirected to `/projects/prj_1/docs` without mounting `DocsBulkData`.

### D5 — Low: `llms.txt` printed the Project work description
- Dropped the `> <catalog.project.description>` blockquote (and removed the `catalog.project.description` fallback on the synthetic project overview entry) in `src/features/docs/docs-llms-txt.ts`.
- Updated inline snapshots and added explicit non-inclusion assertions in `src/features/docs/docs-llms-txt.test.ts` and `src/app/api/projects/[projectId]/docs/llms.txt/route.test.ts`.

### D6 — Low: reader header cramped at 390 px
- Added optional `className` prop to `DocsSearchForm` in `src/features/docs/components/docs-shell.tsx` while keeping `w-full sm:max-w-72`.
- Updated `src/features/docs/components/docs-reader-header.tsx`: stacked `<header>` vertically below 640 px (`flex-col gap-y-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-4`), replaced the crushing `flex-1` on the controls wrapper with `w-full ... sm:w-auto sm:flex-none`, and gave `DocsSearchForm` its own full-width row below 640 px (`order-3 basis-full sm:order-none sm:w-auto sm:basis-auto`), keeping the desktop `[Toggle] [Search] [Maintain]` layout at `>= 640 px`.
- Added narrow-viewport header layout assertions in `src/features/docs/components/docs-shell.test.tsx`.

## Verification

| Check | Command | Result |
|---|---|---|
| SDK docs-markdoc tests | `pnpm --filter @876/projects exec vitest run src/docs-markdoc` | **PASS** — 2 files, 34/34 tests |
| Web docs & route tests | `pnpm vitest run src/features/docs "src/app/(app)/projects/[projectId]/docs" "src/app/api/projects/[projectId]/docs/llms.txt/route.test.ts"` | **PASS** — 50 files, 390/390 tests (includes new `docs-set-view.server.test.tsx`, D3, D4, D5, D6 tests) |
| API docs & software unit tests (no DB) | `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/docs/__tests__ src/modules/software --exclude '**/*.integration.test.ts'` | **PASS** — 50 files, 488/488 tests (includes new `docs.write-project-config.test.ts` and `docs.reference-generators.test.ts`) |
| DB-backed `docs.units.integration.test.ts` | Not executed (`pg_ready=no`, `PROJECTS_DOCS_DB_TESTS` unset) | Covered by no-DB real-module test `docs.write-project-config.test.ts`; DB test added in `docs.units.integration.test.ts` |
| ESLint (web touched files) | `pnpm exec eslint <16 touched web files>` | **PASS** — 0 errors, 0 warnings |
| ESLint (API touched files) | `pnpm --filter @876/projects-api exec eslint --config eslint.config.mjs <5 touched api files>` | **PASS** — 0 errors |
| ESLint (SDK touched files) | `pnpm --filter @876/projects exec eslint src/docs-markdoc/validate.ts src/docs-markdoc/validate.test.ts` | **PASS** — 0 errors (2 pre-existing warnings in `validate.ts`: unused type import on L13, unused eslint-disable on L369) |
| `tsc --noEmit` (root web) | `NODE_OPTIONS=--max-old-space-size=4096 pnpm exec tsc --noEmit` | **PASS** — 0 errors |
| `tsc --noEmit` (SDK) | `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects exec tsc --noEmit` | **0 errors in touched files** (1 pre-existing unrelated error in `sdk/src/resources/reviews.test.ts:83`) |
| `tsc --noEmit` (API) | `NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @876/projects-api exec tsc --noEmit` | **0 errors in touched files** (266 pre-existing errors in 58 unrelated files; none in touched files) |

## Files modified / created

- Modified:
  - `src/features/docs/docs-catalog.ts`
  - `src/features/docs/docs-catalog.test.ts`
  - `src/features/docs/components/docs-set-menu.tsx`
  - `src/features/docs/components/docs-set-view.tsx`
  - `apps/api/src/modules/docs/docs.units.repository.ts`
  - `apps/api/src/modules/docs/docs.reference-generators.ts`
  - `apps/api/src/modules/docs/__tests__/docs.units.integration.test.ts`
  - `apps/api/src/modules/software/software.sources.ts`
  - `sdk/src/docs-markdoc/validate.ts`
  - `sdk/src/docs-markdoc/validate.test.ts`
  - `src/features/docs/markdoc/components/attribute-tags.tsx`
  - `src/features/docs/markdoc/sanitize.ts`
  - `src/features/docs/markdoc/markdoc-renderers.test.tsx`
  - `src/app/(app)/projects/[projectId]/docs/maintain/page.tsx`
  - `src/app/(app)/projects/[projectId]/docs/maintain/page.test.tsx`
  - `src/features/docs/docs-llms-txt.ts`
  - `src/features/docs/docs-llms-txt.test.ts`
  - `src/app/api/projects/[projectId]/docs/llms.txt/route.test.ts`
  - `src/features/docs/components/docs-shell.tsx`
  - `src/features/docs/components/docs-reader-header.tsx`
  - `src/features/docs/components/docs-shell.test.tsx`
- Created:
  - `src/features/docs/components/docs-set-view.server.test.tsx`
  - `apps/api/src/modules/docs/__tests__/docs.write-project-config.test.ts`
  - `plans/ecosystem-docs-engine/reports/08c-fixes-neon-report.md`
