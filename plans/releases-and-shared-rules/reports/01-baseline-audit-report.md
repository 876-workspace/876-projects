# Phase 01: Baseline Audit Report

## Result

Done. Completed the read-only baseline audit across Community (`/root/projects/876-projects`) and Monorepo (`/root/projects/876`) covering Sections B–F (Section A dropped per decision D02) and Open questions, without modifying source/config files, committing, pushing, deploying, running builds/tests that execute the app, or connecting to any database.

## Changes

- `plans/releases-and-shared-rules/reports/01-baseline-audit-report.md` — created read-only baseline audit report (no other files touched).

## Checks

| Command / Verification | Result | Status |
| --- | --- | --- |
| `git -C /root/projects/876-projects rev-parse --abbrev-ref HEAD && git -C /root/projects/876-projects rev-parse HEAD` | Branch `feature/releases-and-shared-rules`, HEAD `6190d110109cec4a68adfa3424a0ea424ab36363` | observed |
| `git -C /root/projects/876 rev-parse --abbrev-ref HEAD && git -C /root/projects/876 rev-parse HEAD` | Branch `main`, HEAD `71f590e74ca58ade946d3255c62883ad16984a66` | observed |
| `git -C /root/projects/876-releases-wt rev-parse --abbrev-ref HEAD && git -C /root/projects/876-releases-wt rev-parse HEAD` | Branch `feat/releases-and-shared-rules`, HEAD `71f590e74ca58ade946d3255c62883ad16984a66` | observed |
| `cd /root/projects/876 && git grep -n 'manifest_version'` and `rg --no-ignore -l` | 33 tracked files (71 matched lines); 44 non-ignored files including 10 `apps/api/dist/` files and 1 generated Prisma file | observed |
| `rg -n '[Vv]ersion\s*[:=]\s*[0-9]\|_VERSION\s*='` (source files outside tests, migrations, fixtures, `dist`, `node_modules`) | Enumerated all format-version and revision-counter constants across both repos | observed |
| `rg -n` and Python scan across all `*.prisma` files in both repos | Enumerated every version and snapshot/payload column without database access | observed |
| Python diff of `/root/projects/876/{packages,apps}/*/package.json` vs `research/evidence.md:53-80` | Identified exact matches, 4 omitted packages, 4 omitted apps, devDependency, and vendored SDK tarball | observed |
| Python import parser across `/root/projects/876/packages/ui/src` | Extracted all 48 `@876/{crm,time,work,communications,account,telemetry}` import/re-export statements | observed |
| App execution, `tsc`, Vitest/Playwright, DB access, remote `vercel`/`netlify` CLI | Skipped per read-only brief constraints | not-run |

## Deviations

- **Community checkout path**: `01-baseline-audit.md:3` names `/root/projects/876-projects-release-plan` (read only), which does not exist under `/root/projects/`. Per `00-shared-rules.md:8-10`, `/root/projects/876-projects` (on `feature/releases-and-shared-rules`) was audited read-only instead; `/root/projects/876` (on `main`, matching `/root/projects/876-releases-wt` on `feat/releases-and-shared-rules`) was audited read-only as instructed.
- **`manifest_version` count (`40` vs `33`/`44`)**: `01-baseline-audit.md:17` references 40 files from `grep -rln manifest_version`. On current HEAD of `/root/projects/876`, `git grep -l 'manifest_version'` returns **33** tracked files (71 lines), while `rg --no-ignore -l` (excluding `node_modules`, `.venv`, `.git`, `.projects-source`, `.next`, `.turbo`) returns **44** files (adding 10 build artifacts in `apps/api/dist/` and `apps/api/src/db/generated/prisma/internal/class.ts`). Additionally, Community mirrors `manifest_version: 1` in `sdk/src/shared/core/types/provisioning.ts:47,66,130,177`.

## TODO(guidance)

None.

---

## Section B: Format-version fields and revision counters

Behavior categories used below:
- **Branches on value**: code implements distinct execution paths depending on version number.
- **Checks / rejects non-matching value**: code validates/asserts exact equality (`=== 1`, `!== 1`, `z.literal(1)`) without multi-version logic.
- **Literal / stores without branching**: emits or persists a constant version tag; no reader branches on it.
- **Revision counter / optimistic lock**: monotonic record version counter (`1`, `2`, ..., `+1`) or change comparison (`!==` / `>`), not a format version.

### B.1 Monorepo named audit targets (`/root/projects/876`)

| Target | Behavior | Proving paths and line numbers |
| --- | --- | --- |
| `manifest_version` | **Checks `z.literal(1)` and emits/defaults literal `1`; does NOT branch.** Every serializer/service hardcodes `1`, every validator requires `z.literal(1)` (with optional `.default(1)`), and UI displays `Version ${run.manifest_version}`. | Validators: `apps/api/src/modules/provisioning/provisioning.schemas.ts:208,331,352,396,473`, `apps/api/src/modules/provisioning/provisioning-import.schemas.ts:156`. Emitters/defaults: `apps/api/src/services/provisioning-catalog.ts:52` (`draft.manifest_version ?? 1`), `apps/api/src/modules/provisioning/provisioning.serializers.ts:16,130,186,216,285`, `provisioning.service.ts:80,664`. UI display: `apps/console/src/app/(app)/settings/orgs/provisioning/runs/[runId]/page.tsx:129`. Constant: `packages/server/src/finance-provisioning/index.ts:6`. |
| Report `version` (`packages/core/src/reports/definition.ts:75`) | **Checks / degrades on version mismatch.** Schema validates positive int; `saved-reports.service.ts` and report `export.ts` degrade (`reports/saved-report-degraded`, HTTP 422 in export) when `saved.baseReportVersion !== definition.version`. Does not branch across multiple formats. | `packages/core/src/reports/definition.ts:75`; `apps/billing-api/src/modules/reporting/saved-reports.service.ts:112,140,180`; `packages/billing/src/reports/export.ts:162`; `packages/projects-hosted/src/providers/billing/reports/export.ts:162`. All report defs in `packages/billing/src/reports/{organizations,expenses,receivables,sales,payments}.ts` and `packages/projects-hosted/src/providers/billing/reports/{expenses,receivables,sales,payments}.ts` set `version: 1`. |
| `apps/api/src/modules/provisioning/__tests__/provisioning-application-default-compat.test.ts` | **Not format-version compatibility.** Tests default-profile lookup compatibility when `retrieveManifest('application', '876-crm')` resolves an application slug to its default `apppr_*` profile via `resolveDefaultApplicationManifestTarget('876-crm')`. | `apps/api/src/modules/provisioning/__tests__/provisioning-application-default-compat.test.ts:1-85` (fixture carries `manifestVersion: 1` at line 28). |

#### All 33 tracked `manifest_version` files in `/root/projects/876`

