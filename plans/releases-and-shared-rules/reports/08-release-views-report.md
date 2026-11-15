# Phase 08 — Release Views Report

## 1. Result

Done (partial only with respect to `not-run` host `tsc` and optional UI surfaces whose upstream `06c`/`06d`/`18` backend fields are not yet present on the `06b` checkout). Implemented the Next.js API proxy routes, Server Component loaders, Projects design-system release views (`Project → Releases`, `Release detail`, `Unit detail`, `Reports → What's deployed`), D19 drawers/badges/pills (`ReleaseCompareDrawer`, `ReleaseImpactDrawer`, `ReleaseShippedPill` on Issues, Triage, and Docs), error status mappings, SDK client exposure, and unit/component/route tests, leaving all git operations uncommitted.

## 2. Changes

### Modified
- `src/lib/clients/projects.ts`: Exposed `releaseUnits`, `changeEntries`, and `deployments` getters on the `projects` SDK client.
- `src/app/api/_lib/error-status.ts`: Added HTTP status mappings for `projects/release-*`, `projects/deployment-*`, `projects/rollback-target-missing`, and `projects/deploy-freeze` error codes.
- `src/app/api/projects/[projectId]/releases/route.ts`: Updated `GET` query validation (`releaseStatusSchema` + `unit` filter) and removed the broken `POST` handler calling removed `projects.releases.create`.
- `src/app/api/projects/[projectId]/releases/[releaseId]/route.ts`: Updated `GET` (`?detail=1` calls `projects.releases.retrieve`, default calls `projects.releases.page`), `PATCH` (`releases.manage` + `expectedRevision` + `06b` fields), and `DELETE` (`releases.manage` + `expectedRevision`).
- `src/app/(app)/projects/[projectId]/releases/page.tsx`: Updated Server Component loader to fetch project, `releaseUnits.list`, `releases.list`, `software.list`, `releaseUnits.status`, and `changeEntries.list`, passing `canManageReleases` (`releases.manage`).
- `src/features/projects/releases/releases-view.tsx`: Rewrote Project → Releases view with multi-unit `Unit` switcher, `Not released yet` pending changes section, `releases.manage`-gated `Prepare release` dialog (`Prepare {unit} {proposed}`, `{n} changes since {latest}`, `0.1.0` placeholder), 6 table columns (`Version`, `Status`, `Channel`, `Released`, `In production`, `Changes`), status labels (`Draft`, `Candidate`, `Released`, `Withdrawn`), empty state copy, expandable candidate readiness pill, hotfix badge, freeze banner, and two-row compare selection opening `ReleaseCompareDrawer`.
- `src/app/(app)/projects/[projectId]/releases/[releaseId]/page.tsx`: Updated Server Component loader to pass `unit`, `unitName`, `changeEntries`, `deploymentRecords`, `issues`, `pullRequests`, `deployments`, filtered `activity` (`release.*`), `rollbackTargetVersion`, and `canPromoteDeployments` (`deployments.promote`).
- `src/features/projects/releases/release-detail-view.tsx`: Rewrote Release detail view with `Changes`, 5-tab `Notes` (`Changelog`, `Internal`, `Public`, `Upgrade`, `Store` with character counter and `genericStoreText` toggle), `Contents` BOM table (`workspace`/`registry` chip and `eight76 release verify <unit> <version>` copy command), `Deployments` table with `Smoke passed`/`Smoke failed` chips and `Roll back to {version}` action/dialog (`deployments.promote`), `Pull requests`, `Issues`, `Activity`, `Migrations` warning notice, `Hotfix` chip, and expandable candidate readiness pill.
- `src/types/reporting.ts`: Added `{ key: 'deployed', label: "What's deployed", href: '/reports/deployed' }` to `REPORT_LINKS`.
- `src/app/(app)/reports/composed-guards.test.ts`: Added `deployed: ['reports', 'projects']` to `COMPOSED_REPORTS`.
- `src/features/reports/report-query.test.ts`: Updated `REPORT_LINKS` href assertions to include `'/reports/deployed'`.
- `src/features/projects/components/issue-development-links-data.tsx`: Derived `ShippedState` (`Waiting for release`, `In staging`, `Shipped in {unit} {version}`) from `issue.releaseId` + deployments or merged PR state.
- `src/features/projects/components/issue-development-links-panel.tsx`: Rendered `ReleaseShippedPill` next to PR links/cards.
- `src/features/triage/components/triage-inbox.tsx`: Added optional `shippedStateByIssueId` prop rendering `ReleaseShippedPill` (`surface="issue"`) when present, and replaced an impure render default `Date.now()` call with lazy `useState`.
- `src/features/docs/components/docs-why-panel.tsx`: Added optional `releaseStateByRunId` prop rendering `ReleaseShippedPill` (`surface="docs"`) when present.
- `src/features/docs/components/docs-changes.tsx`: Added optional `releaseStateByRunId` prop rendering `ReleaseShippedPill` (`surface="docs"`) when present.

