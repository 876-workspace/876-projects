# Phase 7 Docs Review Report — Group `core` (`CORE`, `CONS`, `ENT`, `PERS`, `UI`)

- **Scope reviewed:** All **41** staged Markdoc pages under `plans/ecosystem-docs-engine/staging/{CORE,CONS,ENT,PERS,UI}/` covering all **30** `rewrite` inventory rows for `CORE` (23), `CONS` (4), `ENT` (1), `PERS` (1), and `UI` (1) in `plans/ecosystem-docs-engine/research/inventory.md` §2.
- **Standards checked:** `plans/ecosystem-docs-engine/briefs/07-docs-migration-writer.md`, `plans/ecosystem-docs-engine/research/docs-engine-spec.md` §1, §3, §4.2, write-time contracts (`apps/api/src/modules/docs/docs.content-contracts.ts`), Phase 5a Markdoc schema validator (`sdk/src/docs-markdoc`), and live source code in `/root/projects/876`.
- **Outcome:** **39** pages edited directly in staging, **2** pages verified clean with no edits needed, **41 / 41 PASS** with **0 errors**, **30 / 30** `rewrite` files covered.

---

## 1. Per-page review ledger (41 pages)

### `CONS` (6 pages)

| Page (`plans/ecosystem-docs-engine/staging/...`) | Status | Changes made and why |
| --- | --- | --- |
| `CONS/guides/console-access-control.md` | Edited | Replaced raw camelCase `expiresAt` in Guide prose with plain words (`expiry timestamp`) and added the live guard invariant (`apps/console/src/lib/auth/guards.ts:139`) that `contractor` and `external` grants without an expiry timestamp also fail closed. |
| `CONS/guides/console-managed-modules-and-addons.md` | Edited | Replaced raw camelCase field names (`enabledByDefault`, etc.) in Guide prose with plain Stripe-style words; verified `INVOICE_MODULES` (`requests`, `invoices`, `quotes`, `general`) and `SHARED_FINANCE_MODULES` against live code. |
| `CONS/guides/console-workspaces.md` | Edited | Replaced raw camelCase `appSlug` in the `When it fails` table with plain words (`application`); verified all 4 `APP_WORKSPACES` entries, 307 redirects, `resolveWorkspaceReturn`, and `CONTRIBUTIONS`. |
| `CONS/internals/commercial-outbox-and-module-decisions.md` | Edited | Shortened title from 68 chars to 61 chars (`Effective module access, outbox sync, and fail-closed proxies`) to satisfy the 65-character title cap (D06 / DW-06); verified `decideModuleAccess`, `apps/api/vercel.json` (`0 4 * * *`), `apps/billing-api/vercel.json` (`0 6 * * *`), and Invoice proxy error codes (`503 invoice/access-unavailable`, `403 invoice/module-disabled`). |
| `CONS/internals/console-rbac-pattern.md` | Edited | Fixed wrong `{% source %}` line reference (`line=82` pointed inside `isExpired`; `verifyStaffEmployment` starts at `line=85` in `apps/console/src/lib/auth/guards.ts`); tightened `cons-subtractive-staff-check` rule from 47 words to <=45 words (§3.3 #12 / §4.2 #13); noted non-staff `expiresAt === null` fail-closed rule (`guards.ts:139`). |
| `CONS/internals/operator-data-pathway-and-workspaces.md` | Edited | Added missing Console domain client modules `account` and `widgets-member` to the `apps/console/src/lib/clients/<domain>/` list (verified against live directory); removed time-relative `"currently"` (DW-05). |

### `CORE` (28 pages)

| Page (`plans/ecosystem-docs-engine/staging/...`) | Status | Changes made and why |
| --- | --- | --- |
| `CORE/guides/account-customer-and-identification-model.md` | Edited | Replaced raw camelCase identifiers (`userId`, `customerType`) in Guide prose with plain words (`user ID`, `customer type`); verified 3-layer separation and reveal/consent boundaries against Core and Billing routes. |
| `CORE/guides/app-access-profiles.md` | Edited | Removed DW-08 raw function call `can(context, permission)` and raw column identifiers (`permission_denies`, `permission_grants`) from Guide reader prose. |
| `CORE/guides/author-a-shared-report.md` | Edited | Fixed multiple DW-08 violations inside reader prose, `{% callout %}`, and `{% steps %}` (`defineReport()`, `createReportRegistry()`, `scopes: ['platform']`, `currencyMode: 'grouped'`, `period.dateField`, `createdAt`, `requires.modules`, `generatedAt`, `ReportResult`, `isReportAvailable`, `@876/ui/reports`), rewriting them in plain Stripe-style words while keeping the verified `salesByCustomerReport` snippet in `{% code %}` (checked verbatim against `packages/billing/src/reports/sales.ts`). |
| `CORE/guides/bounded-service-clients-and-bffs.md` | Edited | Removed DW-08 dotted function calls (`billing.invoices.create(...)`, `crm.requests.list(...)`, `work.tasks.list(...)`, `storage.files.retrieve(...)`, `widgets.notes.list(...)`, `<domain>.<resource>.<verb>()`) from Guide reader prose; changed `"has been deleted"` in `under-the-hood` to durable present tense. |
| `CORE/guides/data-protection-overview.md` | Edited | Replaced raw table names (`user_identifications`, `data_sharing_consents`, `access_requests`, `access_grants`, `access_grant`) in Guide prose with plain words; split a 46-word sentence in `Invariants` into concise sentences (DW-14). |
| `CORE/guides/metrics-and-dashboards.md` | Edited | Removed DW-08 raw function call `defineMetric()` (2 occurrences) and raw camelCase `organizationId` from Guide reader prose; verified rolling windows and comparison keys against `packages/core/src/reports/periods.ts`. |
| `CORE/guides/organization-and-tenant-provisioning.md` | Edited | Fixed factual drift against `apps/api/src/services/provisioning.ts:127-132,203-236`: organizations with a persisted setup receive their setup policy's enabled applications plus the authenticated source app, while only legacy organizations without a persisted setup fall back to `876-enterprise`; removed code option literal `finance: 'defer'` and column name `provisioning_setup_key` from Guide prose. |
| `CORE/guides/product-entitlements-and-service-workspaces.md` | Edited | Removed DW-08 raw function call `ensure(organizationId)` from Guide reader prose; verified `CRM_SERVICE_KEY`, `CRM_PRODUCT_APP_SLUG`, and `createCrmWorkspaceClient` against `packages/crm/src/`. |
| `CORE/guides/standard-saas-onboarding.md` | Edited | Replaced plan-artifact term `"Phase 1"` (DW-01/style) with `"the first step (\"About your business\")"`; removed raw package/method/component names (`@876/platform/operator`, `workspace.onboarding.*`, `OnboardingStepper`, `CatalogSectionForm`, `@876/ui/onboarding`) from Guide prose; removed time-relative `"currently"` (DW-05). |
| `CORE/internals/account-customer-identification-architecture.md` | Edited | Added missing `(tenantId, customerNumber)` uniqueness constraint verified in `apps/billing-api/prisma/schema/customer.prisma:96`; rewrote `core-no-legacy-disclose` rule in durable present tense without inline `ADR-035` prose reference; verified all identification and consent routes and test line `524`. |
| `CORE/internals/active-package-boundaries.md` | Edited | Replaced inline `ADR-035 D18` prose citation with plain wording and a `{% decision id="ADR-035" /%}` chip; tightened present-tense wording for removed `@876/client`; verified all 27 active packages and 8 `@876/platform` exports against `/root/projects/876/packages/`. |
| `CORE/internals/agent-instruction-routing.md` | Edited | Named the exact hook script `scripts/log-instruction-load.mjs` invoked by `.claude/settings.json`; verified all line budgets (`200`, `100`, `100`, `25`, `20`), 7 rule domain indexes, and `package.json` instruction scripts. |
| `CORE/internals/app-access-resolution.md` | Edited | Tightened `core-app-role-invariants` `{% rule %}` block from 57 words to 42 words (<=45-word spec limit) and moved the `template_key` sync detail into a bullet right below; verified `resolveMemberAppPermissions` and `retrieveMyAppRuntimeMembership` runtime fields. |
| `CORE/internals/application-provisioning-profiles.md` | Edited | Tightened `core-app-profile-persist-once` `{% rule %}` block to stay comfortably below the 45-word cap; verified all 11 snake_case routes in `application-provisioning-profile.routes.ts`, `provisioning:verify`, and Console UI routes. |
| `CORE/internals/auth-telemetry-and-risk-scoring.md` | Edited | Fixed factual error against `apps/api/src/services/auth-telemetry.ts:292`: `auth.capture` logs only on `sign-in` and `sign-up` events (not "Each attempt"), while PostHog `auth_attempt` fires on every recorded attempt; rewrote `"has been retired"` in durable present tense; verified all 8 risk constants/thresholds in `risk.ts` and `resolveRequestContext` at line `84`. |
| `CORE/internals/data-protection-reveal-and-access-grants.md` | Edited | Fixed §3.3 #12 (`business-rule`) section order by placing `## Worked example` before `## Cases and outcomes` (matching spec & DW-12); removed time-relative `"currently"` and `"today"` (DW-05); verified all 10 `decideReveal` checks, `REVEAL_LIMITS`, `STEP_UP_WINDOWS`, `ACCESS_REQUEST_LIMITS`, and `taintRevealedValue`. |
| `CORE/internals/metrics-query-and-dashboard-architecture.md` | Edited | Fixed factual contract bug against `packages/core/src/metrics/result.ts:31`: `metricGroupSchema` uses nullable `previous` (NOT `previousValue`), along with nullable `currency`, `series`, and `breakdown`; verified all Core and Billing metrics routes and `layout.ts` grid contracts. |
| `CORE/internals/module-runtime-access.md` | Edited | Added two omitted Projects Cloud modules from `packages/projects-hosted/src/cloud-modules.ts` (`Customers` and `Delivery Library`) alongside `Time Tracking`, `Project Finance`, and `Client Portal`; removed inline `"per ADR-032"` prose citation since the decision chip is attached; verified `AccessContext` verbatim. |
| `CORE/internals/onboarding-engine-and-sealing.md` | Edited | Fixed wrong `{% source %}` line number (`line=29` pointed inside `invalid()`; `sealingContext` starts at `line=34` in `apps/api/src/modules/onboarding/onboarding.sealing.ts`); replaced legacy Python `AdminDep` comment term with live Express config `security: 'admin'`; removed `(ADR-035)` from the H2 heading. |
| `CORE/internals/plan-and-subscription-data-model.md` | Verified clean (no edits) | Verified `Product`, `Price`, `Subscription`, `SubscriptionItem`, `PlanModule`, `PlanAddon`, `uq_products_app_id_default`, `Price.currency = "jmd"`, `financeLifecycleVersion`, `billingStatusObservedAt`, and `app_kind` enum (`internal`, `platform`, `product`, `external`) directly against Core Prisma schemas and `apps.schemas.ts`. |
| `CORE/internals/posthog-experiments-and-flags.md` | Verified clean (no edits) | Verified `FEATURE_FLAG_EVALUATION_TIMEOUT_MS = 3_000`, `FEATURE_FLAGS_POLLING_INTERVAL_MS = 30_000`, `evaluateFlags`, `FeatureFlagEvaluator`, `ExperimentDecision<T>`, `resolveExperimentDecision`, `createAppExperimentResolver`, and `getExperiment` wrappers directly against code. |
| `CORE/internals/sensitive-field-encryption.md` | Edited | Clarified `LocalAesGcmProvider` format (`la1:<base64-12-byte-nonce>.<base64-ciphertext-plus-16-byte-tag>`, matching `packages/core/src/crypto/secure-field.ts:111-114`); replaced change narration (`has been dropped`, `was removed by ADR-035 D12`) with durable present tense; verified `sealIdentificationValue` (line 75), `revealIdentificationValue` (line 117), `maskValue`, and `pin.ts` scrypt/lockout constants. |
| `CORE/internals/shared-reporting-platform.md` | Edited | Replaced inline `ADR-035 D19` / `(ADR-028)` citations and `"current release"` phrasing with present tense and explicit `{% decision id="ADR-028" /%}` and `{% decision id="ADR-035" /%}` chips; verified `packages/core/src/reports/`, `packages/billing/src/reports/`, and `apps/billing-api/src/modules/reporting/`. |
| `CORE/internals/workspace-and-manifest-provisioning.md` | Edited | Fixed factual log-event name error against `apps/api/src/services/provisioning.ts:227` (`provisioning.entitled_app_missing`, NOT stale `provisioning.default_app_missing`); corrected setup-enabled application slugs vs legacy `DEFAULT_ORG_APP_SLUGS` fallback (`provisioning.ts:127-132,203-236`); added `WORK_DEPENDENT_APP_SLUGS = ['876-crm']` and `503 provisioning/work-workspace-unavailable` fail-closed detail for `workspace.work.ensure`; moved `(ADR-020)` prose reference into `{% decision id="ADR-020" /%}`. |
| `CORE/operations/edge-provider-configuration.md` | Edited | Added missing `as-organization` (`cf-as-organization`) header to the Cloudflare adapter description (verified in `packages/core/src/request-context/index.ts:299`); verified all 14 `REQUEST_CONTEXT_HEADERS`, `UNKNOWN_COUNTRIES`, `MAX_NETLIFY_GEO_LENGTH`, and `COORDINATE`. |
| `CORE/operations/twilio-activation-runbook.md` | Edited | Fixed §3.4 #13 (`runbook`) section order by placing `## Roll back & Recovery` before `## Limits & Alerts`; verified all 20 `TWILIO_*` env vars and defaults in `apps/api/src/config/index.ts` and `403 communications/invalid-webhook-signature` in `twilio-webhooks`. |
| `CORE/operations/vercel-deploy-gating.md` | Edited | Removed time-relative `"today"` from intro prose (DW-05); verified all 14 wired `apps/*/vercel.json` projects and all 15 `BUILD_IRRELEVANT` regexes in `scripts/vercel-ignore-build.mjs`. |
| `CORE/operations/workos-identity-sync.md` | Edited | Clarified `ensureProviderMembership` role-mapping behavior (`apps/api/src/services/identity-sync.ts:90-93`: passes `roleSlug: 'admin'` for `super_admin` and `null` for other org roles so WorkOS applies its environment default, distinct from `updateProviderMembershipRole` which passes `'member'`); verified webhook handlers and `WORKOS_*` config keys. |

### `ENT` (2 pages)

| Page (`plans/ecosystem-docs-engine/staging/...`) | Status | Changes made and why |
| --- | --- | --- |
| `ENT/guides/enterprise-directory-ownership.md` | Edited | Replaced raw camelCase `managedBy` identifier in Guide reader prose with plain words (`managed by Enterprise` / `managed by HR`); verified IAM groups, access policies, and work-profile ownership rules against Core schemas. |
| `ENT/internals/work-profile-and-iam-boundaries.md` | Edited | Added `departments/` and `positions/` alongside `members/`, `locations/`, `groups/`, and `access-policies/` in `Used by` (verified against `apps/enterprise/src/app/[slug]/`); verified all `EmployeeProfile`, `OrgGroup`, `OrgAccessPolicy`, and `EmployeeNumberPolicy` (`padding` 0–12) fields. |

### `PERS` (3 pages)

| Page (`plans/ecosystem-docs-engine/staging/...`) | Status | Changes made and why |
| --- | --- | --- |
| `PERS/guides/how-personalization-works.md` | Edited | Removed time-relative `"currently"` (DW-05) and tightened the adoption scope callout; verified Console view-preference usage (`users`, `organizations`) and `BroadcastChannel('876-personalization')`. |
| `PERS/internals/personalization-service.md` | Edited | Fixed Console hook symbol name in `Used by`: `apps/console/src/design-system/data/use-view-preference.ts` exports `useViewPreference` (singular, wrapping `useViewPreferences`); verified Prisma schema, `FOR UPDATE` transaction (line 292), and 5s Core identity checks. |
| `PERS/reference/personalization-api.md` | Edited | Clarified `defaultViewRef` scope-resolution fallback (`apps/personalization-api/src/app.ts:259-261`: picks the first non-null default across organization scope then app scope, distinct from `favoriteViewRefs`); verified all 6 Express routes, status codes, limits (20 KB body, 16 KB value, 100 keys, 100 favorites), and all 6 error codes. |

### `UI` (2 pages)

| Page (`plans/ecosystem-docs-engine/staging/...`) | Status | Changes made and why |
| --- | --- | --- |
| `UI/guides/pwa-and-service-worker-setup.md` | Edited | Removed DW-08 raw function call `disableNavigationPreload()` from `When something goes wrong` reader prose; added `Content-Security-Policy: default-src 'self'; script-src 'self'` header in Step 3 (`apps/console/next.config.ts:85-87`); removed `"Currently, "` (DW-05) and added `apps/876` (`apps/876/scripts/build-sw.mjs`, `apps/876/src/app/sw.ts`) as the third active Serwist consumer in `under-the-hood`. |
| `UI/internals/serwist-worker-architecture.md` | Edited | Added omitted `apps/876` consumer (`apps/876/scripts/build-sw.mjs`, `apps/876/src/app/sw.ts`, `apps/876/package.json`) to `sources`, `Custom worker consumers`, `Used by`, and `Implementation and decisions`; documented `apps/invoice/src/app/sw.ts` `SKIP_WAITING` and Web Push (`push` / `notificationclick`) handlers; added verified `DEFAULTS` for `offline-recovery-runtime.ts`. |

---

## 2. Coverage gaps & code follow-ups

- **Inventory `rewrite` coverage:** **30 / 30** `rewrite` rows in `research/inventory.md` §2 for `CORE` (23), `CONS` (4), `ENT` (1), `PERS` (1), and `UI` (1) are mapped via `replaces:` with **0 missing files** and **0 unexpected paths**.
- **Generated / deferred reference surfaces (expected, not gaps in authored pages):**
  - Legacy `docs/plan-and-subscription-model.md` included HTTP endpoint tables and error codes; the Core Prisma entity model is fully covered in `CORE/internals/plan-and-subscription-data-model.md`, while the HTTP endpoints and error catalog belong to the Phase 6 OpenAPI and error-catalog generators.
  - Legacy `docs/auth-telemetry.md` included session-retention operational notes; `/sessions/retention/cron` (`0 6 * * *`) is live in `apps/api/vercel.json` and can be cross-referenced by the Phase 6 job-registry collector if an Operations runbook for Core crons is generated.
- **Confirmed code defect / human-decision items (verified directly in `/root/projects/876`):**
  1. **`@876/personalization` session client GET path mismatch:** Confirmed in `packages/personalization/src/session.ts:92,125` (`GET /preferences?keys=...` and `GET /view-preferences?resource=...` omit `/v1/`, while `apps/personalization-api/src/app.ts:106,232` mounts all routes under `/v1/`). Staged API reference documents the authoritative Express `/v1/*` routes and avoids broken GET snippets; fix the SDK client in `876`.
  2. **Legacy Python `reconcile_workos.py` absent:** Confirmed no replacement exists under `apps/api/scripts/`; accurately flagged in `CORE/operations/workos-identity-sync.md`.
  3. **Core `commercial-sync` and `core-status` Vercel crons:** Confirmed `apps/api/vercel.json` runs both daily at `0 4 * * *` (not every 15 minutes as ADR-032 originally proposed); accurately documented in `CONS/internals/commercial-outbox-and-module-decisions.md`.
  4. **Stale `876-couriers` in `APPLICATION_CATALOGS`:** Confirmed in `apps/api/src/modules/onboarding/onboarding.catalog.ts`; accurately documented in `CORE/guides/standard-saas-onboarding.md`.

---

## 3. Validation results (41 / 41 PASS)

Executed Phase 5a `validateMarkdoc` + `extractMarkdocLintSignals` from `sdk/src/docs-markdoc` via `pnpm --filter @876/projects exec tsx ../plans/ecosystem-docs-engine/staging/CORE/_validate-core-review.mts` (temporary script deleted immediately after run). Verified on every page:
1. Phase 5a Markdoc schema & allowlist validation (`validateMarkdoc`): **0 errors**.
2. Front matter completeness (`title`, `summary`, `layer`, `kind`, `sources`, `replaces`), valid `DOCS_UNIT_KINDS`, directory-to-layer match, and `title <= 65` chars: **0 errors**.
3. Strict DW-08 check (no raw code paths, file extensions, or function calls in `title`, `summary`, or Guides/Reference reader prose and strict tags): **0 errors**.
4. DW-02 secret pattern scan: **0 errors**.
5. On-disk existence of every front-matter `sources` path and every `{% source path="..." /%}` tag (plus symbol verification across all 226 `{% source %}` tags): **0 errors**.
6. Inventory coverage across all **30 / 30** `rewrite` rows: **0 missing**.

| Page (`plans/ecosystem-docs-engine/staging/...`) | Layer | Kind | `validateMarkdoc` | Other checks | Result |
| --- | --- | --- | --- | --- | --- |
| `CONS/guides/console-access-control.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `CONS/guides/console-managed-modules-and-addons.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `CONS/guides/console-workspaces.md` | `guides` | `feature` | 0 errors | 0 errors | PASS |
| `CONS/internals/commercial-outbox-and-module-decisions.md` | `internals` | `business-rule` | 0 errors | 0 errors | PASS |
| `CONS/internals/console-rbac-pattern.md` | `internals` | `permissions` | 0 errors | 0 errors | PASS |
| `CONS/internals/operator-data-pathway-and-workspaces.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `CORE/guides/account-customer-and-identification-model.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `CORE/guides/app-access-profiles.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `CORE/guides/author-a-shared-report.md` | `guides` | `how-to` | 0 errors | 0 errors | PASS |
| `CORE/guides/bounded-service-clients-and-bffs.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `CORE/guides/data-protection-overview.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `CORE/guides/metrics-and-dashboards.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `CORE/guides/organization-and-tenant-provisioning.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `CORE/guides/product-entitlements-and-service-workspaces.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `CORE/guides/standard-saas-onboarding.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `CORE/internals/account-customer-identification-architecture.md` | `internals` | `data-model` | 0 errors | 0 errors | PASS |
| `CORE/internals/active-package-boundaries.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `CORE/internals/agent-instruction-routing.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `CORE/internals/app-access-resolution.md` | `internals` | `permissions` | 0 errors | 0 errors | PASS |
| `CORE/internals/application-provisioning-profiles.md` | `internals` | `business-rule` | 0 errors | 0 errors | PASS |
| `CORE/internals/auth-telemetry-and-risk-scoring.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `CORE/internals/data-protection-reveal-and-access-grants.md` | `internals` | `business-rule` | 0 errors | 0 errors | PASS |
| `CORE/internals/metrics-query-and-dashboard-architecture.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `CORE/internals/module-runtime-access.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `CORE/internals/onboarding-engine-and-sealing.md` | `internals` | `workflow` | 0 errors | 0 errors | PASS |
| `CORE/internals/plan-and-subscription-data-model.md` | `internals` | `data-model` | 0 errors | 0 errors | PASS |
| `CORE/internals/posthog-experiments-and-flags.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `CORE/internals/sensitive-field-encryption.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `CORE/internals/shared-reporting-platform.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `CORE/internals/workspace-and-manifest-provisioning.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `CORE/operations/edge-provider-configuration.md` | `operations` | `config` | 0 errors | 0 errors | PASS |
| `CORE/operations/twilio-activation-runbook.md` | `operations` | `runbook` | 0 errors | 0 errors | PASS |
| `CORE/operations/vercel-deploy-gating.md` | `operations` | `runbook` | 0 errors | 0 errors | PASS |
| `CORE/operations/workos-identity-sync.md` | `operations` | `runbook` | 0 errors | 0 errors | PASS |
| `ENT/guides/enterprise-directory-ownership.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `ENT/internals/work-profile-and-iam-boundaries.md` | `internals` | `data-model` | 0 errors | 0 errors | PASS |
| `PERS/guides/how-personalization-works.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `PERS/internals/personalization-service.md` | `internals` | `data-model` | 0 errors | 0 errors | PASS |
| `PERS/reference/personalization-api.md` | `reference` | `endpoint` | 0 errors | 0 errors | PASS |
| `UI/guides/pwa-and-service-worker-setup.md` | `guides` | `how-to` | 0 errors | 0 errors | PASS |
| `UI/internals/serwist-worker-architecture.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |

**Totals:** `41` pages validated · `0` Markdoc errors · `0` DW-08/DW-02/source errors · `30 / 30` inventory `rewrite` files covered.