| # | Path | Lines | Role |
| --- | --- | --- | --- |
| 1 | `apps/api/prisma/migrations/00000000000000_baseline/migration.sql` | 977, 1058 | DDL `INTEGER NOT NULL DEFAULT 1` on manifest and run tables |
| 2 | `apps/api/prisma/schema/provisioning-manifest.prisma` | 8 | `ProvisioningManifest.manifestVersion` (`@default(1) @map("manifest_version")`) |
| 3 | `apps/api/prisma/schema/provisioning-run.prisma` | 12 | `ProvisioningRun.manifestVersion` (`@default(1) @map("manifest_version")`) |
| 4 | `apps/api/scripts/import-provisioning.ts` | 79 | Seed script writes `manifest_version: 1` |
| 5 | `apps/api/src/modules/provisioning/__tests__/application-provisioning-profile.routes.test.ts` | 92, 293 | Route test fixture `manifest_version: 1` |
| 6 | `apps/api/src/modules/provisioning/__tests__/provisioning-finance-scopes.schemas.test.ts` | 24, 54, 97 | Schema test fixture `manifest_version: 1` |
| 7 | `apps/api/src/modules/provisioning/__tests__/provisioning-import-verification.service.test.ts` | 20, 135, 161, 294 | Service test fixture and `toBe(1)` assertion |
| 8 | `apps/api/src/modules/provisioning/__tests__/provisioning-import.idempotency.test.ts` | 22, 120, 125 | Idempotency test fixture `manifest_version: 1` |
| 9 | `apps/api/src/modules/provisioning/__tests__/provisioning-import.service.test.ts` | 25, 141, 178, 304, 484, 524, 549 | Import service test fixture `manifest_version: 1` |
| 10 | `apps/api/src/modules/provisioning/__tests__/provisioning-import.test.ts` | 47, 88, 113, 116 | Import test assertions `toBe(1)` |
| 11 | `apps/api/src/modules/provisioning/__tests__/provisioning-resource.service.test.ts` | 55, 76, 135 | Resource service test fixture `manifest_version: 1` |
| 12 | `apps/api/src/modules/provisioning/__tests__/provisioning-setups.test.ts` | 440 | Setup test fixture `manifest_version: 1` |
| 13 | `apps/api/src/modules/provisioning/application-provisioning-profile.service.ts` | 258 | Writes `manifest_version: 1` |
| 14 | `apps/api/src/modules/provisioning/provisioning-import-verification.service.ts` | 96, 349 | Type/payload literal `manifest_version: 1` |
| 15 | `apps/api/src/modules/provisioning/provisioning-import.builders.ts` | 226, 388, 402 | Builder output `manifest_version: 1` |
| 16 | `apps/api/src/modules/provisioning/provisioning-import.schemas.ts` | 156 | Schema `manifest_version: z.literal(1)` |
| 17 | `apps/api/src/modules/provisioning/provisioning-resource.service.ts` | 47, 87 | Emits `manifest_version: 1` |
| 18 | `apps/api/src/modules/provisioning/provisioning.schemas.ts` | 208, 331, 352, 396, 473 | Schema `manifest_version: z.literal(1).default(1)` |
| 19 | `apps/api/src/modules/provisioning/provisioning.serializers.ts` | 16, 130, 186, 216, 285 | Serializes `manifest_version: 1 as const` |
| 20 | `apps/api/src/modules/provisioning/provisioning.service.ts` | 80, 664 | Writes `manifest_version: 1` |
| 21 | `apps/api/src/services/provisioning-catalog.ts` | 52 | `manifestVersion: draft.manifest_version ?? 1` |
| 22 | `apps/console/src/app/(app)/settings/orgs/provisioning/runs/[runId]/page.tsx` | 129 | Renders `Version ${run.manifest_version}` |
| 23 | `apps/console/src/features/provisioning/components/finance-provisioning-editor.test.tsx` | 36 | UI test fixture `manifest_version: 1` |
| 24 | `apps/console/src/features/provisioning/finance-provisioning-utils.test.ts` | 19 | Utility test fixture `manifest_version: 1` |
| 25 | `apps/console/src/features/provisioning/finance-provisioning-utils.ts` | 347 | Builds payload with `manifest_version: 1` |
| 26 | `docs/architecture/003-provisioning-manifest-v1.md` | 20 | Documents permanent `manifest_version = 1` |
| 27 | `docs/architecture/008-provisioning-console-and-package-boundaries.md` | 78 | Documents `manifest_version: 1` |
| 28 | `docs/handoff/data/2026-08-31-provisioning-defaults.v1.json` | 3 | Handoff data JSON `"manifest_version": 1` |
| 29 | `docs/tenant-provisioning.md` | 17, 27 | Documents permanent `manifest_version: 1` |
| 30 | `packages/core/src/types/provisioning.ts` | 47, 66, 74, 130, 177 | Shared TS types `manifest_version: 1` / `?: 1` |
| 31 | `packages/platform/src/resources/apps.test.ts` | 122 | Test fixture `manifest_version: 1 as const` |
| 32 | `packages/platform/src/resources/provisioning-application-profiles.test.ts` | 129 | Test fixture `manifest_version: 1 as const` |
| 33 | `plans/product-sdks-and-operator-scope/reports/P8-report.md` | 489 | Prior audit note mentioning `manifest_version` |

Untracked local artifacts matching `manifest_version` (11 files): 10 files under `apps/api/dist/` (`chunk-*.js` and `.js.map`) and `apps/api/src/db/generated/prisma/internal/class.ts`.

### B.2 Community named audit targets (`/root/projects/876-projects`)

| Target | Behavior | Proving paths and line numbers |
| --- | --- | --- |
| `policyVersion` | **Branches on value (`1 \| 2`).** Legacy `version === 1` overrides `reconciliationPolicy` (`'recommended'`) and `docsEnforcementPolicy` (`'advisory'`); adoption promotes `1 -> 2`; input schema enforces `z.literal(2)`. | `apps/api/src/modules/delivery/delivery.policy-snapshot.ts:48,58,64,68,112,123`; `delivery.policy-service.ts:52,61,63,66,107,111`; `delivery.schemas.ts:618` (`z.literal(2)`); `delivery.policy-defaults.ts:6`; `sdk/src/types.ts:5359`; `sdk/src/resources/delivery.ts:1660`. |
| `scopeVersion` | **Branches on value (`1 \| 2`).** Worker/MCP authorization checks `(grant.scopeVersion ?? 1) >= 2` / `< 2` / `=== 2`; new grants issue `scopeVersion: 2`. (Distinct `scopeVersion: string \| null` in OTLP records is telemetry instrumentation version.) | `apps/api/src/modules/delivery/delivery.worker-authorization.ts:47,95,112,202,210,254,479,498,505,508,627,642,651,755`; `delivery.delegation-service.ts:116,136,150,164,220,256,335,337`; `mcp/src/principal.ts:59`; `mcp/src/server.ts:110`; `mcp/src/handlers.ts:3787`; `mcp/src/tool-authorization.ts:146`. OTLP: `sdk/src/runtime/otlp-records.ts:51`, `runtime.otlp.protobuf.ts:428,466,513`. |
| Snapshot `version` / `snapshotVersion` | **`TrackingPolicySnapshot.version` branches on value (`1 \| 2`); `RunFinalizationSnapshot.snapshotVersion` is literal `1` (`z.literal(1)`, no branching).** Historical queries branch on `trackingPolicySnapshot?.version === 2`. | Policy snapshot: `sdk/src/types.ts:4220`, `sdk/src/run-finalization-snapshot.ts:37`, `delivery.policy-snapshot.ts:32,45,48,58,64,68`, `delivery.historical.ts:41`, `delivery.historical-repository.ts:23`. Finalization snapshot: `sdk/src/run-finalization-snapshot.ts:123` (`z.literal(1)`), `delivery.finalization-repository.ts:513` (`snapshotVersion: 1`). |
| `contentSchemaVersion` | **Stores / passes through without branching.** Records `doc.version` (`1` for `richdoc`) or `null` (for `markdown`) or carries forward prior revision's value. | `comments.service.ts:179-180,269-270`; `comments.serializers.ts:90`; `discussions.service.ts:558,682,692`; `discussions.serializers.ts:155,173`; `status-updates.service.ts:217,286,527`; `plans.service.ts:394-395,565-569`; `plans.repository.ts:172,178,207,327-329`; `sdk/src/types.ts:1081,3338`; `sdk/src/plans.ts:50,74,90`. |
| `TEMPLATE_SCHEMA_VERSION` | **Checks `z.literal(1)`; does not branch.** | `apps/api/src/modules/templates/templates.schemas.ts:10` (`= 1 as const`), `:41,296` (`z.literal(TEMPLATE_SCHEMA_VERSION)`). |
| `schemaVersion` in `templates.capture.ts` | **Emits literal `1`; does not branch.** | `apps/api/src/modules/templates/templates.capture.ts:344` (`schemaVersion: 1`). |
| `layouts` `version` | **Revision counter.** Set to `1` on create/built-in and `{ increment: 1 }` on update. | `apps/api/src/modules/layouts/layouts.service.ts:234,313,361`; `layouts.serializers.ts:54`; UI create defaults `src/app/(app)/settings/layouts/new/page.tsx:22`, `custom-module-layout-section.tsx:44`, `src/lib/custom-modules/record-form-helpers.ts:91`. |
| `docs` `version` | **Revision / optimistic-concurrency counters; `generatorVersion` uses `===` equality to skip unchanged generated files.** | `docs.apply.ts:141,371,427,452`; `docs.apply.repository.ts:118-119,182,203,215`; `docs.revisions.ts:205`; `docs.revisions.repository.ts:284-342`; `docs.unit-publication.repository.ts:137,154`; `docs.collectors.repository.ts:207,221,228`; `docs.init.repository.ts:206`. Generators (`===` skip): `docs.generators.ts:455`, `sdk/src/doc-generators.ts:47-54`; revision increment: `docs.generators.ts:470`. UI renderer/diagram: `src/features/docs/components/docs-reference.tsx:13` (`'1'`), `src/features/docs/system-map.ts:77` (`version: 1`). |

### B.3 Other `[Vv]ersion\s*[:=]\s*[0-9]` / `_VERSION\s*=` matches (outside tests, migrations, fixtures, `dist`)

#### Monorepo (`/root/projects/876`)

