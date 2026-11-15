# Phase 10: Release notes — Report

## 1. Result

Done. Implemented Phase 10 (release notes, approval gating, capability grouping, notes validator, MCP tools, UI note editors/approval, SDK preferences/contracts/guidance seed, CLI changelog markdown compatibility, Project update release/production evidence, and Delivery adoption upgrade notes) on branch `feature/releases-and-shared-rules` in `/root/projects/876-projects` without committing, pushing, merging, or deploying.

## 2. Changes

### API (`apps/api`)
- `apps/api/src/http/errors.ts` — added `projects/store-text-too-long` (HTTP 422) and `projects/release-notes-invalid` (HTTP 422) error entries.
- `apps/api/src/modules/releases/release-notes-validator.ts` (new) — pure validators (`validateChangeEntrySummary`, `claimsShippedWarning`, `findInternalReferences`, `findUnmatchedBullets`, `validateReleaseNotes`) producing `notes/vague-entry`, `notes/claims-shipped`, `notes/internal-reference` (Issue key pattern, repo paths, non-public `SoftwareEntity` keys), and `notes/no-entry`.
- `apps/api/src/modules/releases/change-entries.service.ts` — reads `releases.notes.lintMode` via `preferences.resolveForProject(organizationId, projectId, ['releases.notes.lintMode'])` on entry creation, attaches `warnings` when `'warn'`, and blocks with `projects/release-notes-invalid` when `'block'`.
- `apps/api/src/modules/releases/release-intelligence.repository.ts` — added `listNonPublicEntityKeys`, `listReleasedOfUnitForNotes`, `retrieveNotesContextRelations`, and bounded (4,000-char, newest-first) `findAdoptionUpgradeNotes`.
- `apps/api/src/modules/releases/release-notes.service.ts` (new) — implemented `getNotesContext` (deterministic context with change entries, Issues/Goals, ExecutionReports, Decisions & `why.waiverNote`, Verifications, BOM diff, `previousNotes`, `notesTemplate`, capability grouping defaulting to `'capability'` on `0.1.0`, and resolved `releases.notes.*` settings), `updateNotes` (Apple `4000` / Google `500` limits -> `projects/store-text-too-long`, `genericStoreText` / `store.generic: true` refusal when `userVisible`, `lintMode` `'off'|'warn'|'block'`), and `approveNotes` (`state: 'approved'`, `approvedBy`, `approvedAt`).
- `apps/api/src/modules/releases/release-readiness.ts` — updated `unapprovedNoteViews` (`public` requires approved `public` + `store`; `all` checks all present views and locales) and included `'notes'` in effective blocking readiness checks whenever `releases.notes.approval` is `'public'` or `'all'`.
- `apps/api/src/modules/releases/releases.activity.ts`, `releases.schemas.ts`, `releases.controller.ts`, `releases.routes.ts`, `index.ts` — wired `GET /releases/:releaseId/notes-context`, `PATCH /releases/:releaseId/notes` (`releases.manage`), and `POST /releases/:releaseId/notes/:view/approve` (`releases.publish`), plus `'notes_updated'` and `'notes_approved'` activity event types.
- `apps/api/src/modules/coordination/draft-context.service.ts` — added `releases` and `productionDeployments` (with approved public `headline`) to `getDraftContext`.
- `apps/api/src/modules/delivery/delivery.context-service.ts` — attached `upgradeNotes` (and `## Producer upgrade notes` section in Markdown brief context) when the Brief's Issue is an `adopt:…` adoption Issue or directly linked to a Release.
- Tests added/updated:
  - `apps/api/src/modules/releases/__tests__/release-notes.test.ts` (new)
  - `apps/api/src/modules/releases/__tests__/release-notes.integration.test.ts` (new)
  - `apps/api/src/modules/releases/__tests__/releases.routes.test.ts`
  - `apps/api/src/modules/releases/__tests__/releases.controller.test.ts`
  - `apps/api/src/modules/coordination/__tests__/draft-context.integration.test.ts` (also added `{ onboarding: true }` to `tenants.ensure` in `beforeAll` so workflow states are seeded cleanly on isolated DBs)
  - `apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts`, `delivery.takeover.test.ts`, `delivery.brief-snapshots.test.ts`

