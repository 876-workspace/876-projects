# Report: 18 delivery insights

## 1. Result

**done** — Completed Phase 18 (`plans/releases-and-shared-rules/briefs/18-delivery-insights.md`) on branch `lane-rules` without committing, pushing, merging, or deploying:

1. **Bug-introduced-in-release link (`Issue.introducedInReleaseId`)**:
   - Added nullable `introducedInReleaseId` + relation + `[tenantId, introducedInReleaseId]` index on `Issue` (with Postgres migration `20261115190000_issue_introduced_in_release` and regenerated Prisma client).
   - API accepts `introducedInReleaseId` on `issues` create/update, `issue_update` (API + MCP), and `escaped_defect_record` (API + MCP), validating tenant-scoped Release existence (allowing cross-Project links) and clearing on Release delete.
   - Web UI exposes/edits `"Introduced in"` only for `typeKey === 'bug'` (Issue detail rail and Edit Issue form), while the Release detail page shows a `"Known regressions"` card only when `regressions.length > 0`, with Issue links and regression link/unlink controls.
   - Exposed `listOpenRegressionsForUnit(tenantId, releaseUnitId, limit)` in `apps/api/src/modules/releases` so release notes generators can attach open regressions cleanly (see Deviations).

2. **Delivery report (`GET /v1/organizations/:organizationId/reports/delivery`)**:
   - Computes the four delivery insights metrics (`deploymentFrequency`, `leadTimeSeconds`, `changeFailureRate`, `timeToRestoreSeconds`) as `{ value, sampleSize, reason }`, returning `value: null` and `reason: 'Not enough deployments yet'` when `sampleSize < 3`, plus `weeklySeries` (`{ weekStart, deployments, failures }`).
   - Supports JSON and CSV export, optional `projectId` and `unit` filters, and team-scoped project visibility.
   - Exposed through SDK (`projects.reports.delivery`), MCP (`report_delivery` with exact description from `plans/releases-and-shared-rules/guidance/mcp-tools.md`), Next.js API route (`/api/reports/delivery`), and Reports tab (`/reports/delivery` titled `"Delivery"` with exact metric card titles `"Deploys per week"`, `"Lead time to production"`, `"Change failure rate"`, `"Time to restore"`, Recharts `ChartContainer` weekly bar chart, and Project/Unit filters).

## 2. Files changed

### Prisma schema, migration & generated client
- `apps/api/prisma/schema/issue.prisma` — Added `introducedInReleaseId`, `"IssueIntroducedInRelease"` relation (`onDelete: SetNull`), and `@@index([tenantId, introducedInReleaseId])`.
- `apps/api/prisma/schema/release.prisma` — Split `Release` Issue relations into `issues` (`"IssueTargetRelease"`) and `introducedInIssues` (`"IssueIntroducedInRelease"`).
- `apps/api/prisma/migrations/20261115190000_issue_introduced_in_release/migration.sql` — New migration adding `introduced_in_release_id`, composite index, and foreign key (`ON DELETE SET NULL`).
- Regenerated Prisma client in `apps/api/src/db/generated/prisma/` (gitignored).