| Constant / Field | Behavior | Proving paths and line numbers |
| --- | --- | --- |
| `FINANCE_EVENT_CONTRACT_VERSION`, `FINANCE_PROVISIONING_CONTRACT_VERSION` | **Literal `1` stored/emitted; no branching.** | `apps/api/src/services/finance-provisioning.ts:6,417,500,598`; `packages/server/src/finance-provisioning/index.ts:5`; `apps/billing-api/src/modules/finance-connections/finance-connections.repository.ts:107`. |
| `FINANCE_PROVISIONING_MANIFEST_VERSION` / `manifestVersion` | **Literal `1` constant/payload; no branching.** | `packages/server/src/finance-provisioning/index.ts:6`; `apps/api/src/services/finance-provisioning.ts:609`; `finance-provisioning.repository.ts:241,306`; `provisioning.repository.ts:103`. |
| `DOCUMENT_TEMPLATE_SCHEMA_VERSION` | **Literal `1` written on create/update/clone; no reader branches.** | `packages/core/src/lib/document-templates/schema.ts:721`; `apps/billing-api/src/modules/document-templates/document-templates.service.ts:2,242,268,302,412`. |
| `PRESENTATION_SCHEMA_VERSION` | **Literal `1` stored on snapshot issue; no branching.** | `apps/billing-api/src/modules/document-rendering/presentation.ts:33`; `document-rendering.service.ts:89`. |
| `BillingJob.payloadVersion` & `payload.version` | **Checks `z.literal(1)` and `job.payloadVersion !== 1`; does not branch.** Unmatched `payloadVersion` parks job as `billing/job-invalid-payload`. | `apps/billing-api/src/modules/billing-jobs/billing-jobs.schemas.ts:52` (`z.literal(1)`), `billing-jobs.service.ts:170-180`, `billing-jobs.repository.ts:11,15,17`, `invoice-send-enqueue.ts:20,24`, `billing-reconciliation.service.ts:68,72`. |
| `billingQueueMessageSchema.version` (`billing-worker`) | **Checks `z.literal(1)` and emits `1 as const`; no multi-version branch.** | `apps/billing-worker/src/messages.ts:8` (`version: z.literal(1)`), `apps/billing-worker/src/scheduler.ts:62`. |
| `OnboardingSession` / `onboarding` `SCHEMA_VERSION` / `schema_version` | **Checks `z.literal(1)` and queries/writes `SCHEMA_VERSION = 1`; no branching.** | `apps/api/src/modules/onboarding/onboarding.repository.ts:20,34,61,93`; `onboarding.schemas.ts:121,163` (`z.literal(1)`); `onboarding.serializers.ts:99`; `onboarding.catalog.ts:531`; `packages/platform/src/resources/onboarding.ts:51,63`; `packages/core/src/platform/types.ts:347,360`; `packages/projects-hosted/src/providers/workspace/lib/platform/resources/onboarding.ts:56,68`. |
| Seed catalog `SCHEMA_VERSION` (`geo`, `financial-directory`) | **Checks strict equality (`=== 1` / `=== 2`), throws on mismatch; no branching.** | `apps/api/src/seeds/geo.ts:11,53` (`1`); `apps/api/src/seeds/financial-directory.ts:18,251` (`2`). |
| `feature-flag-migration.ts` `schema_version` | **Literal `1` in archived flag JSON; no branching.** | `apps/api/src/workers/feature-flag-migration.ts:73`. |
| `sync-credentials.ts` `version` | **Literal `1` inside sealed OAuth secret; `resolve()` does not branch on `version`.** | `apps/work-api/src/modules/sync-connections/sync-credentials.ts:64,72` (read side lines 90–99 does not check `version`). |
| `health.routes.ts` MIME param | **Prometheus text exposition header.** | `apps/billing-api/src/modules/health/health.routes.ts:26` (`version=0.0.4`). |
| `financeLifecycleVersion` / `provisioningVersion` / `lifecycleVersion` | **State/monotonic counters** (compares `!== before`, `>`, `===` for idempotency/conflict ordering). | `apps/api/src/services/finance-provisioning.ts:567,583`, `finance-provisioning.repository.ts:184,203,208`, `provisioning.repository.ts:209`, `seeds/plans.repository.ts:252`, `billing.repository.ts:245`, `organizations.repository.ts:609`; `apps/billing-api/src/modules/finance-connections/finance-connections.repository.ts:71-114`. |
| Entity optimistic-concurrency / revision `version` | **Revision / optimistic-concurrency counters (`version: 1` initial, `existing.version !== body.version`).** | `apps/billing-api/src/modules/accounting/accounts/chart-accounts.service.ts:137,209`; `accounting/provisioning/ensure-foundation.ts:60`; `expenses/expense-categories.service.ts:124,156`; `apps/crm-api/src/modules/request-forms/request-forms.repository.ts:134`; `apps/console/src/app/(app)/apps/[slug]/guidance/_actions.ts:224` (`primaryVersion = 0`). |

#### Community (`/root/projects/876-projects`)

| Constant / Field | Behavior | Proving paths and line numbers |
| --- | --- | --- |
| `CredentialsFile.version` (`cli/src/integration/credentials.ts`) | **Branches on value (`1 \| 2`).** `readCredentialsFile` coerces `raw.version === 2 ? 2 : 1`; upgrade/write checks `existing.version !== 2`. | `cli/src/integration/credentials.ts:62,85,170-171,186,215,218,223`. |
| `RICHDOC_VERSION` / RichDoc `version: 1` | **Branches/loops in `migrateRichDoc` (`version < 1 \|\| version > RICHDOC_VERSION`, `for (from = version; from < RICHDOC_VERSION; ...)`) though `RICHDOC_MIGRATIONS = {}`.** UI/converters emit `version: 1`. | `sdk/src/richdoc/schema.ts:17` (`1 as const`); `sdk/src/richdoc/migrate.ts:15,45,59`; `sdk/src/richdoc/markdown-import.ts:923`; `sdk/src/richdoc/html-document.ts:26`; `src/features/richdoc/nodeviews.tsx:35,679`; `src/features/richdoc/tiptap/convert.ts:931`; `src/features/collaboration/components/{plan-feedback-panel.tsx:26,78,97,242,richdoc-view.tsx:61,use-draft.ts:140,revision-diff.tsx:20}`; `spikes/{harness/longplan.ts:116,editorjs/convert.ts:360,tiptap/convert.ts:669}`. |
| `RICHDOC_MARKDOWN_CONVERTER_VERSION`, `RICHDOC_HTML_CONVERTER_VERSION` | **Literal converter version tags (`2`, `'richdoc-html/1'`); no branching.** | `sdk/src/richdoc/markdown-contracts.ts:17`; `sdk/src/richdoc/html-document.ts:12`; `apps/api/src/modules/plans/plans.content.ts:84,93-94`. |
| `DRAFT_VERSION` | **Checks strict equality (`=== 1`) and namespaces localStorage key; no multi-version branch.** | `src/features/collaboration/drafts.ts:8,25,47,63,100`. |
| `SAVED_VIEW_FILTER_VERSION`, `ISSUE_FILTER_VERSION`, `ISSUE_VIEW_STATE_VERSION` | **Checks `z.literal(1)`; no multi-version branch.** | `sdk/src/coordination.ts:347,352` (`v: z.literal(1)`); `sdk/src/issue-filters.ts:10,689,698` (`v: z.literal(1)`). |
| `CaptureState.version` (`mcp/src/capture/capture-state.ts`) | **Checks `=== 1` / `!== 1` on load/list (returns `null` if `!== 1`), emits `version: 1`; no branching.** | `mcp/src/capture/capture-state.ts:32,112,135,198`. |
| `DeviceSignal.version` (`sdk/src/shared/account/lib/device/index.ts`) | **Checks `=== 1` in `decodeDeviceSignal` (returns `null` if `!== 1`), emits `1`; vendored `@876/account` copy.** | `sdk/src/shared/account/lib/device/index.ts:43,148,281`. |
| Other literal format constants/fields (`PROJECT_PROGRESS_SCHEMA_VERSION`, `INITIATIVE_ROLLUP_SCHEMA_VERSION`, `FORMAL_ISSUE_*`, `FINGERPRINT_VERSION`, `REDACTION_RULES_VERSION`, `TRANSPORT_AUTH_VERSION`, `MCP_CLIENT_VERSION`, `launch-profiles`, `cli/src/plans.ts`, `exhibits`, `team-issue-templates-manager`, `project-overview`, migration reports, `trace-writer`, `sdk/src/shared/*`) | **Literal values written/validated as `1` or `'v1'`; no branching.** | `sdk/src/project-progress.ts:11`; `sdk/src/initiatives.ts:133`; `sdk/src/types/formal-issue.ts:11-12`; `sdk/src/fingerprints.ts:9`; `apps/api/src/modules/agent-capture/agent-capture.service.ts:25`; `mcp/src/capture/transcript-redactor.ts:1`; `apps/api/src/modules/runtime/runtime.ingest.service.ts:27`; `mcp/src/build-info.ts:19`; `mcp/src/capture/types.ts:28`; `mcp/src/capture/trace-writer.ts:49`; `sdk/src/ai-catalog/seed/harnesses/launch-profiles.ts:316,320`; `cli/src/plans.ts:381,700`; `apps/api/src/modules/projects/project-overview.service.ts:29,205`; `src/app/(app)/settings/teams/_components/team-issue-templates-manager.tsx:69`; `sdk/src/exhibits/{catalog.ts:122,definitions/work.ts:12,43,98,120,diagrams.ts:7,explanation.ts:22,charts.ts:24,code.ts:8}`; `apps/api/src/scripts/{plan-team-migration.ts:99,audit-team-identities.ts:166}`; `sdk/src/shared/core/{types/provisioning.ts:47,66,130,177,lib/document-templates/schema.ts:721,platform/types.ts:349,362}`. |
| External harness adapter constants (`CODEX_SUPPORTED_VERSION`, `CLINE_SUPPORTED_STORE_VERSION`, `MUSE_SUPPORTED_RECORD_VERSION`) | **External adapter minimum/supported format constants.** | `sdk/src/runtime/codex-otlp.ts:28` (`'0.162'`); `cline-native.ts:20` (`1`); `muse-native.ts:23` (`1`). |
| Monotonic / revision / state counters | **Revision, catalog, or UI counter; not format version.** (`GUIDANCE_CORE_VERSION` checked via `<` in `resolver.ts:269`.) | `sdk/src/vocabulary.ts:11` (`5`); `mcp/src/guidance-instructions.ts:2` (`6`); `apps/api/src/modules/guidance/guidance.repository.ts:42`; `custom-modules.service.ts:215`; `plan-artifacts.repository.ts:23`; `templates.repository.ts:126,230,242`; `sdk/src/guidance/resolver.ts:169,179` (`coreVersion: 0`, `version: 0`); `apps/api/src/providers/identity/local-directory.ts:57` (`finance_lifecycle_version: 0`); `src/design-system/overlays/projects-command-menu.tsx:44` (`sourcesVersion = 0`). |