### SDK (`sdk/`)
- `sdk/src/preferences/catalog.ts` & `sdk/src/preferences/catalog.test.ts` — defined `releases.notes.style`, `releases.notes.locales`, `releases.notes.approval`, `releases.notes.genericStoreText`, and `releases.notes.lintMode`, and updated preference key assertions.
- `sdk/src/guidance/seed.ts` & `sdk/src/guidance/seed-cards.test.ts` — seeded `projects/release-notes` (`kind: 'rule'`, `workIntents: ['release']`, `enforcement: 'recommended'`) with body copied from `plans/releases-and-shared-rules/guidance/release-notes.md`.
- `sdk/src/types.ts`, `sdk/src/contracts.ts`, `sdk/src/coordination.ts`, `sdk/src/resources/releases.ts` — added release notes view/context/warning schemas, `briefContextSchema.upgradeNotes`, `changeEntrySchema.warnings`, `updateDraftContextSchema` `releases`/`productionDeployments`, and `releases.notesContext` / `updateNotes` / `approveNotes` client methods.

### CLI (`cli/`)
- `cli/src/release.ts` — preserved `body: changelogSection` alongside `markdown: changelogSection` in `nextNotes.changelog` during `release publish`.

### MCP (`mcp/`)
- `mcp/src/schemas.ts`, `mcp/src/format.ts`, `mcp/src/handlers.releases.ts`, `mcp/src/tool-definitions.ts`, `mcp/src/tool-policy.ts`, `mcp/src/tool-authorization.ts`, `mcp/src/handlers.releases.test.ts`, `mcp/src/server.test.ts` — added `release_notes_context` and `release_notes_update` (approval stays UI/API-only).

### Web App (`src/`)
- `src/app/api/projects/[projectId]/releases/[releaseId]/notes/route.ts` (new) & `route.test.ts` (new) — `PATCH` proxy enforcing `releases.manage`.
- `src/app/api/projects/[projectId]/releases/[releaseId]/notes/[view]/approve/route.ts` (new) & `route.test.ts` (new) — `POST` proxy enforcing `releases.publish`.
- `src/app/(app)/projects/[projectId]/releases/[releaseId]/page.tsx`, `src/features/projects/releases/release-detail-view.tsx`, `src/features/projects/releases/release-detail-view.test.tsx` — editable textareas per view, Apple (`4000`) & Google (`500`) character counters, save action, `Approve {view} notes` button gated by `canPublishReleases`, generic-store-text checkbox, and warnings display.

## 3. Checks

All checks below ran against the final working tree after all edits completed:

- **SDK full test suite**:
  `pnpm --filter @876/projects test` -> **passed** (`217 passed (217)` files, `2105 passed (2105)` tests).
- **API release & context unit tests**:
  `pnpm --filter @876/projects-api exec vitest run src/modules/releases/__tests__/releases.routes.test.ts src/modules/releases/__tests__/releases.controller.test.ts src/modules/releases/__tests__/releases.service.test.ts src/modules/releases/__tests__/release-notes.test.ts src/modules/releases/__tests__/release-intelligence.test.ts src/modules/delivery/__tests__/delivery.brief-context.test.ts src/modules/delivery/__tests__/delivery.takeover.test.ts src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts` -> **passed** (`8 passed (8)` files, `110 passed (110)` tests).
- **API Postgres integration tests (isolated container `876-projects-issues-test-postgres`, `127.0.0.1:55438`, throwaway DB `projects_release_notes_test`, dropped afterwards)**:
  - Note: ran `pnpm --filter @876/projects-api exec prisma generate` to sync the gitignored generated Prisma client (`apps/api/src/db/generated/prisma`) with `apps/api/prisma/schema/delivery.prisma` (`Verification.subjectType` / `subjectId`), pushed schema via `PROJECTS_DIRECT_DATABASE_URL` + `PROJECTS_DATABASE_URL`, and dropped `projects_release_notes_test` after both suites passed.
  - `PROJECTS_RELEASES_TEST_DATABASE_URL="postgresql://postgres@127.0.0.1:55438/projects_release_notes_test" PROJECTS_DIRECT_DATABASE_URL="postgresql://postgres@127.0.0.1:55438/projects_release_notes_test" PROJECTS_RELEASES_DB_TESTS=1 pnpm --filter @876/projects-api exec vitest run --config vitest.releases-db.config.ts` -> **passed** (`5 passed (5)` files, `23 passed (23)` tests, including `release-notes.integration.test.ts`).
  - `PROJECTS_PROJECTS_TEST_DATABASE_URL="postgresql://postgres@127.0.0.1:55438/projects_release_notes_test" pnpm --filter @876/projects-api exec vitest run --config vitest.projects-db.config.ts src/modules/coordination/__tests__/draft-context.integration.test.ts` -> **passed** (`1 passed (1)` file, `1 passed (1)` test).