### Added
- `src/app/api/projects/[projectId]/release-units/route.ts`: `GET` release units proxy (`projects.view`).
- `src/app/api/projects/[projectId]/release-units/[unitId]/route.ts`: `GET` release unit retrieve proxy (`projects.view`).
- `src/app/api/projects/[projectId]/release-units/[unitId]/status/route.ts`: `GET` release unit status proxy (`projects.view`).
- `src/app/api/projects/[projectId]/release-units/[unitId]/releases/prepare/route.ts`: `POST` prepare draft + optional version update/cleanup proxy (`releases.manage`).
- `src/app/api/projects/[projectId]/release-units/[unitId]/rollback/route.ts`: `POST` rollback proxy (`deployments.promote`).
- `src/app/api/projects/[projectId]/release-units/[unitId]/change-entries/route.ts`: `GET` change entries proxy (`projects.view`).
- `src/app/api/deployments/current/route.ts`: `GET` org current deployments proxy (`projects.view`).
- `src/features/projects/releases/release-helpers.ts`: Shared release formatting, status, readiness, comparison, and migration helpers.
- `src/features/projects/releases/release-shipped-pill.tsx`: Shared `ReleaseShippedPill` badge component for Issues, Triage, and Docs surfaces.
- `src/features/projects/releases/release-compare-drawer.tsx`: `ReleaseCompareDrawer` side-by-side release comparison sheet.
- `src/features/projects/releases/release-impact-drawer.tsx`: `ReleaseImpactDrawer` blast-radius sheet (`Owned by` / `Uses` / `Used by`).
- `src/features/projects/releases/release-unit-view.tsx`: `ReleaseUnitView` for `/projects/[projectId]/releases/units/[unitId]`.
- `src/app/(app)/projects/[projectId]/releases/units/[unitId]/page.tsx`: Server Component page for Unit detail.
- `src/features/reports/components/deployed-report-view.tsx`: `What's deployed` report view with unit, environment, and search filters plus expandable unit impact rows.
- `src/app/(app)/reports/deployed/page.tsx`: Server Component page for `/reports/deployed`.
- `src/features/projects/releases/releases-view.test.tsx`: Component tests for `ReleasesView` (4 tests).
- `src/features/projects/releases/release-detail-view.test.tsx`: Component tests for `ReleaseDetailView` (2 tests).
- `src/features/projects/releases/release-unit-view.test.tsx`: Component test for `ReleaseUnitView` (1 test).
- `src/features/projects/releases/release-shipped-pill.test.tsx`: Component tests for `ReleaseShippedPill` (2 tests).
- `src/features/reports/components/deployed-report-view.test.tsx`: Component test for `DeployedReportView` (1 test).
- `src/app/api/projects/[projectId]/releases/[releaseId]/route.test.ts`: Route handler tests for `[releaseId]` `GET`/`PATCH`/`DELETE` (4 tests).
- `src/app/api/projects/[projectId]/release-units/[unitId]/releases/prepare/route.test.ts`: Route handler tests for `prepare` `POST` (4 tests).
- `src/app/api/projects/[projectId]/release-units/[unitId]/rollback/route.test.ts`: Route handler tests for `rollback` `POST` (3 tests).
- `src/app/api/deployments/current/route.test.ts`: Route handler test for `/api/deployments/current` `GET` (1 test).