*(Note: `sdk/src/richdoc/html.ts:507` matched `version=` in an HTML attribute `data-artifact-version`, which renders an artifact revision number.)*

---

## Section C: Stored data carrying a format version (Prisma schemas)

Inspected `.prisma` files only (no database connection made).

### C.1 Monorepo scalar format-version columns

| Schema file & line | Model | Column (Prisma / DB `@map`) | Type & Default |
| --- | --- | --- | --- |
| `apps/api/prisma/schema/provisioning-manifest.prisma:8` | `ProvisioningManifest` | `manifestVersion` (`manifest_version`) | `Int`, `@default(1)` |
| `apps/api/prisma/schema/provisioning-run.prisma:12` | `ProvisioningRun` | `manifestVersion` (`manifest_version`) | `Int`, `@default(1)` |
| `apps/api/prisma/schema/onboarding-session.prisma:10` | `OnboardingSession` | `schemaVersion` (`schema_version`) | `Int`, `@default(1)` |
| `apps/api/prisma/schema/finance-provisioning-outbox.prisma:9` | `FinanceProvisioningOutbox` | `contractVersion` (`contract_version`) | `Int`, no default |
| `apps/billing-api/prisma/schema/finance-provisioning-inbox.prisma:7` | `FinanceProvisioningInbox` | `contractVersion` (`contract_version`) | `Int`, no default |
| `apps/billing-api/prisma/schema/billing-job.prisma:5` | `BillingJob` | `payloadVersion` (`payload_version`) | `Int`, `@default(1)` |
| `apps/billing-api/prisma/schema/document-template.prisma:12` | `DocumentTemplate` | `schemaVersion` (`schema_version`) | `Int`, no default |
| `apps/billing-api/prisma/schema/document-template.prisma:45` | `DocumentTemplateVersion` | `schemaVersion` (`schema_version`) | `Int`, no default |
| `apps/billing-api/prisma/schema/document-template.prisma:116` | `DocumentSnapshot` | `presentationSchemaVersion` (`presentation_schema_version`) | `Int`, no default |
| `apps/billing-api/prisma/schema/reporting.prisma:35` | `SavedReport` | `baseReportVersion` (`base_report_version`) | `Int`, no default |

Non-format version columns in Monorepo (revision/state/device/ledger counters, not format versions): `Subscription.financeLifecycleVersion` (`subscription.prisma:32`), `FinanceProvisioningOutbox.{provisioningVersion,lifecycleVersion}` (`finance-provisioning-outbox.prisma:18-19`), `FinanceProvisioningInbox.{provisioningVersion,lifecycleVersion}` (`finance-provisioning-inbox.prisma:13-14`), `AppFinanceConnection.{provisioningVersion,lifecycleVersion}` (`app-finance-connection.prisma:11-12`), `ChartAccount.version` (`chart-account.prisma:69`), `StockLevel.version` (`stock-location.prisma:36`), `DocumentTemplateVersion.versionNumber` (`document-template.prisma:42`), `RequestForm.version` & `RequestFormSubmission.formVersion` (`apps/crm-api/prisma/schema/form.prisma:28,61`), `AuthAttempt`/`UserDevice.{osVersion,browserVersion}`, `AlembicVersion`/`BillingAlembicVersion`.

### C.2 Community scalar format-version columns

| Schema file & line | Model | Column (Prisma / DB `@map`) | Type & Default |
| --- | --- | --- | --- |
| `apps/api/prisma/schema/collaboration-portal.prisma:66` | `DiscussionPost` | `contentSchemaVersion` (`content_schema_version`) | `Int?`, no default (nullable) |
| `apps/api/prisma/schema/collaboration-portal.prisma:87` | `DiscussionPostEdit` | `contentSchemaVersion` (`content_schema_version`) | `Int?`, no default (nullable) |
| `apps/api/prisma/schema/coordination.prisma:17` | `StatusUpdate` | `contentSchemaVersion` (`content_schema_version`) | `Int?`, no default (nullable) |
| `apps/api/prisma/schema/coordination.prisma:45` | `StatusUpdateComment` | `contentSchemaVersion` (`content_schema_version`) | `Int?`, no default (nullable) |
| `apps/api/prisma/schema/issue.prisma:115` | `Comment` | `contentSchemaVersion` (`content_schema_version`) | `Int?`, no default (nullable) |
| `apps/api/prisma/schema/plans.prisma:65` | `PlanRevision` | `contentSchemaVersion` (`content_schema_version`) | `Int?`, no default (nullable) |
| `apps/api/prisma/schema/delivery.prisma:654` | `DelegationToken` | `scopeVersion` (`scope_version`) | `Int`, `@default(1)` |
| `apps/api/prisma/schema/delivery.prisma:1190` | `ProjectDevelopmentPolicy` | `policyVersion` (`policy_version`) | `Int`, `@default(2)` |
| `apps/api/prisma/schema/delivery.prisma:1291` | `AgentTranscript` | `sourceFormatVersion` (`source_format_version`) | `String?`, no default (nullable) |
| `apps/api/prisma/schema/delivery.prisma:1299` | `AgentTranscript` | `redactionRulesVersion` (`redaction_rules_version`) | `String?`, no default (nullable) |
| `apps/api/prisma/schema/delivery.prisma:1364` | `AgentTraceArtifact` | `redactionRulesVersion` (`redaction_rules_version`) | `String?`, no default (nullable) |
| `apps/api/prisma/schema/runtime.prisma:168` | `RuntimeEvent` | `transportAuthVersion` (`transport_auth_version`) | `Int`, no default |
| `apps/api/prisma/schema/docs.prisma:74` | `DocsCollectorSnapshot` | `collectorVersion` (`collector_version`) | `String`, no default |
| `apps/api/prisma/schema/docs.prisma:399` | `DocsGeneratedSource` | `generatorVersion` (`generator_version`) | `String`, no default |

### C.3 Community JSON/String columns carrying embedded format versions inside stored payloads

| Schema file & line | Model | Column (Prisma / DB `@map`) | Embedded format field observed in writers |
| --- | --- | --- | --- |
| `apps/api/prisma/schema/delivery.prisma:82` | `Run` | `trackingPolicySnapshot` (`tracking_policy_snapshot`, `String?`) | `TrackingPolicySnapshot.version: 1 \| 2` (`delivery.policy-snapshot.ts:32,123`) |
| `apps/api/prisma/schema/delivery.prisma:1095` | `DeliveryEvent` | `metadata` (`Json?`) | `snapshotVersion: 1` on `delivery.finalized` (`delivery.finalization-repository.ts:513`) |
| `apps/api/prisma/schema/template.prisma:10` | `ProjectTemplate` | `definition` (`Json`) | `schemaVersion: 1` (`templates.schemas.ts:41`, `templates.capture.ts:344`) |
| `apps/api/prisma/schema/template.prisma:34` | `ProjectTemplateVersion` | `definition` (`Json`) | `schemaVersion: 1` (`templates.schemas.ts:296`, `templates.capture.ts:344`) |
| `apps/api/prisma/schema/external-work-item.prisma:19` | `ExternalWorkItemLink` | `metadata` (`Json?`) | `schemaVersion` & `rendererVersion` (`external-work-items.repository.ts:279-280,313-314`) |
| `apps/api/prisma/schema/coordination.prisma:87` | `SavedView` | `filters` (`Json`) | `v: 1` (`SAVED_VIEW_FILTER_VERSION` / `ISSUE_FILTER_VERSION`, `sdk/src/coordination.ts:352`, `issue-filters.ts`) |