### Express API (`apps/api`)
- `apps/api/src/modules/issues/issues.schemas.ts` — Added `introducedInReleaseId` to create/update body schemas.
- `apps/api/src/modules/issues/issues.repository.ts` — Added `introducedInReleaseId` persistence and cleanup in `clearIssueRelease`.
- `apps/api/src/modules/issues/issues.serializers.ts` — Serialized `introducedInReleaseId` on `SerializedIssue`.
- `apps/api/src/modules/issues/issues.service.ts` — Validated `introducedInReleaseId` via tenant-scoped Release resolution and recorded `introduced-in-release-changed` event.
- `apps/api/src/modules/reviews/reviews.escaped.ts` — Forwarded optional `introducedInReleaseId` onto the target Issue via `updateIssue` after Issue/Execution validation.
- `apps/api/src/modules/releases/releases.repository.ts` — Loaded `regressions` on `getReleasePageData` and added `listOpenRegressionsForUnit`.
- `apps/api/src/modules/releases/releases.service.ts` — Returned `regressions` from `getReleasePage` and exported `listOpenRegressionsForUnit`.
- `apps/api/src/modules/reports/reports.schemas.ts` — Added `deliveryReportQuerySchema`.
- `apps/api/src/modules/reports/reports.serializers.ts` — Added `DeliveryMetricFigure`, `DeliveryWeeklyPoint`, `DeliveryReport`, and `deliveryReportToCsv`.
- `apps/api/src/modules/reports/reports.repository.ts` — Added `retrieveReportReleaseUnit`, `listDeliveryDeployments`, `listDeliveryChangeEntriesWithMergeTimes`, and `listDeliveryRegressionBugs`.
- `apps/api/src/modules/reports/delivery-report.service.ts` — New service implementing `computeDeliveryMetrics` and `getDeliveryReport`.
- `apps/api/src/modules/reports/reports.controller.ts`, `reports.routes.ts`, `index.ts` — Wired `GET /reports/delivery` (JSON & CSV) and exported `delivery-report.service`.
- API tests: `apps/api/src/modules/reports/__tests__/delivery-report.test.ts` (new), `apps/api/src/modules/reports/__tests__/reports-routes.test.ts`, `apps/api/src/modules/issues/__tests__/issues.test.ts`, `apps/api/src/modules/reviews/reviews.escaped.test.ts`, `apps/api/src/modules/releases/__tests__/releases.service.test.ts`.

### SDK (`sdk`)
- `sdk/src/types.ts`, `sdk/src/types/reviews.ts`, `sdk/src/contracts.ts`, `sdk/src/index.ts` — Added `introducedInReleaseId` on Issue and `escapedDefectRecordSchema`; added and re-exported `deliveryMetricFigureSchema`, `deliveryWeeklyPointSchema`, `deliveryReportSchema`, `GetDeliveryReportQuery`, and corresponding types.
- `sdk/src/resources/reports.ts` — Added `reports.delivery(organizationId, query, opts?)` for JSON and CSV.
- `sdk/src/resources/releases.ts` — Extended `releases.page` response schema with `regressions`.
- SDK test: `sdk/src/resources/reports.test.ts`.

### MCP (`mcp`)
- `mcp/src/schemas.ts` — Added `introducedInReleaseId` (`TODO(guidance)`) to `issueUpdateSchema`; added `reportDeliveryInputSchema`, `reportDeliveryOutputSchema`, and `ReportDeliveryArgs`.
- `mcp/src/handlers.ts` — Forwarded `introducedInReleaseId` in `handleIssueUpdate`.
- `mcp/src/review-tools.ts` — Added `introducedInReleaseId` (`TODO(guidance)`) to `escapedDefectRecordInputSchema` and forwarded it in `handleEscapedDefectRecord`.
- `mcp/src/format.ts` — Added `formatDeliveryReport`.
- `mcp/src/handlers.releases.ts` — Added `handleReportDelivery`.
- `mcp/src/tool-policy.ts`, `mcp/src/tool-authorization.ts`, `mcp/src/tool-definitions.ts` — Registered `report_delivery` (`projects.read` / `projects.view`) with verbatim guidance description.
- MCP tests: `mcp/src/handlers.test.ts`, `mcp/src/handlers.releases.test.ts`, `mcp/src/review-tools.test.ts`, `mcp/src/server.test.ts`, `mcp/src/tool-policy.test.ts`.