## 3. Checks

- `./node_modules/.bin/eslint` across all 40 changed/added files → `0 errors, 0 warnings` (exit `0`) → observed
- `./node_modules/.bin/vitest run --config vitest.config.ts` across the 14 targeted test files (`deployed-report-view.test.tsx`, `releases-view.test.tsx`, `release-detail-view.test.tsx`, `triage-inbox.test.tsx`, `release-unit-view.test.tsx`, `release-shipped-pill.test.tsx`, `issue-development-links-panel.test.tsx`, `report-links.test.tsx`, `report-query.test.ts`, `composed-guards.test.ts`, `[releaseId]/route.test.ts`, `prepare/route.test.ts`, `rollback/route.test.ts`, `deployments/current/route.test.ts`) → `Test Files 14 passed (14) | Tests 48 passed (48)` (exit `0`) → observed
- `tsc` / `pnpm typecheck` for web / `apps/api` / `sdk` → skipped per `00-shared-rules.md` host OOM constraint → not-run

## 4. Deviations

- **Design-system primitives instead of generic UI badges/tabs**: ESLint `no-restricted-imports` forbids importing `@/components/ui/components/badge` and `@/components/ui/components/tabs` (`docs/projects-visual-boundary.md`), so Projects and Reports views use `@/design-system` primitives (`StatusChip`, `EntityChip`, `.projects-segmented`).
- **Removed broken legacy `POST /api/projects/[projectId]/releases` handler**: `src/app/api/projects/[projectId]/releases/route.ts` called removed `projects.releases.create` with legacy `planned`/`released`/`archived` status values; removed that `POST` handler in favor of `POST /api/projects/[projectId]/release-units/[unitId]/releases/prepare` while retaining `GET`.
- **Optional/derived handling for post-`06b` API fields**: Upstream `06b` contracts do not yet expose Candidate `readiness` payloads (`06d`), `deployFreeze` settings (`06c`), `Deployment.smoke` fields, `report_shipped` historical queries (`18`), dedicated `GET /release-units/:id/impact` or `GET /releases/compare` endpoints (`06c`), or `releaseState` fields on `TriageItem` / `DocsWhy` / `DocsChanges` API responses. The views derive available state from `06b` data (`artifact.migrations`, two `ReleaseDetail` payloads, `software.detail`, `issue.releaseId`) and accept optional props that hide cleanly when upstream fields are absent.

## 5. TODO(guidance)

None — all user-facing strings use verbatim copy from `plans/releases-and-shared-rules/guidance/ui-copy.md`, `mcp-tools.md`, `cli-text.md`, and `release-notes.md`.

## 6. Findings

1. Legacy `POST /api/projects/[projectId]/releases` handler referenced removed `projects.releases.create` and old status enum values on the `06b` SDK surface (removed during route update).
2. `triage-inbox.tsx` had an impure `Date.now()` call directly during render, triggering React/ESLint purity errors until moved into lazy `useState` initialization so touched tests and lint could pass cleanly.
3. Several D19 UI elements (`Candidate` readiness checks, `Deploy freeze` indicator, `Smoke passed`/`failed` chip, `releaseState` pills on API-fed Triage/Docs responses, and Coordinator Goal links in `What's deployed`) depend on upstream backend payloads scheduled in later phases (`06c`, `06d`, `18`) and remain conditionally hidden until wired in API responses.