Non-format version columns in Community (revision/entity counters and client/harness version strings): `PlanArtifact.currentVersion` & `PlanArtifactVersion.version` (`collaboration-portal.prisma:105,122`), `CustomModule.version` (`custom-modules.prisma:10`), `GuidanceVersion.version` (`guidance.prisma:74`), `Layout.version` (`layout.prisma:55`), `DocsPage.structureVersion` / `DocsRevision.baseStructureVersion` / `DocsSection.version` / `DocsRevisionSection.{version,baseVersion}` / `DocsErrorAnnotation.version` (`docs.prisma:17,92,276,307,343,345`), `ProjectTemplate.currentVersion` / `ProjectTemplateVersion.version` / `ProjectTemplateInstantiation.templateVersion` (`template.prisma:9,33,48`), `Issue.templateVersion` (`issue.prisma:44`), and client/tool runtime version strings (`Execution.harnessVersion`, `HarnessSession.{harnessVersion,clientVersion}`, `Machine.t3Version`, `RuntimeObserverInstance.harnessVersion`, `RuntimeSessionBinding.harnessVersion`). Note also RichDoc JSON bodies stored alongside `contentSchemaVersion` (`DiscussionPost`, `StatusUpdate`, `Comment`, `PlanRevision`) embed `{ schema: '876.richdoc', version: 1 }`.

---

## Section D: Feature status of earlier work (Community)

Do not run the app. All 9 items are **verified in code** (implementation + unit/integration test files present in `/root/projects/876-projects`).

| Feature | Status | Implementation function(s) and line(s) | Test file(s) and line(s) |
| --- | --- | --- | --- |
| Preference resolution with locks | **verified in code** | `resolvePreference` (`sdk/src/preferences/resolver.ts:29`), `resolvePreferences` (`:114`); `list` (`apps/api/src/modules/preferences/preferences.service.ts:81`), `retrieve` (`:107`), `assertNotLocked` (`:128`), `set` (`:167`), `clear` (`:237`) | `sdk/src/preferences/resolver.test.ts`; `apps/api/src/modules/preferences/preferences.service.test.ts:257,266,458,479` (asserting `'projects/preference-locked'`) |
| Preference profiles | **verified in code** | `PREFERENCE_PROFILES` (`sdk/src/preferences/profiles.ts:8`), `findPreferenceProfile` (`:37`); `applyProfile` (`apps/api/src/modules/preferences/preferences.service.ts:362`); `preferencePolicy.profileFor` (`apps/api/src/providers/preference-policy/local.ts:4`, wired in `tenants.service.ts:162`) | `sdk/src/preferences/profiles.test.ts`; `apps/api/src/modules/preferences/preferences.service.test.ts:380+`; `apps/api/src/providers/preference-policy/local.test.ts`; `apps/api/src/modules/tenants/__tests__/tenants.test.ts:329` |
| Guidance scopes and applicability | **verified in code** | `guidanceScopeRank` (`sdk/src/guidance/resolver.ts:24`), `selectGuidanceWinner` (`:47`), `modelGuideMatches` (`:89`), `modelGuideMatch` (`:117`), `resolveGuidance` (`:144`); `resolve` (`apps/api/src/modules/guidance/guidance.service.ts:216`) | `sdk/src/guidance/resolver.test.ts`; `sdk/src/guidance/seed-cards.test.ts`; `apps/api/src/modules/guidance/guidance.service.test.ts`; `apps/api/src/modules/guidance/guidance.model-guidance.test.ts` |
| Guidance canary/stable | **verified in code** | `selectedRevisionId` (`sdk/src/guidance/resolver.ts:65`); `release` (`apps/api/src/modules/guidance/guidance.service.ts:687`, `guidance.repository.ts:331` handling `publish-canary`, `promote-stable`, `rollback`, `retire`) | `sdk/src/guidance/resolver.test.ts:652+`; `apps/api/src/modules/guidance/guidance.service.test.ts`; `guidance.integration.test.ts:102+`; `apps/api/src/modules/delivery/__tests__/delivery.model-guidance.integration.test.ts:207+` |
| `eight76 guidance import-repo` | **verified in code** | `collectInstructions` (`cli/src/guidance-archive.ts:52`), `commandGuidance` (`:110`); `archiveInstructions` (`apps/api/src/modules/guidance/guidance.instruction-archive.ts:96`) | `cli/src/guidance-archive.test.ts:182+`; `apps/api/src/modules/guidance/guidance.instruction-archive.test.ts` |
| Mirrored refusal | **verified in code** | `release` (`apps/api/src/modules/guidance/guidance.service.ts:705-707`, returning `getError('projects/guidance-mirrored-not-publishable')` when `artifact.sourceMode === 'mirrored'`) | `apps/api/src/modules/guidance/guidance.instruction-archive.test.ts:333` (`refuses to release a mirrored artifact with projects/guidance-mirrored-not-publishable`) & `:361` |
| Brief preference snapshots | **verified in code** | `takeBriefSnapshot` (`apps/api/src/modules/delivery/delivery.brief-snapshot.ts:92`), invoked in `delivery.plan-service.ts:596,819` | `apps/api/src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts:346+`; `delivery.brief-context.test.ts` |
| Plan folder import/export | **verified in code** | `importPlanningFolder` (`apps/api/src/modules/delivery/delivery.plan-import.ts:255`); `plansImportCommand` (`cli/src/plans.ts:254`), `plansExportCommand` (`:444`); single-plan renderer `plan-export.render.ts` | `apps/api/src/modules/delivery/delivery.plan-import.test.ts`; `delivery.plan-import-reviews.test.ts`; `cli/src/plans.test.ts:192+,434+,1040+` |
| Decisions with revisions | **verified in code** | `createDecision` & `updateDecision` (`apps/api/src/modules/delivery/delivery.plan-service.ts:1001,1134`, `delivery.repository.ts:1162,1311`), `listDecisionRevisions` (`delivery.repository.ts:1409`), `decisionHistory` (`delivery.decision-insights.ts:115`) | `apps/api/src/modules/delivery/__tests__/delivery.decision-service.test.ts:314`; `delivery.decision-insights.test.ts:192+`; `delivery.decision-migration.integration.test.ts`; `delivery.decision-approval.test.ts` |

---

## Section E: Deploy triggers

### E.1 Community (`/root/projects/876-projects`)

| Target / File | Vercel `ignoreCommand` | Vercel `production` branch (in repo) | Netlify config | `.github/workflows` deploy/publish | Trigger for production deploy |
| --- | --- | --- | --- | --- | --- |
| Root web (`@876/projects-app`) | None (`vercel.json` absent; untracked `.vercel/project.json` points to `876-projects-api`) | Not recorded | `netlify.toml:1-7` (`pnpm build:next`, publish `.next`, `@netlify/plugin-nextjs`) | None (`Actions are disabled in this destination repository`, `docs/history/FREEZE.md:75`) | **Manual CLI only** (`netlify deploy --build --filter @876/projects-app --site <id> --prod`, `docs/deployment/netlify.md:3-12`; no Git repo connected for auto builds) |
| Projects API (`@876/projects-api`) | None (`vercel.json` absent) | Not recorded | `deploy/netlify/api/netlify.toml:1-7` (publish `public`, `functions = "functions"`, `esbuild`), plus `deploy/netlify/{express-function.mjs,cron-function.mjs}` & `deploy/netlify/api/functions/cron-*.mts` | None | **Manual CLI only** (`pnpm build:api`, then `netlify deploy --no-build --dir public --functions functions --site <id> --prod`, `docs/deployment/netlify.md:4,10,12`) |
| `cli` (`@876/agent-runtime`), `mcp` (`@876/projects-mcp`), `sdk` (`@876/projects`) | N/A | Not recorded | N/A (`cli/package.json:4-7`, `mcp/package.json:5-8`, `sdk/package.json:7-10` have `"private": false` and `publishConfig: { "access": "public" }`) | None (`npm`/`pnpm publish` workflow absent) | **No automated publish workflow** |
| `.github/workflows/{commit-rules,progressive-docs,projects-migrations}.yml` | N/A | N/A | N/A | **None** (CI-only: AI attribution on PR/`push` `main`, docs PR tests against PG 18, migration PR checks) | Does not deploy or publish |
| `apps/{projects,projects-api,projects-mcp}` | None | N/A | None | None | Stale directories containing only `node_modules` (no `package.json`) |

### E.2 Monorepo (`/root/projects/876`)