### Next.js app & UI (`src`)
- `src/types/reporting.ts` — Added `'delivery'` to `REPORT_SLUGS` and `{ key: 'delivery', label: 'Delivery', href: '/reports/delivery' }` to `REPORT_LINKS`.
- `src/features/reports/types.ts` — Added `DeliveryMetricFigure`, `DeliveryWeeklyPoint`, `DeliveryReport`.
- `src/features/reports/report-query.ts` — Added optional `projectId` and `unit` query params to `csvExportHref`.
- `src/app/api/issues/route.ts`, `src/app/api/issues/[issueRef]/route.ts` — Allowed `introducedInReleaseId` in strict Issue request schemas.
- `src/app/api/reports/delivery/route.ts` — New authenticated (`module: 'reports'`, `permission: 'projects.view'`) JSON & CSV route handler.
- `src/features/reports/components/delivery-report-view.tsx`, `delivery-report-data.tsx`, `src/app/(app)/reports/delivery/page.tsx` — New `"Delivery"` report tab, Server Component loader, metric cards, insufficient-sample caption, filters, and Recharts `ChartContainer` weekly bar chart.
- `src/features/projects/components/issue-property-controls.tsx`, `src/app/(app)/issues/[issueRef]/_components/issue-meta-rail.tsx`, `issue-detail-data.tsx`, `src/features/projects/components/edit-issue-data.tsx`, `issue-form.tsx` — Bug-only `"Introduced in"` Release selector and metadata fact.
- `src/app/(app)/projects/[projectId]/releases/[releaseId]/page.tsx`, `src/features/projects/releases/release-detail-view.tsx` — Loaded `regressions` and rendered `"Known regressions"` card only when non-empty, with Issue links and link/unlink controls.
- Web tests: `src/app/api/reports/delivery/route.test.ts` (new), `src/features/reports/components/delivery-report-view.test.tsx` (new), `src/app/(app)/reports/composed-guards.test.ts`, `src/app/(app)/issues/[issueRef]/_components/issue-presentation.test.tsx`, `src/features/projects/releases/release-detail-view.test.tsx`.

## 3. Checks