- **CLI release tests**:
  `pnpm --dir cli exec vitest run src/release.test.ts` -> **passed** (`1 passed (1)` file, `10 passed (10)` tests).
- **MCP tests & TypeScript check**:
  - `pnpm --filter @876/projects-mcp exec vitest run src/handlers.releases.test.ts src/server.test.ts` -> **passed** (`2 passed (2)` files, `24 passed (24)` tests).
  - `cd mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` -> exit 2 with **3 pre-existing errors only** in untouched files (`src/format.test.ts:586` missing `subjectType`/`subjectId` on `Verification`, `src/handlers.delivery.test.ts:326` missing `subjectType`/`subjectId`, `src/handlers.delivery.test.ts:1614` unknown `docsTier1Gate`); **0 errors** in Phase 10 / `format.ts` / `schemas.ts` / `handlers.releases.ts` / `tool-definitions.ts` / `tool-policy.ts` / `tool-authorization.ts`.
- **Web release UI & API proxy route tests**:
  `pnpm exec vitest run src/features/projects/releases/release-detail-view.test.tsx src/app/api/projects/[projectId]/releases/[releaseId]/route.test.ts src/app/api/projects/[projectId]/releases/[releaseId]/notes/route.test.ts src/app/api/projects/[projectId]/releases/[releaseId]/notes/[view]/approve/route.test.ts` -> **passed** (`4 passed (4)` files, `12 passed (12)` tests).
- **Instruction hygiene**:
  `pnpm check:instructions` -> **passed** (`Instruction hygiene passed: 54 rule files, 6 indexes, 0 local instruction files.`).

## 4. Deviations

- Per `00-shared-rules.md`, TypeScript compilation (`tsc`) was **not** run on the web app, `apps/api`, or `sdk` packages.
- Only targeted Web UI/API route tests, CLI release tests, MCP release/server tests, API release/delivery/coordination tests, and full SDK tests were run rather than the entire monorepo test suite for every unrelated domain.

## 5. TODO(guidance)

Added in `sdk/src/preferences/catalog.ts` (lines 491–545) for the 5 new `releases.notes.*` preference definitions:
- `releases.notes.style` (`label` & `description`)
- `releases.notes.locales` (`label` & `description`)
- `releases.notes.approval` (`label` & `description`)
- `releases.notes.genericStoreText` (`label` & `description`)
- `releases.notes.lintMode` (`label` & `description`)

## 6. Findings

- Running Prisma `db push` / integration tests revealed two real bugs caught and fixed during verification:
  1. `preferences.resolveForProject` returns `ResolvedPreference[]` directly and requires a `keys` array, whereas initial Phase 10 drafts in `change-entries.service.ts` and `release-notes.service.ts` treated its return value as `{ data, error }`. Fixed to match all sibling callers in `releases/`.
  2. `release-readiness.ts` previously left `'notes'` as `'advisory'` unless `'notes'` was explicitly listed in `releases.readinessChecks`. Updated `readiness()` to enforce `'notes'` as blocking whenever `releases.notes.approval` is `'public'` or `'all'`.
- `apps/api/prisma.config.ts` reads `PROJECTS_DIRECT_DATABASE_URL` (from `.env*` if not overridden in process env) for Prisma `db` CLI commands, and the gitignored generated Prisma client (`apps/api/src/db/generated/prisma`) was behind `delivery.prisma` on `Verification.subjectType` / `Verification.subjectId` until `prisma generate` was run.
- `mcp` retains 3 pre-existing `tsc --noEmit` errors outside Phase 10 (`src/format.test.ts:586`, `src/handlers.delivery.test.ts:326,1614`).