| App / Target | Vercel `ignoreCommand` (`apps/<app>/vercel.json`) | Vercel `production` branch (in repo) | Netlify config (`apps/<app>/netlify.toml`) | Other hosting / CI configs (`render.yaml`, `Dockerfile`, `wrangler`, `.github/workflows`) | Trigger for production deploy |
| --- | --- | --- | --- | --- | --- |
| `apps/876` (`@876/app`) | `node ../../scripts/vercel-ignore-build.mjs @876/app` | Not recorded in repo files | `apps/876/netlify.toml:1-7` (`pnpm --filter @876/app build:next`, `.next`) | None active (`parked/cloudflare/apps/876/wrangler.jsonc` parked) | **Manual CLI only** (Vercel team paused until ~`2026-11-29` per `docs/deployment/netlify.md:3-5`; active procedure uses manual `netlify deploy ... --prod` or manual `vercel deploy --prod --yes` from repo root per `.agents/skills/deployment/references/procedure.md:12,64-67`) |
| `apps/api` (`@876/api`) | `node ../../scripts/vercel-ignore-build.mjs @876/api` (+ 4 daily crons) | Not recorded | `apps/api/netlify.toml:1-7` (`netlify-public`, `netlify/functions`) | `render.yaml:1-37` (`876-api` node web service); `apps/api/Dockerfile:1-107`; CI `.github/workflows/{api-db-baseline.yml,api-image.yml}` (**CI only**, PR/`workflow_dispatch`, does not push/deploy) | **Manual CLI only** (Netlify/Vercel CLI); `render.yaml` & `Dockerfile` do not deploy from GitHub Actions |
| `apps/billing-api` (`@876/billing-api`) | `node ../../scripts/vercel-ignore-build.mjs @876/billing-api` (+ `/internal/billing-sweep/cron`) | Not recorded | `apps/billing-api/netlify.toml:1-7` | `apps/billing-api/Dockerfile:1-55`; `.github/workflows/{billing-api-image.yml,billing-api-quality.yml,billing-integration-quality.yml}` (**CI only**, PR/push `main`/`workflow_dispatch`, does not push/deploy) | **Manual CLI only** (Netlify/Vercel CLI) |
| `apps/console` (`@876/console-app`) | `node ../../scripts/vercel-ignore-build.mjs @876/console-app` (+ weekly cron) | Not recorded (see note below on Cloudflare PR bot) | `apps/console/netlify.toml:1-7` | `docs/migrations/portfolio-split/deployments.md:64` notes legacy Cloudflare Workers Builds Git link still triggered on PR #894 | **Manual CLI only** (Netlify/Vercel CLI); legacy Cloudflare Git integration remains an unretired risk |
| `apps/enterprise` (`@876/enterprise`) | `node ../../scripts/vercel-ignore-build.mjs @876/enterprise` | Not recorded | `apps/enterprise/netlify.toml:1-7` | None active | **Manual CLI only** |
| `apps/invoice` (`@876/invoice-app`) | `node ../../scripts/vercel-ignore-build.mjs @876/invoice-app` | Not recorded | `apps/invoice/netlify.toml:1-7` | None active | **Manual CLI only** |
| `apps/widgets-api` (`@876/widgets-api`) | `node ../../scripts/vercel-ignore-build.mjs @876/widgets-api` | Not recorded | `apps/widgets-api/netlify.toml:1-7` | None active | **Manual CLI only** |
| `apps/communications-api` (`@876/communications-api`) | `node ../../scripts/vercel-ignore-build.mjs @876/communications-api` | Not recorded | `apps/communications-api/netlify.toml:1-7` | None active | **Manual CLI only** |
| `apps/crm-api` (`@876/crm-api`) | `node ../../scripts/vercel-ignore-build.mjs @876/crm-api` | Not recorded | `apps/crm-api/netlify.toml:1-7` | None active | **Manual CLI only** |
| `apps/documents-api` (`@876/documents-api`) | `node ../../scripts/vercel-ignore-build.mjs @876/documents-api` | Not recorded | `apps/documents-api/netlify.toml:1-9` (`external_node_modules` chromium at line 8) | None active | **Manual CLI only** |
| `apps/time-api` (`@876/time-api`) | `node ../../scripts/vercel-ignore-build.mjs @876/time-api` | Not recorded | `apps/time-api/netlify.toml:1-7` | None active | **Manual CLI only** |
| `apps/work-api` (`@876/work-api`) | `node ../../scripts/vercel-ignore-build.mjs @876/work-api` | Not recorded | `apps/work-api/netlify.toml:1-7` | None active | **Manual CLI only** |
| `apps/personalization-api` (`@876/personalization-api`) | `node ../../scripts/vercel-ignore-build.mjs @876/personalization-api` | Not recorded | **None** | None (not in `.agents/skills/deployment/references/procedure.md:77-91`) | **Manual Vercel CLI** (`vercel.json` present; no `netlify.toml`) |
| `apps/storage-api` (`@876/storage-api`) | `node ../../scripts/vercel-ignore-build.mjs @876/storage-api` | Not recorded | **None** (`docs/deployment/netlify.md:15`: FastAPI cannot run on Netlify Functions; needs container host) | `apps/storage-api/Dockerfile:1-26` | **Manual Vercel CLI** or container host (no Netlify target) |
| `apps/billing-worker` (`@876/billing-worker`) | None | N/A | None | `apps/billing-worker/wrangler.jsonc:1-43` (comment lines 2–3: "Dark by default... Nothing in this repository deploys this Worker") | **Not deployed / dark** |
| `apps/projects` (`@876/projects-hosted-app`) | Builds from Community worktree `.projects-source/<sha>` via `apps/projects/scripts/vercel.mjs:31-37` targeting `876-projects` / `876-projects-api` | Not recorded | Uses Community `netlify.toml` via cutover plan (`docs/delivery/projects-cloud/cutover.md:1-52`, status: plan only, not executed) | Composes `projects/pin.json` (`scripts/projects-source.mjs:31-73`, `apps/projects/README.md:34-59`) | **Manual only** (`vercel:projects build` prepares `.vercel/output` for manual `vercel deploy --prebuilt --prod`; never auto-deploys) |
| `apps/docs` (`@876/docs`) | None | N/A | None | None | Local/unconfigured Astro app (no deploy config) |
| `apps/{billing,game,projects-ai-observer}` | None | N/A | None | None | Stale directories without `package.json` |
| Monorepo `.github/workflows/{app-structure,pr-policy,pr335-lockfile-fix,ui-tests}.yml` | N/A | N/A | N/A | **None** deploy or publish (`pr335-lockfile-fix.yml` only commits `pnpm-lock.yaml` to `fix/error-registry-enforcement`; `app-structure.yml` & `ui-tests.yml` run on PR/push `main`/cron/dispatch). `parked/cloudflare/workflows/deploy-cloudflare.yml` (`push: main`) is **outside `.github/workflows/` and inactive** (`parked/cloudflare/README.md:1-13`). | Do not deploy |
| `fly.toml` | N/A | N/A | N/A | **Absent** in both repos (`rg --files -g 'fly.toml'` returned 0 files) | N/A |

### E.3 Answers to Section E summary questions

- **What event triggers a production deploy**: Neither repository has an active CI/CD workflow in `.github/workflows/` that deploys applications or publishes npm packages. Both repos document **manual CLI deploys from a developer machine** (`netlify deploy ... --prod` while the Vercel team is paused until ~`2026-11-29`, per `docs/deployment/netlify.md:3-13` in both repos; and `.agents/skills/deployment/references/procedure.md:12` in monorepo: _"Deploys are manual; production goes stale silently unless someone deploys it."_). If Vercel Git integration is active/resumed on any retained monorepo project, `vercel-ignore-build.mjs` runs as Vercel's `ignoreCommand` (exiting `0` skip / `1` deploy based on Turbo graph diff against `VERCEL_GIT_PREVIOUS_SHA` or `origin/main` / `main` merge base per `scripts/vercel-ignore-build.mjs:89-110`, `docs/vercel-deploy-gating.md:19-25`). Note `docs/migrations/portfolio-split/deployments.md:62-64` records that frozen Vercel projects returned `link: null` and `gitRepository: null`, while an unretired Cloudflare Workers Builds Git integration still built `876-console` on PR #894.
- **Vercel `production` branch**: **Not recorded anywhere inside tracked files of either repository** (provider-side Vercel project metadata). Code/docs refer generically to `origin/main` / `main` as the default branch (`scripts/vercel-ignore-build.mjs:109`, `.agents/skills/deployment/references/procedure.md:123`, `docs/vercel-deploy-gating.md:23`), and `.vercel/` folders are gitignored (untracked local links lack `productionBranch`).
- **How Community is deployed vs Monorepo**:
  - **Community (`/root/projects/876-projects`)**: Deploys 2 Netlify targets directly via Netlify CLI — `@876/projects-app` (Next.js from root via `netlify.toml`) and `@876/projects-api` (Express/cron modern functions from `deploy/netlify/api/netlify.toml`). `cli`/`mcp`/`sdk` are configured for public npm publishing in `package.json`, with no automated publish workflow.
  - **Monorepo (`/root/projects/876`)**: Owns 14 Vercel-configured apps (each with `apps/<app>/vercel.json` + `scripts/vercel-ignore-build.mjs`) and 12 Netlify-configured apps (temporary hosting while Vercel team is paused, excluding `personalization-api` and `storage-api`), plus dark `billing-worker` (`wrangler.jsonc`), fallback `render.yaml` (`876-api`), and `apps/projects` (`@876/projects-hosted-app`), which checks out the pinned Community SHA from `projects/pin.json` into `.projects-source/<sha>` and runs Community's build with `PROJECTS_*_ENTRY` and `PROJECTS_SCHEMA_EXTENSIONS_DIR` pointing into `packages/projects-hosted` / `packages/projects-customers`.