- `cd apps/api && node src/scripts/prisma-generate.mjs` → exited 0 (`Generated Prisma Client (7.9.1) to ./src/db/generated/prisma`) → **observed**.
- `cd apps/api && node ../../node_modules/vitest/vitest.mjs run src/modules/reports/__tests__/delivery-report.test.ts src/modules/reports/__tests__/reports-routes.test.ts src/modules/issues/__tests__/issues.test.ts src/modules/reviews/reviews.escaped.test.ts src/modules/releases/__tests__/releases.service.test.ts` → 5 test files passed, 150 tests passed → **observed**.
- `cd apps/api && node ../../node_modules/eslint/bin/eslint.js --config eslint.config.mjs src/modules/reports src/modules/issues src/modules/releases src/modules/reviews/reviews.escaped.ts` → exited 0 (0 errors, 1 pre-existing warning in untouched `release-impact.ts:202`) → **observed**.
- `cd sdk && node ../node_modules/vitest/vitest.mjs run src/resources/reports.test.ts src/resources/releases.test.ts` → 2 test files passed, 16 tests passed → **observed**.
- `cd sdk && node ../node_modules/eslint/bin/eslint.js --config eslint.config.mjs src/contracts.ts src/index.ts src/resources/releases.ts src/resources/reports.ts src/resources/reports.test.ts src/types.ts src/types/reviews.ts` → exited 0 (0 errors, 4 pre-existing unused-type warnings in `src/resources/releases.ts`) → **observed**.
- `cd mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` → 0 errors in edited files; 3 pre-existing errors in untouched fixtures (`src/format.test.ts:586`, `src/handlers.delivery.test.ts:326, 1614`) → **observed**.
- `cd mcp && node ../node_modules/vitest/vitest.mjs run src/handlers.releases.test.ts src/server.test.ts src/tool-policy.test.ts src/handlers.test.ts` → 4 test files passed, 71 tests passed → **observed**.
- `cd mcp && node ../node_modules/vitest/vitest.mjs run src/review-tools.test.ts` → 1 test file passed, 10 tests passed → **observed** (note: when run concurrently with the 4 heavy MCP suites above, `review_machine_scan` exceeded vitest's 5000ms default timeout under CPU contention; standalone it passed at 4756ms).
- `cd mcp && node ../node_modules/eslint/bin/eslint.js --config eslint.config.mjs src/format.ts src/handlers.releases.ts src/handlers.releases.test.ts src/handlers.ts src/handlers.test.ts src/review-tools.ts src/schemas.ts src/server.test.ts src/tool-authorization.ts src/tool-definitions.ts src/tool-policy.ts src/tool-policy.test.ts` → exited 0 (0 errors, 3 pre-existing `_`-prefixed unused-var warnings on untouched lines; `src/review-tools.test.ts` has a pre-existing `no-explicit-any` error at line 771 and was excluded from this check) → **observed**.
- `node node_modules/vitest/vitest.mjs run src/app/api/reports/delivery/route.test.ts src/features/reports/components/delivery-report-view.test.tsx src/features/reports/components/report-links.test.tsx "src/app/(app)/reports/composed-guards.test.ts" src/features/projects/releases/release-detail-view.test.tsx "src/app/(app)/issues/[issueRef]/_components/issue-presentation.test.tsx"` → 6 test files passed, 27 tests passed → **observed**.
- `node node_modules/eslint/bin/eslint.js ...` (all 21 modified/created Next.js `src/` files) → exited 0 (0 errors, 0 warnings) → **observed**.
- `node scripts/check-api-workspace.mjs && node scripts/check-instructions.mjs` → exited 0 → **observed**.
- API Postgres DB integration tests (`test:issues-db`, `test:releases-db`, etc.) → **could-not-run-here** (`127.0.0.1:55438` returned `ECONNREFUSED`; `pg_isready` / `docker` unavailable on host).
- `tsc` for `apps/api`, `sdk`, and Next.js web app → **not-run** (prohibited on main host per `00-shared-rules.md` OOM constraint).

## 4. Deviations

- **Release notes context helper (`release_notes_context`)**: Phase 10's `release_notes_context` MCP tool does not exist on this branch (`lane-rules`). Instead of inventing an unrequested MCP tool, exposed reusable `listOpenRegressionsForUnit(tenantId, releaseUnitId, limit)` in `apps/api/src/modules/releases/releases.service.ts` (`releases.repository.ts`) and wired `"Known regressions"` into the Release detail page (`releases.page` / `ReleaseDetailView`). When `release_notes_context` is ported or implemented on the branch, it can call `listOpenRegressionsForUnit` directly.
- **Migration execution**: Generated migration SQL in `apps/api/prisma/migrations/20261115190000_issue_introduced_in_release/migration.sql` and regenerated the Prisma client; could not apply `prisma migrate deploy` here because local PostgreSQL is not running (`127.0.0.1:55438` `ECONNREFUSED`).

## 5. TODO(guidance)

Copy without verbatim definitions in `plans/releases-and-shared-rules/guidance/`:

- `mcp/src/schemas.ts:672`: `issueUpdateSchema.introducedInReleaseId` parameter description.
- `mcp/src/review-tools.ts:336`: `escapedDefectRecordInputSchema.introducedInReleaseId` parameter description.
- `src/app/(app)/reports/delivery/page.tsx:44`: Delivery report page subtitle.
- `src/features/reports/components/delivery-report-view.tsx:56`: Weekly series chart tooltip/legend series labels (`Deployments`, `Failures`).
- `src/features/reports/components/delivery-report-view.tsx:88`: Sample count caption (`N deployments`, `N rolled-back/failed deploys`).
- `src/features/reports/components/delivery-report-view.tsx:124`: Project and Release Unit filter labels (`Project`, `Release unit`, `All projects`, `All units`).
- `src/features/reports/components/delivery-report-view.tsx:196`: Weekly deployments chart heading (`Deployments & failures per week`).
- `src/features/projects/components/issue-property-controls.tsx:597`: `"Introduced in"` inline control `aria-label`.
- `src/app/(app)/issues/[issueRef]/_components/issue-meta-rail.tsx:208`: `"Introduced in"` fact label.
- `src/features/projects/components/issue-form.tsx:1044`: `"Introduced in"` edit form label and unset option.
- `src/features/projects/releases/release-detail-view.tsx:699`: `"Known regressions"` unlink button label (`Unlink`).
- `src/features/projects/releases/release-detail-view.tsx:726`: `"Known regressions"` link button label (`Add regression`).

## 6. Next

- Run `prisma migrate deploy` and the API PostgreSQL integration suites (`test:issues-db`, `test:releases-db`, etc.) in an environment with the test PostgreSQL instance up.
- Run CI / remote typecheck across `apps/api`, `sdk`, and the Next.js web app (along with resolving the 3 pre-existing test-fixture type errors in `mcp/`).
- Populate `guidance/mcp-tools.md` and `guidance/ui-copy.md` for the `TODO(guidance)` strings listed above if desired.
- Wire `listOpenRegressionsForUnit` into `release_notes_context` when that MCP tool is present on the branch.