---

## Section F: Package graph facts (`/root/projects/876`)

### F.1 Comparison of `research/evidence.md` (lines 51–81) against actual `package.json` manifests

Every entry already listed in `research/evidence.md:53-80` **matches its `package.json` `dependencies` on `@876/*` verbatim** (21 packages and 13 apps verified exact matches). The differences are **omissions, devDependency vs dependency, and vendoring**:

| Category | Item | Exact manifest path & line(s) | Difference vs `research/evidence.md:51-81` |
| --- | --- | --- | --- |
| Omitted workspace package | `@876/projects-customers` | `packages/projects-customers/package.json:2,23-25` | **Omitted** from `evidence.md`; depends on `@876/billing`, `@876/projects` (tgz), `@876/projects-time`. |
| Omitted workspace package | `@876/projects-delivery-library` | `packages/projects-delivery-library/package.json:2,18-21` | **Omitted** from `evidence.md`; depends on `@876/core`, `@876/projects` (tgz), `@876/projects-customers`, `@876/projects-time`. |
| Omitted workspace package | `@876/projects-finance` | `packages/projects-finance/package.json:2,22-23` | **Omitted** from `evidence.md`; depends on `@876/projects` (tgz), `@876/projects-time`. |
| Omitted workspace package | `@876/projects-portal` | `packages/projects-portal/package.json:2,22-24` | **Omitted** from `evidence.md`; depends on `@876/projects` (tgz), `@876/projects-finance`, `@876/projects-time`. |
| Omitted workspace app | `@876/billing-worker` | `apps/billing-worker/package.json:2` | **Omitted** from `evidence.md` app table (`dependencies` on `@876/*`: none). |
| Omitted workspace app | `@876/docs` | `apps/docs/package.json:2,12-14` | **Omitted** from `evidence.md` app table (`dependencies` on `@876/*`: none). |
| Omitted workspace app | `@876/projects-hosted-app` | `apps/projects/package.json:2` | **Omitted** from `evidence.md` app table (no `dependencies` block; composes Community checkout via `scripts/run.mjs`). |
| Omitted workspace app | `@876/storage-api` | `apps/storage-api/package.json:2,17` | **Omitted** from `evidence.md` app table (`dependencies`: `{}`). |
| Non-workspace `@876/projects` dep | `@876/projects` | `packages/projects-{hosted,customers,delivery-library,finance,portal}/package.json` (lines `34`, `24`, `19`, `22`, `22`) | Resolved via vendored tarball `file:../../vendor/projects-sdk/projects-sdk-82aa709783078b0b.tgz`, not a monorepo `packages/` workspace. |
| `devDependencies` edge | `@876/billing-api` -> `@876/billing` | `apps/billing-api/package.json:36,64` | `@876/billing` is in both `dependencies` and `devDependencies` (`evidence.md` lists it without distinguishing `devDependencies`, line 71). |
| Stale dirs (no `package.json`) | `apps/{billing,game,projects-ai-observer}`, `packages/{projects-ai,projects-ai-contracts}` | Disk directories under `apps/`, `packages/` | Leftover `node_modules`/`dist` folders with no `package.json`. |

### F.2 Imports from `@876/ui` source (`packages/ui/src`) into domain packages

`packages/ui/package.json:436-442` declares dependencies on `@876/account`, `@876/communications`, `@876/core`, `@876/crm`, `@876/telemetry`, `@876/time`, `@876/work`. Every import/re-export inside `packages/ui/src` targeting the 6 named domain packages (`@876/crm`, `@876/time`, `@876/work`, `@876/communications`, `@876/account`, `@876/telemetry`):

| File & line(s) | Domain package target | Kind & imported/exported symbols |
| --- | --- | --- |
| `packages/ui/src/analytics/runtime.tsx:6` | `@876/telemetry` | `import { createRedactionSet, dropRedactedProperties }` |
| `packages/ui/src/auth/resolve-identifier.ts:9` | `@876/account` | `import type { SDK876AuthClient }` |
| `packages/ui/src/auth/types.ts:9` | `@876/account` | `import type { SDK876AuthClient, SocialProvider, User }` |
| `packages/ui/src/auth/use-auth-flow.ts:10` | `@876/account` | `import { createAuthError, type SdkAuthErrorCode }` |
| `packages/ui/src/communications/panels/connection-list-panel.test.tsx:7` | `@876/communications/contracts` | `import type { EmailTransportConnection }` |
| `packages/ui/src/communications/panels/connection-list-panel.tsx:3-7` | `@876/communications/contracts` | `import type { EmailTransportConnection, EmailTransportConnectionStatus, EmailTransportProvider }` |
| `packages/ui/src/communications/panels/connection-row-actions.tsx:5-8` | `@876/communications/contracts` | `import type { EmailTransportConnectionStatus, EmailTransportProvider }` |
| `packages/ui/src/communications/panels/domain-list-panel.test.tsx:12-15` | `@876/communications/contracts` | `import type { EmailDomain, EmailDomainStatus }` |
| `packages/ui/src/communications/panels/domain-list-panel.tsx:1-4` | `@876/communications/contracts` | `import type { EmailDomain, EmailDomainStatus }` |
| `packages/ui/src/communications/panels/domain-records-panel.test.tsx:13` | `@876/communications/contracts` | `import type { EmailDomainRecord }` |
| `packages/ui/src/communications/panels/domain-records-panel.tsx:5` | `@876/communications/contracts` | `import type { EmailDomainRecord }` |
| `packages/ui/src/communications/panels/domain-verify-actions.tsx:5` | `@876/communications/contracts` | `import type { EmailDomainStatus }` |
| `packages/ui/src/communications/panels/sender-list-panel.test.tsx:12` | `@876/communications/contracts` | `import type { EmailSender }` |
| `packages/ui/src/communications/panels/sender-list-panel.tsx:1` | `@876/communications/contracts` | `import type { EmailSender }` |
| `packages/ui/src/communications/panels/smtp-relay-form.tsx:5` | `@876/communications/contracts` | `import { createSmtpRelaySchema }` |
| `packages/ui/src/communications/panels/smtp-relay-form.tsx:6` | `@876/communications/contracts` | `import type { CreateSmtpRelayInput }` |
| `packages/ui/src/communications/panels/template-list-panel.test.tsx:12` | `@876/communications/contracts` | `import type { EmailTemplate }` |
| `packages/ui/src/communications/panels/template-list-panel.tsx:1` | `@876/communications/contracts` | `import type { EmailTemplate }` |
| `packages/ui/src/crm/customer-requests-panel.tsx:5` | `@876/crm` | `import type { CrmRequest }` |
| `packages/ui/src/crm/customer-row.ts:1` | `@876/crm` | `import type { Customer }` |
| `packages/ui/src/crm/related-requests-panel.tsx:5` | `@876/crm` | `import type { CrmRequest }` |
| `packages/ui/src/crm/request-composer.tsx:5` | `@876/crm` | `import type { RelatedResourceSnapshot, RelatedResourceType }` |
| `packages/ui/src/crm/request-detail-card.tsx:1` | `@876/crm` | `import type { CrmRequest }` |
| `packages/ui/src/crm/request-events.tsx:3` | `@876/crm` | `import type { CreateRequestEventInput, RequestEvent }` |
| `packages/ui/src/crm/request-index-surfaces.test.tsx:7` | `@876/crm` | `import type { Customer }` |
| `packages/ui/src/crm/request-list-rows.ts:1` | `@876/crm` | `import type { CrmRequest, Customer }` |
| `packages/ui/src/crm/request-list.tsx:3-10` | `@876/crm` | `import type { RelatedResourceSnapshot, RelatedResourceType, RequestChannel, RequestPriority, RequestStatus, SourceApp }` |
| `packages/ui/src/crm/request-record.tsx:5` | `@876/crm` | `import type { CrmRequest, UpdateRequestInput }` |
| `packages/ui/src/crm/request-status.ts:1` | `@876/crm/contracts` | `import { requestStatusSchema, type RequestStatus }` |
| `packages/ui/src/crm/request-tasks.tsx:5` | `@876/crm` | `import type { CreateRequestTaskInput, RequestTask }` |
| `packages/ui/src/crm/support-widget.tsx:6-12` | `@876/crm` | `import type { CrmRequest, RequestCategoryList, RequestList, Result, SupportRequestDraft }` |
| `packages/ui/src/time/shared.ts:1` | `@876/time` | `import type { TimeEntry }` |
| `packages/ui/src/time/shared.ts:4` | `@876/time` | `export type { ApprovalStatus }` |
| `packages/ui/src/time/time-entry-detail.tsx:1` | `@876/time` | `import type { TimesheetEvent }` |
| `packages/ui/src/time/time-entry-table.test.tsx:6` | `@876/time` | `import type { TimeEntry }` |
| `packages/ui/src/work/agenda.tsx:1` | `@876/work` | `import type { WorkEvent, WorkReminder, WorkTask }` |
| `packages/ui/src/work/alerts.tsx:1` | `@876/work` | `import type { WorkAlert }` |
| `packages/ui/src/work/calendar-list.tsx:1` | `@876/work` | `import type { WorkCalendar }` |
| `packages/ui/src/work/calendar-sync.tsx:1-6` | `@876/work` | `import type { WorkExternalSyncProvider, WorkRemoteCalendar, WorkSyncCalendarLink, WorkSyncConnectionSummary }` |
| `packages/ui/src/work/calendar.tsx:2-8` | `@876/work` | `import type { WorkAgendaData, WorkCalendar, WorkEvent, WorkReminder, WorkTask }` |
| `packages/ui/src/work/collaboration.tsx:1-7` | `@876/work` | `import type { WorkAssignmentRole, WorkAssignmentTargetType, WorkEventParticipant, WorkParticipantRole, WorkTaskAssignment }` |
| `packages/ui/src/work/create.tsx:4-9` | `@876/work` | `import { workTaskImportanceSchema, type WorkCalendar, type WorkTaskImportance, type WorkTaskList }` |
| `packages/ui/src/work/manage.tsx:1-6` | `@876/work` | `import type { WorkCalendar, WorkCalendarSubscription, WorkCalendarVisibility, WorkTaskList }` |
| `packages/ui/src/work/recurrence.tsx:1` | `@876/work` | `import type { WorkRecurrenceDraft, WorkRecurrenceRule }` |
| `packages/ui/src/work/summary.tsx:1` | `@876/work` | `import type { WorkMyWork }` |
| `packages/ui/src/work/task-list.tsx:1` | `@876/work` | `import type { WorkTask }` |
| `packages/ui/src/work/tasks.tsx:1-6` | `@876/work` | `import { workTaskImportanceSchema, type WorkTask, type WorkTaskImportance, type WorkTaskList as WorkTaskListResource }` |
| `packages/ui/src/work/today.tsx:1` | `@876/work` | `import type { WorkAgendaData, WorkTask }` |

*(All other `@876/*` imports inside `packages/ui/src` target `@876/core/*` only.)*

### F.3 `apps/876` and `apps/enterprise`

| App | Product name (from metadata / layout title + lines) | What the app is for (one line) |
| --- | --- | --- |
| `apps/876` (`@876/app`) | **`876`** (`apps/876/src/app/layout.tsx:14-16,39-43`: `APP_NAME = '876'`, `default: '876'`, `template: '%s \| 876'`; `apps/876/src/app/page.tsx:5`; `apps/876/src/app/app/page.tsx:6` `'Home \| 876'`; `apps/876/src/app/manifest.ts:3`) | Consumer account and identity portal (`/app` settings: profile, security, password, family/sharing, wallet subscriptions, developer, linked apps, and login entry for consumer/enterprise, `README.md:17`). |
| `apps/enterprise` (`@876/enterprise`) | **`876`** (`apps/enterprise/src/app/layout.tsx:29-32`: `title: { default: '876', template: '%s \| 876' }`; `apps/enterprise/src/app/page.tsx:12` `'Organizations \| 876'`; `apps/enterprise/src/app/[slug]/page.tsx:7` `'Workspace \| 876'`) | Multi-tenant organization management portal (`/[slug]` directory: members, groups, departments, positions, locations, access policies, apps, billing, and org settings, `README.md:16`). |

---

## Findings

1. **Public npm config without publish workflow**: Community `cli/package.json:5-7`, `mcp/package.json:6-8`, `sdk/package.json:8-10` specify `"private": false` and `publishConfig: { "access": "public" }`, and 7 monorepo packages (`packages/{account,communications,crm,data-protection,telemetry,time,work}/package.json`) also set `"private": false`, while neither repo has a `.github/workflows/` publish workflow.
2. **`research/evidence.md` package graph omissions**: `research/evidence.md:53-80` omits 4 `@876/projects-*` hosted packages, 4 monorepo workspace apps (`billing-worker`, `docs`, `projects`, `storage-api`), the `@876/billing-api` `devDependencies` edge to `@876/billing`, and the vendored `@876/projects` tarball (`file:../../vendor/projects-sdk/projects-sdk-82aa709783078b0b.tgz`).
3. **Retained legacy Cloudflare Git trigger risk**: `docs/migrations/portfolio-split/deployments.md:64` documents that Cloudflare Workers Builds still triggered a `876-console` build on PR #894 despite `docs/cloudflare.md` and `.agents/skills/deployment/references/procedure.md` declaring Cloudflare hosting retired.
4. **Community vendored shared monorepo types (`sdk/src/shared/`)**: `sdk/src/shared/` holds copied monorepo files including `sdk/src/shared/core/types/provisioning.ts:47,66,130,177` (`manifest_version: 1`) and `sdk/src/shared/account/lib/device/index.ts:43,148,281` (`DeviceSignal.version: 1`, rejected if `!== 1`), even though `packages/account/src/` in the monorepo no longer contains `lib/device/`.
5. **Dual metadata titles**: Both `apps/876/src/app/layout.tsx:14-16` and `apps/enterprise/src/app/layout.tsx:29-32` use identical product title `'876'` (`'%s | 876'`), giving no product-name distinction in HTML `<title>` metadata.
6. **Prisma vs code policyVersion default**: `ProjectDevelopmentPolicy.policyVersion` defaults to `2` (`apps/api/prisma/schema/delivery.prisma:1190`) while `DelegationToken.scopeVersion` defaults to `1` in Prisma (`delivery.prisma:654`) even though `delivery.delegation-service.ts:220,256` issues `scopeVersion: 2`.
7. **Stale directories on disk**: Monorepo `apps/{billing,game,projects-ai-observer}` and `packages/{projects-ai,projects-ai-contracts}`, plus Community `apps/{projects,projects-api,projects-mcp}`, exist on disk without `package.json`.

## Open questions

1. **Vercel `production` branch and Git links**: Since `productionBranch` and project Git links live in the Vercel project settings rather than tracked repo files, what are the live Vercel `production` branch and connected Git repository settings on all 13 retained monorepo projects plus `876-projects` / `876-projects-api` before resuming Vercel around `2026-11-29`?
2. **Legacy Cloudflare Workers Builds disconnection**: Was the legacy Cloudflare Workers Builds Git integration noted on `876-console` in `docs/migrations/portfolio-split/deployments.md:64` disconnected in the Cloudflare dashboard alongside parking `parked/cloudflare/`?
3. **v0 scope for Monorepo vs Community internal format versions**: Under D01 ("format versions `0` or absent"), which non-`manifest_version` fields require v0 cleanup or removal vs exemption — specifically `SavedReport.baseReportVersion` + report definition `version`, `DocumentTemplate.schemaVersion`, `DocumentSnapshot.presentationSchemaVersion`, `BillingJob.payloadVersion` + `billingQueueMessageSchema.version`, `OnboardingSession.schemaVersion`, seed `SCHEMA_VERSION` (`1` / `2`), `cli/src/integration/credentials.ts` (`1 | 2`), `SavedView` `v: 1`, `Draft` `DRAFT_VERSION`, `RichDoc` `version: 1` (`RICHDOC_VERSION`), `CaptureState.version`, `cli/src/plans.ts` `manifest.json` `schemaVersion`, and `sdk/src/shared/account/lib/device/index.ts`?
4. **Community `sdk/src/shared/` vs Monorepo vendor tarball sync**: Should `sdk/src/shared/core/types/provisioning.ts` (`manifest_version`) and `sdk/src/shared/core/platform/types.ts` be updated alongside Monorepo `packages/core` and `packages/projects-hosted`'s vendored `projects-sdk-*.tgz` tarball?
5. **`apps/876` and `apps/enterprise` product naming and lifecycle**: `README.md:16-17` marks both as provisionally retained (`apps/876` pending authentication audit); should their `<title>` metadata stay `'876'` or be disambiguated alongside shared UI boundary planning?
6. **`@876/ui` domain dependencies**: Should `@876/ui`'s runtime schema/helper imports (`@876/telemetry`, `@876/account`, `@876/communications/contracts`, `@876/crm/contracts`, `@876/work`) stay coupled inside `@876/ui`, or move/split to keep `@876/ui` domain-free except pure presentation?

## Corrections

- `docs.generators.ts:470` increments the revision; the equality check is at line 455.
- Mirrored guidance release returns `getError`, rather than throwing.
- The cron functions are under `deploy/netlify/api/functions/`.
- The documents API Netlify configuration spans lines 1–9, with `external_node_modules` on line 8.
- The storage API's empty `dependencies` is on line 17.
- Billing API declares `@876/billing` in both `dependencies` and `devDependencies`.
