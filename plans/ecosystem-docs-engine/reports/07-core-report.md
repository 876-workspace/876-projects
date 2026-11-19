# Phase 7 Docs Migration Report — Group `core` (`CORE`, `CONS`, `ENT`, `PERS`, `UI`, and `other`)

- **Scope:** All 145 inventory rows in `research/inventory.md` §2 belonging to `CORE` (81), `CONS` (54), `ENT` (2), `PERS` (1), `UI` (1), and `other` (`—`, 6).
- **Breakdown by inventory class:** `rewrite`: 30 · `generated`: 0 · `history`: 109 · `obsolete`: 6.
- **Output root:** `plans/ecosystem-docs-engine/staging/<KEY>/<layer>/<slug>.md`.
- **Code verification:** Read-only against `/root/projects/876` (current `HEAD`) and `/root/projects/876-projects` (branch `feature/ecosystem-docs-engine`). Code wins on every disagreement with legacy docs.

---

## 1. Migration ledger (`rewrite` files — 30 files)

_(Populated batch by batch as each group of files is verified against code and written to staging.)_

### Batch 1 — `PERS`, `UI`, `ENT` (3 legacy files → 7 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 155 | `/root/projects/876/docs/architecture/033-personalization.md` | `PERS` | `staging/PERS/guides/how-personalization-works.md`, `staging/PERS/reference/personalization-api.md`, `staging/PERS/internals/personalization-service.md` | **Bug / contract drift in SDK client:** `packages/personalization/src/session.ts` sends `GET /preferences?keys=...` and `GET /view-preferences?resource=...` without `/v1/`, whereas `apps/personalization-api/src/app.ts` mounts all routes at `/v1/preferences` and `/v1/view-preferences` (`PUT`/`DELETE`/`POST` in `session.ts` include `/v1/`). Docs follow the real Express routes (`/v1/...`) and flag the SDK path bug for human follow-up. Also documented real limits & behaviors omitted in legacy doc: 20 KB body cap, 16 KB serialized value cap, 100-key batch cap, 100-favorite cap, `SELECT ... FOR UPDATE` row locking, first-write org favorite inheritance from app scope, `BroadcastChannel('876-personalization')` cross-tab sync, and `themePreference` (`appearance.theme`) already defined in `packages/personalization/src/preferences.ts`. |
| 294 | `/root/projects/876/docs/pwa.md` | `UI` | `staging/UI/guides/pwa-and-service-worker-setup.md`, `staging/UI/internals/serwist-worker-architecture.md` | **Removed apps & wrong path:** Legacy doc listed 876 Couriers, 876 Projects, and 876 Shop (`apps/commerce`) as standard consumers and included a "Commerce storefronts" section; Couriers and Shop were removed/frozen and Projects was extracted to `876-projects`. Current monorepo consumers are `apps/console` (shared shell worker) and `apps/invoice` (custom worker with `BackgroundSyncPlugin` for offline drafts). Inventory cited `packages/ui/src/service-worker-registration.tsx`, whereas the real file is `packages/ui/src/components/service-worker-registration.tsx` (with recovery runtime in `packages/ui/src/lib/offline-recovery-runtime.ts`). Added real code behavior omitted in old doc: `navigationRequestPlugin` (`redirect: "manual"`) + `disableNavigationPreload()` so signed-out redirects survive the worker, unmatched cross-origin fetches, and `HEAD`-probe backoff recovery. |
| 152 | `/root/projects/876/docs/architecture/030-account-enterprise-hr-ownership.md` | `ENT` | `staging/ENT/guides/enterprise-directory-ownership.md`, `staging/ENT/internals/work-profile-and-iam-boundaries.md` | **IAM Groups & Access Policies now built:** Legacy doc listed IAM `groups` as "(future, not built)". Current code implements `org_groups`, `org_group_members`, `org_group_app_assignments` (`apps/api/src/modules/groups`) and policy-driven membership automation `org_access_policies` (`apps/api/src/modules/access-policies`) plus Enterprise UI (`apps/enterprise/src/app/[slug]/groups`, `access-policies`). **Frozen siblings:** HR (`apps/hr-api`) and Books (`apps/books`) were removed/frozen; `managed_by` (`enterprise|hr`) and provenance columns remain active on `employee_profiles`. **Schema superset:** `employee_profiles` also includes `location_id`, `employment_status`, `work_location_text`, `division`, `cost_center`, `work_email`, `work_phone`, `start_date`, `end_date`, `source_system`, `source_revision`, `source_updated_at`, `managed_by_changed_at`. **Inventory path note:** `apps/api/src/modules/directory` is the public Jamaica directory; Enterprise org structure lives in `apps/api/src/modules/organizations`, `memberships`, `groups`, and `access-policies`. |

### Batch 2 — `CONS` (4 legacy files → 6 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 134 | `/root/projects/876/docs/architecture/013-console-access-control.md` | `CONS` | `staging/CONS/guides/console-access-control.md`, `staging/CONS/internals/console-rbac-pattern.md` | **Minor context drift:** Legacy doc cited Couriers among target product apps (Couriers is removed/frozen). Verified `console_members` (`apps/console/prisma/schema/user.prisma`), `OPERATOR_PERMISSIONS = operatorPermissions(consolePermissionCatalog)` (`apps/console/src/lib/auth/access-context.ts`), and `verifyStaffEmployment` (`apps/console/src/lib/auth/guards.ts`, checking `CONSOLE_STAFF_ORGANIZATION_ID` and logging Sentry warnings on outage). Also noted `experiments: {}` in `AccessContext` is still a `TODO(posthog-experiments)` placeholder in code. |
| 140 | `/root/projects/876/docs/architecture/017-console-app-data-management.md` | `CONS` | `staging/CONS/guides/console-workspaces.md`, `staging/CONS/internals/operator-data-pathway-and-workspaces.md` | **Projects navigation extracted & Couriers removed:** Legacy doc claimed Projects and Couriers lacked shared `navigationGroups` and cited `couriers-workspace-pages.tsx`. In current `apps/console/src/features/orgs/app-workspaces.ts`, Couriers is gone, and `876-projects` imports `projectsWorkspaceSections` + `projectsNavigation` from `@876/projects-hosted/navigation` (only `876-crm` still falls back to unfiltered `sections`). Also `apps/console/src/lib/clients/crm.ts` is now directory-structured (`apps/console/src/lib/clients/crm/`). Consolidated with `console-workspaces.md` into one clean Guide + Internals pair. |
| 173 | `/root/projects/876/docs/console-workspaces.md` | `CONS` | `staging/CONS/guides/console-workspaces.md`, `staging/CONS/internals/operator-data-pathway-and-workspaces.md` | **Matched code closely; minor additions:** Verified all 4 `APP_WORKSPACES` entries (`projects`, `crm`, `billing`, `invoice`), 307 redirects in `apps/console/next.config.ts`, `resolveWorkspaceReturn`, and `CONTRIBUTIONS` in `apps/console/src/lib/console/app-sections.ts` (currently contributing sections for both `876-invoice` via `BILLING_API_URL` and `876-projects` via `PROJECTS_API_URL`). |
| 154 | `/root/projects/876/docs/architecture/032-console-managed-modules-and-add-ons.md` | `CONS` | `staging/CONS/guides/console-managed-modules-and-addons.md`, `staging/CONS/internals/commercial-outbox-and-module-decisions.md` | **Cron schedule disagreement:** Legacy doc stated Core schedules `/billing/commercial-sync/cron` and `/billing/core-status/cron` every 15 minutes; actual `apps/api/vercel.json` schedules both **daily at `0 4 * * *` (04:00 UTC)** (while `apps/billing-api/vercel.json` keeps `/internal/billing-sweep/cron` at `0 6 * * *`). **Exact function signature:** `decideModuleAccess` in `packages/core/src/access/module-decision.ts` takes `sold: readonly string[] | null` and `entitled: readonly string[] | null` (lists of module keys, not booleans) and returns `{ enabled, reason }` with exact reasons `available | toggle-disabled | not-on-plan | flag-disabled | unavailable`. **Post-deploy migration:** `20261101090000_drop_legacy_columns_after_deploy` is still sitting in `apps/api/prisma/post-deploy-migrations/`. |

### Batch 3 — `CORE` Identity, Auth Telemetry, WorkOS Sync & Onboarding (4 legacy files → 6 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 127 | `/root/projects/876/docs/architecture/009-customer-account-architecture.md` | `CORE` | `staging/CORE/guides/account-customer-and-identification-model.md`, `staging/CORE/internals/account-customer-identification-architecture.md` | **Major architecture evolution (FastAPI → Express/TS + ADR-035):** Legacy doc described Python `apps/api/core/identifications.py`, `POST .../disclose`, hardcoded types (`trn`/`passport`/`drivers_license`), plaintext `value`, `apps/books/prisma/schema/customer.prisma`, `apps/couriers`, and `packages/admin`. Current code runs Express/TS (`apps/api/src/modules/users/identifications.{routes,service}.ts`), has **deleted `/disclose`** (`identifications-reveal.test.ts` `describe('disclose is gone')`) in favor of ADR-035 `POST /organizations/:organization_id/customers/:user_id/identifications/:type/reveal`, `POST /operator/users/:user_id/identifications/:type/reveal`, and subject-only `/users/me/data-sharing-consents`, seals identification values via `sealIdentificationValue` (`apps/api/src/services/identification-secrets.ts`), uses `@876/data-protection` jurisdiction-prefixed types (`jm.trn`, per-country `INTL` passports), and hosts `billing_customers` + import/link/unlink in `apps/billing-api/src/modules/customers/`. |
| 160 | `/root/projects/876/docs/auth-telemetry.md` | `CORE` | `staging/CORE/internals/auth-telemetry-and-risk-scoring.md` | **Browser fingerprinting retired + FastAPI → Express/TS:** Legacy doc described `packages/account/src/device/index.ts` (`collectDeviceSignal`, `x-876-device`, `visitorId`, `collectDeviceSignal: false`) and Python `apps/api/services/auth_telemetry.py` / `apps/api/db/migrate.py`. In current code, `packages/account/src/device` does not exist; devices are keyed by a server-minted HttpOnly cookie (`DEVICE_COOKIE_NAME`, hashed via `hashDeviceKey`), `user_devices` and `auth_attempts` use `device_key_hash` + `edge_provider` + `auth_method`, `sessions` adds `kind`, `realm`, `auth_method`, `ip_region_code`, `ip_timezone`, `idle_timeout_seconds`, `revoked_reason`, `authenticated_at`, `stepped_up_at`. Untrusted requests read Core's own `resolveEdgeProvider()` headers and never fall back to socket/`x-forwarded-for`. Device sign-in counting checks `event === 'sign-in' || event === 'sign-up'`, and `AuthTelemetryService.findDevice` is intentionally NOT failure-isolated so blocked devices fail closed. |
| 307 | `/root/projects/876/docs/workos-sync.md` | `CORE` | `staging/CORE/operations/workos-identity-sync.md` | **Python reconciliation script absent + new TS sync & webhooks:** Legacy doc cited Python `apps/api/services/identity_sync.py` and `apps/api/scripts/reconcile_workos.py`. Current sync runs in `apps/api/src/services/identity-sync.ts` (adding `updateProviderMembershipRole` mapping `super_admin -> admin` and all other org roles -> `member`, updating WorkOS before local commit) plus inbound webhooks in `apps/api/src/modules/workos-webhooks/workos-webhooks.service.ts` (`user.updated`, `organization.updated`, `organization_membership.{created,updated,deleted}`). **`reconcile_workos.py` no longer exists** and no TypeScript replacement exists under `apps/api/scripts/` (flagged for human decision). |
| 287 | `/root/projects/876/docs/onboarding.md` | `CORE` | `staging/CORE/guides/standard-saas-onboarding.md`, `staging/CORE/internals/onboarding-engine-and-sealing.md` | **FastAPI → Express/TS + ADR-035 sealing + frozen Couriers:** Legacy doc cited Python `apps/api/domains/onboarding/router.py`, `services/onboarding_catalog.py`, and `apps/couriers` (removed/frozen). Inventory also cited `packages/core/src/onboarding` which does not exist. Current code lives in `apps/api/src/modules/onboarding/` and now tags every catalog field with a Data Protection `category` and seals `restricted` answers (`onboarding.sealing.ts` as `{ ciphertext, last4 }` with AAD `{ session_id, field_key, item_index }`). `APPLICATION_CATALOGS` in `onboarding.catalog.ts` still registers only `'876-couriers'` despite Couriers being frozen (flagged for human decision). |

### Batch 4 — `CORE` Access Profiles, Module Runtime Access, Entitlements & Plans (4 legacy files → 5 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 130 | `/root/projects/876/docs/architecture/012-app-access-profiles.md` | `CORE` | `staging/CORE/guides/app-access-profiles.md`, `staging/CORE/internals/app-access-resolution.md` | **IAM group roles now included in effective-permission resolution:** Legacy doc described only direct `app_role` + `permission_grants` - `permission_denies`. Current `apps/api/src/modules/app-access/app-access.service.ts` (`resolveMemberAppPermissions`, `resolveGroupRolesForProfile`) unions IAM group roles (`org_group_app_assignments`) alongside the direct role before applying grants, denies (denies still win), and catalog intersection. Also `retrieveMyAppRuntimeMembership` now returns `sold_modules`, `entitled_modules`, `module_flags`, and `active_addons`. |
| 148 | `/root/projects/876/docs/architecture/026-module-runtime-access.md` | `CORE` | `staging/CORE/internals/module-runtime-access.md` | **Function name & AccessContext drift:** The ADR-032 note in legacy `026` named `evaluateModuleDecision`, whereas the exported function in `packages/core/src/access/module-decision.ts` is `decideModuleAccess`. `AccessContext` (`packages/core/src/access/context.ts`) now also includes `addons: readonly string[]` with `hasAddon(context, addon)`. Also Commerce (`apps/commerce`) is frozen while Projects Cloud module reconciliation lives in `packages/projects-hosted/src/{modules,cloud-modules}.ts` and `apps/api/scripts/reconcile-projects-modules.ts`. |
| 141 | `/root/projects/876/docs/architecture/018-product-entitlements-and-service-workspaces.md` | `CORE` | `staging/CORE/guides/product-entitlements-and-service-workspaces.md` | **Removed `$876` facade & frozen apps:** Legacy doc included `$876.requests.create(...)` / `$876.customers.list(...)` examples (universal facade removed per ADR-020) and referenced Couriers/Careers/Books. Verified `CRM_SERVICE_KEY = 'crm'`, `CRM_PRODUCT_APP_SLUG = '876-crm'`, and `createCrmWorkspaceClient` in `packages/crm/src/{service,workspace}.ts`. |
| 290 | `/root/projects/876/docs/plan-and-subscription-model.md` | `CORE` | `staging/CORE/internals/plan-and-subscription-data-model.md` | **Major schema evolution (ADR-032):** Legacy doc described `stripe_product_id`, `stripe_price_id`, `stripe_customer_id`, `Price.currency` default `'usd'`, separate `billing_interval`/`interval_count` columns, single-item subscriptions (`set_price()`), and "plans don't define features directly". Current Prisma schemas (`product.prisma`, `price.prisma`, `subscription.prisma`, `plan-module.prisma`, `plan-addon.prisma`) have **removed all `stripe_*` columns**, added `Product.kind` (`plan | addon`), `Product.isDefault` (unique default per `appId`), `Price.currency` default `'jmd'`, `Price.recurring` JSON, `PlanModule` + `PlanAddon`, and multi-item `SubscriptionItem` rows (base plan + add-ons), plus `Subscription.billingStatusObservedAt` and `financeLifecycleVersion`. |

### Batch 5 — `CORE` Provisioning (3 legacy files → 3 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 144 | `/root/projects/876/docs/architecture/021-application-provisioning-profiles.md` | `CORE` | `staging/CORE/internals/application-provisioning-profiles.md` | **Route parameter naming:** Legacy doc wrote camelCase `:appKey`/`:profileKey`, whereas `apps/api/src/modules/provisioning/application-provisioning-profile.routes.ts` mounts snake_case `/provisioning/apps/:app_key/profiles/:profile_key/...`. All core invariants (OR-of-AND ranking, persist-once, atomic default swap, `provisioning:verify`) verified against live TS code. |
| 288 | `/root/projects/876/docs/org-provisioning.md` | `CORE` | `staging/CORE/guides/organization-and-tenant-provisioning.md`, `staging/CORE/internals/workspace-and-manifest-provisioning.md` | **Actual `workspace` facade shape differs + Work provisioning added:** Legacy doc showed `workspace.apps.ensure`, `workspace.roles.ensure`, `workspace.customers.ensure`, `workspace.provisioning.setups.*`, and removed `$876.*` CRUD examples + Couriers. Actual `apps/api/src/services/workspace.ts` exports `workspace.setup`, `workspace.apps.assign`, `workspace.roles.link`, `workspace.finance.ensure`, and `workspace.work.ensure` (setup-policy-gated Work workspace provisioning omitted in old doc). Confirmed `DEFAULT_ORG_APP_SLUGS = ['876-enterprise']`. |
| 300 | `/root/projects/876/docs/tenant-provisioning.md` | `CORE` | `staging/CORE/guides/organization-and-tenant-provisioning.md`, `staging/CORE/internals/workspace-and-manifest-provisioning.md` | **Python → TS catalog & frozen Couriers:** Legacy doc cited Python `apps/api/services/provisioning_catalog.py` (now TS under `apps/api/src/modules/provisioning/`; note `packages/core/src/provisioning` does not exist) and Couriers as embedded finance consumer. Consolidated cleanly with `org-provisioning.md` into one Guide + one Internals page, confirming `FINANCE_EVENT_TYPE = 'finance_connection.ensure'` and `/provisioning/{setups,catalog,manifests,runs}` routes. |

### Batch 6 — `CORE` Data Protection & Sensitive Field Encryption (2 legacy files → 3 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 157 | `/root/projects/876/docs/architecture/035-data-protection.md` | `CORE` | `staging/CORE/guides/data-protection-overview.md`, `staging/CORE/internals/data-protection-reveal-and-access-grants.md` | **Matches live code closely (authored 2026-11-14):** Verified `packages/data-protection/src/{levels,categories,identifiers,entitlements,purposes,decide,permissions,drift,mask}.ts` (`REVEAL_LIMITS`: 50 org / 20 operator; `STEP_UP_WINDOWS`: 600s reveal/approve, 900s legalProfile/bankAccount; `ACCESS_REQUEST_LIMITS`: 15–480 min, 60 min break-glass, 20/40 char justification, 24h pending expiry) and `apps/api/src/modules/access-requests/`. One wording cleanup: legacy doc wrote `$876.identifications.reveal`, which refers to the bounded `@876/platform/operator` client rather than a universal `$876` facade. Noted D23 deferrals and D24 launch gates (including unimplemented production Vault-disabled startup guard). |
| 296 | `/root/projects/876/docs/sensitive-field-encryption.md` | `CORE` | `staging/CORE/internals/sensitive-field-encryption.md` | **Matches live code:** Verified `WORKOS_VAULT_PREFIX = 'wv1:'`, `LOCAL_AESGCM_PREFIX = 'la1:'`, `WorkOSVaultProvider`, `LocalAesGcmProvider`, `UnconfiguredProvider`, `resolveSecureFieldProvider` (`packages/core/src/crypto/secure-field.ts`), `sealIdentificationValue` / `revealIdentificationValue` / `computeIdentificationHash` (`apps/api/src/services/identification-secrets.ts`), `maskValue` (`••••` + last 3 chars), and scrypt PIN parameters (`SCRYPT_N = 32768`, `SCRYPT_R = 8`, `SCRYPT_P = 1`, `MIN_LENGTH = 4`, `MAX_LENGTH = 8`, `MAX_FAILED_ATTEMPTS = 5`, `LOCKOUT_SECONDS = 900`) in `apps/api/src/platform/pin.ts`. |

### Batch 7 — `CORE` Bounded Clients, Packages & Agent Instruction Routing (3 legacy files → 3 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 143 | `/root/projects/876/docs/architecture/020-bounded-service-clients-and-application-bffs.md` | `CORE` | `staging/CORE/guides/bounded-service-clients-and-bffs.md` | **Frozen example apps:** Legacy doc used `@876/couriers` (`couriers.packages.list`) and `@876/careers` as examples; Couriers is frozen and Careers does not exist. All bounded-client, four-principal, BFF, and shared-UI rules verified against `packages/core/src/client/request.ts`, `packages/account`, `packages/platform`, `apps/console/src/lib/clients/`, and `apps/invoice/src/lib/clients/`. |
| 289 | `/root/projects/876/docs/packages.md` | `CORE` | `staging/CORE/internals/active-package-boundaries.md` | **Major package-list drift:** Legacy `packages.md` claimed "Projects/runtime/AI branding ... packages are frozen outside the workspace" and listed `@876/platform/operator` compatibility shims. Current `/root/projects/876/packages/` contains **27 active packages**, including 8 active Projects Cloud packages (`projects-hosted`, `projects-ai`, `projects-ai-contracts`, `projects-customers`, `projects-delivery-library`, `projects-finance`, `projects-portal`, `projects-time`) as well as `@876/console`, `@876/data-protection`, `@876/personalization`, `@876/server`, and `@876/telemetry`. Verified `@876/platform` exports have no `./compat` shim. |
| 117 | `/root/projects/876/docs/agent-instructions/README.md` | `CORE` | `staging/CORE/internals/agent-instruction-routing.md` | **Matched live code:** Verified 7 `.agents/rules/` domain indexes (`api`, `code`, `finance`, `frontend`, `identity`, `performance`, `storage`), `scripts/check-instructions.mjs`, `pnpm check:instructions` / `inspect:instructions` / `test:instructions`, and `.claude/settings.json`. Dropped one-time 2026-10-22 migration measurement snapshot and Claude Code 2.1.303 version telemetry prose in favor of durable architecture documentation. Note: `876/AGENTS.md` still lacks the `<!-- BEGIN:876-ecosystem -->` block on the read-only checkout until Phase 1 sync lands there. |

### Batch 8 — `CORE` Reporting, Metrics/Dashboards & PostHog Experiments (4 legacy files → 5 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 151 | `/root/projects/876/docs/architecture/029-shared-reporting-platform.md` | `CORE` | `staging/CORE/internals/shared-reporting-platform.md` | **Capability rename (`favorite` → `pin`), directory name, & frozen Books/Couriers:** Legacy doc referenced `favorite` (current code uses `pin: true`, `report-pins.service.ts`, `packages/core/src/reports/pins.ts`) and Books/Couriers (both removed/frozen). Inventory cited `apps/billing-api/src/modules/reports`, whereas the real directory is `apps/billing-api/src/modules/reporting/`. Added ADR-035 `reports:export` permission alignment and `organizations.ts` platform report module. |
| 295 | `/root/projects/876/docs/reporting/authoring-guide.md` | `CORE` | `staging/CORE/guides/author-a-shared-report.md`, `staging/CORE/internals/shared-reporting-platform.md` | **Capability key bug in example (`favorite` → `pin`) & frozen Couriers worked example:** Legacy `salesByCustomerReport` snippet used `favorite: true`, whereas actual `packages/billing/src/reports/sales.ts` uses `pin: true`. Dropped the hypothetical frozen Couriers worked example (`packages/couriers`) in favor of the live `sales-by-customer` definition and real Billing executor pattern. |
| 156 | `/root/projects/876/docs/architecture/034-metrics-and-dashboards.md` | `CORE` | `staging/CORE/guides/metrics-and-dashboards.md`, `staging/CORE/internals/metrics-query-and-dashboard-architecture.md` | **Core route path & shipped tiles:** Legacy doc implied every owning service mounts `POST /api/v1/metrics/query`; actual Core (`apps/api/src/modules/metrics/metrics.routes.ts`) mounts `POST /metrics/query` (`admin` + `core.metrics.read`), while Billing mounts `POST /api/v1/metrics/query`, `POST /api/v1/admin/metrics/query`, and `GET /api/v1/admin/billing/dispatcher-health`. Also dropped stale "home pages stay empty until tile designs are approved" note since layouts/tiles are implemented. |
| 146 | `/root/projects/876/docs/architecture/024-posthog-experiments.md` | `CORE` | `staging/CORE/internals/posthog-experiments-and-flags.md` | **Frozen app helpers & verified timeouts:** Legacy doc listed `getCouriersExperiment` and `getCrmExperiment` (frozen standalone apps). Verified `FEATURE_FLAG_EVALUATION_TIMEOUT_MS = 3_000` and `FEATURE_FLAGS_POLLING_INTERVAL_MS = 30_000` in `apps/api/src/providers/posthog/flags.ts`, `resolveExperimentDecision` in `packages/core/src/platform/experiments.ts`, and `createAppExperimentResolver` in `apps/console` and `apps/876`. |

### Batch 9 — `CORE` Operations: Edge Provider, Vercel Deploy Gating & Twilio Activation (3 legacy files → 3 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 257 | `/root/projects/876/docs/deployment/edge-provider.md` | `CORE` | `staging/CORE/operations/edge-provider-configuration.md` | **Inventory path note & verified constants:** Inventory cited `packages/core/src/http` and `apps/api/src/http`; the actual edge-provider adapter lives in `packages/core/src/request-context/index.ts` (consumed by `apps/api/src/services/auth-telemetry.ts`). Verified all 4 `EdgeProvider` values (`vercel`, `netlify`, `cloudflare`, `none`), unknown country stripping (`XX`, `T1`), and the 14 forwarded `REQUEST_CONTEXT_HEADERS`. |
| 304 | `/root/projects/876/docs/vercel-deploy-gating.md` | `CORE` | `staging/CORE/operations/vercel-deploy-gating.md` | **Project count & removed app/doc references:** Legacy doc stated "thirteen production builds", cited `apps/crm/**` (`@876/crm-app` — removed/frozen), and linked obsolete `docs/cloudflare.md`. Live `apps/*/vercel.json` has **14** active projects wired with `scripts/vercel-ignore-build.mjs`. Documented exact `BUILD_IRRELEVANT` exclusion patterns directly from `scripts/vercel-ignore-build.mjs`. |
| 303 | `/root/projects/876/docs/twilio-activation.md` | `CORE` | `staging/CORE/operations/twilio-activation-runbook.md` | **Hosting platform drift (Cloudflare Wrangler → Vercel) + 2 missing env vars:** Legacy runbook instructed editing `apps/api/wrangler.jsonc` and running `npx wrangler secret put ... --name 876-api`. Production `apps/api` now deploys on Vercel (`apps/api/vercel.json`), so secrets and env vars are managed via Vercel Project Environment Variables. Also added two env vars present in `apps/api/src/config/index.ts` that were absent from the legacy table: `TWILIO_WHATSAPP_CONTENT_SID` and `TWILIO_LOOKUP_CACHE_TTL_SECONDS` (default `2592000`, 30 days). |

---

## 2. `generated` files (0 files)

Group `core` (`CORE`, `CONS`, `ENT`, `PERS`, `UI`, and `other`) contains **0** `generated` rows in `research/inventory.md` §2.

---

## 3. Non-migrated files (`obsolete` — 6 files; `history` — 109 files)

Per the Phase 7 brief and D06, `obsolete` and `history` files are **not** rewritten into Markdoc pages. They remain untouched by this worker and will be removed by the orchestrator during repo cleanup with full git history preserved (and `history` decisions/plans recorded as Decision/Plan records).

### 3.1 `obsolete` files (6 files — do not migrate; delete)

| # | Legacy file | Project | Title / reason not migrated |
| --: | --- | --- | --- |
| 53 | `/root/projects/876-projects/docs/projects/events-foundation-issues.md` | `—` | GitHub and 876 Projects issue preparation (`apps/events` removed and frozen in `876-events`) |
| 119 | `/root/projects/876/docs/app-configuration.md` | `CORE` | 876 App Configuration, Secrets & Troubleshooting (historical Cloudflare Worker config) |
| 128 | `/root/projects/876/docs/architecture/011-unified-facade-namespace-invariants.md` | `CORE` | Software Specification: Unified `$876` Facade — Namespace Invariants & Hardening (`packages/client` removed; superseded by ADR-020) |
| 171 | `/root/projects/876/docs/cloudflare.md` | `CORE` | Cloudflare Deployment Guide (parked Cloudflare Workers/Containers deployment) |
| 268 | `/root/projects/876/docs/handoff/data/2026-08-31-provisioning-defaults.v1.json` | `CORE` | `provisioning_import_specification` (one-time bootstrap fixture marked `delete_after_verified_import`) |
| 293 | `/root/projects/876/docs/platform-object-model.md` | `CORE` | 876 Platform Object Model — Canonical Ontology (`packages/client` removed; superseded by ADR-020) |

### 3.2 `history` files (109 files — do not migrate; Decision / plan history)

| # | Legacy file | Project | Title |
| --: | --- | --- | --- |
| 118 | `/root/projects/876/docs/agent-instructions/inventory.md` | `CORE` | Instruction inventory — 2026-10-22 |
| 121 | `/root/projects/876/docs/architecture/003-provisioning-manifest-v1.md` | `CORE` | ADR-003: Standardize provisioning on manifest v1 |
| 122 | `/root/projects/876/docs/architecture/004-standardized-organization-onboarding.md` | `CORE` | ADR 004: Standardized organization onboarding |
| 123 | `/root/projects/876/docs/architecture/005-shared-finance-provisioning-console.md` | `CONS` | ADR-005: Manage shared finance defaults from Organizations |
| 124 | `/root/projects/876/docs/architecture/006-application-modules-and-default-preferences.md` | `CORE` | ADR-006: Separate application modules, rollout flags, and preferences |
| 125 | `/root/projects/876/docs/architecture/007-provisioning-runs-and-app-materializers.md` | `CORE` | ADR-007: Track provisioning runs and keep materializers app-owned |
| 126 | `/root/projects/876/docs/architecture/008-provisioning-console-and-package-boundaries.md` | `CONS` | ADR-008: Standardize provisioning ownership, Console navigation, and package boundaries |
| 129 | `/root/projects/876/docs/architecture/012-app-access-implementation.md` | `CORE` | App access profiles — implementation and local adoption |
| 131 | `/root/projects/876/docs/architecture/012-app-access-wiring-contract.md` | `CORE` | App access wiring contract |
| 132 | `/root/projects/876/docs/architecture/012-ecosystem-sync-and-deletion-lifecycle.md` | `CORE` | ADR-012 — Ecosystem sync consistency & the deletion lifecycle |
| 135 | `/root/projects/876/docs/architecture/013-org-membership-management-foundations.md` | `CORE` | ADR-013 — Organization & membership management foundations |
| 136 | `/root/projects/876/docs/architecture/014-server-side-code-sharing.md` | `CORE` | 014 — Server-side code sharing across the Express services |
| 137 | `/root/projects/876/docs/architecture/015-provisioning-setups.md` | `CORE` | ADR-015: Named provisioning setups |
| 138 | `/root/projects/876/docs/architecture/016-canonical-application-module-registry.md` | `CORE` | ADR-016: Canonical application module identity with separate projections |
| 139 | `/root/projects/876/docs/architecture/016-console-access-tiers-and-app-api-routing.md` | `CONS` | 016 — Console access tiers and app API routing |
| 153 | `/root/projects/876/docs/architecture/031-shared-org-structure-and-payroll-boundary.md` | `ENT` | 031 — Shared Org Structure & the HR Payroll → Books Boundary |
| 175 | `/root/projects/876/docs/delivery/console-design-system/briefs/00-shared-rules.md` | `CONS` | Shared rules for every Console design system worker |
| 176 | `/root/projects/876/docs/delivery/console-design-system/briefs/01-actions-and-forms.md` | `CONS` | Brief 1: actions, forms and small display primitives |
| 177 | `/root/projects/876/docs/delivery/console-design-system/briefs/02-data-display.md` | `CONS` | Brief 2: data display primitives |
| 178 | `/root/projects/876/docs/delivery/console-design-system/briefs/03-overlays.md` | `CONS` | Brief 3: overlays |
| 179 | `/root/projects/876/docs/delivery/console-design-system/briefs/04-shell-and-dock.md` | `CONS` | Brief 4: shell, sidebar, page header, phone dock |
| 180 | `/root/projects/876/docs/delivery/console-design-system/briefs/05-g4-a.md` | `CONS` | G4 split: sub-agent brief |
| 181 | `/root/projects/876/docs/delivery/console-design-system/briefs/05-g4-b.md` | `CONS` | G4 split: sub-agent brief |
| 182 | `/root/projects/876/docs/delivery/console-design-system/briefs/05-page-restructure.md` | `CONS` | Brief 5: restructure Console pages to Margin's layout |
| 183 | `/root/projects/876/docs/delivery/console-design-system/briefs/06-mobile-list-system.md` | `CONS` | Brief 6: phone list system, floating capsule, status filter, table |
| 184 | `/root/projects/876/docs/delivery/console-design-system/briefs/07-account-menu-actions.md` | `CONS` | Brief 7: move Create new, Switch app and Help into the account menu |
| 185 | `/root/projects/876/docs/delivery/console-design-system/briefs/08-whiter-cards-no-breadcrumbs.md` | `CONS` | Brief 8: whiter cards and tables, no breadcrumbs |
| 186 | `/root/projects/876/docs/delivery/console-design-system/plan.md` | `CONS` | Console design system, copied from the Margin reference |
| 187 | `/root/projects/876/docs/delivery/console-design-system/reference/frame-01.jpg` | `CONS` | Reference/preview image (`frame-01.jpg`) |
| 188 | `/root/projects/876/docs/delivery/console-design-system/reference/frame-05.jpg` | `CONS` | Reference/preview image (`frame-05.jpg`) |
| 189 | `/root/projects/876/docs/delivery/console-design-system/reference/frame-07.jpg` | `CONS` | Reference/preview image (`frame-07.jpg`) |
| 190 | `/root/projects/876/docs/delivery/console-design-system/reference/frame-09.jpg` | `CONS` | Reference/preview image (`frame-09.jpg`) |
| 191 | `/root/projects/876/docs/delivery/console-design-system/reference/frame-12.jpg` | `CONS` | Reference/preview image (`frame-12.jpg`) |
| 192 | `/root/projects/876/docs/delivery/console-design-system/reference/frame-14.jpg` | `CONS` | Reference/preview image (`frame-14.jpg`) |
| 193 | `/root/projects/876/docs/delivery/console-design-system/reference/frame-16.jpg` | `CONS` | Reference/preview image (`frame-16.jpg`) |
| 194 | `/root/projects/876/docs/delivery/console-design-system/reference/frame-21.jpg` | `CONS` | Reference/preview image (`frame-21.jpg`) |
| 195 | `/root/projects/876/docs/delivery/console-design-system/reference/shot-1.jpg` | `CONS` | Reference/preview image (`shot-1.jpg`) |
| 196 | `/root/projects/876/docs/delivery/console-design-system/reference/shot-2.jpg` | `CONS` | Reference/preview image (`shot-2.jpg`) |
| 197 | `/root/projects/876/docs/delivery/console-design-system/reference/shot-3.jpg` | `CONS` | Reference/preview image (`shot-3.jpg`) |
| 198 | `/root/projects/876/docs/delivery/console-design-system/reference/shot-4.jpg` | `CONS` | Reference/preview image (`shot-4.jpg`) |
| 199 | `/root/projects/876/docs/delivery/console-design-system/reference/shot-5.jpg` | `CONS` | Reference/preview image (`shot-5.jpg`) |
| 200 | `/root/projects/876/docs/delivery/console-design-system/reference/shot-6.jpg` | `CONS` | Reference/preview image (`shot-6.jpg`) |
| 201 | `/root/projects/876/docs/delivery/console-design-system/reference/shot-7.jpg` | `CONS` | Reference/preview image (`shot-7.jpg`) |
| 202 | `/root/projects/876/docs/delivery/console-design-system/reference/shot-8.jpg` | `CONS` | Reference/preview image (`shot-8.jpg`) |
| 203 | `/root/projects/876/docs/delivery/console-design-system/reference/shot-9.jpg` | `CONS` | Reference/preview image (`shot-9.jpg`) |
| 204 | `/root/projects/876/docs/delivery/console-design-system/reference/walkthrough-sheet.jpg` | `CONS` | Reference/preview image (`walkthrough-sheet.jpg`) |
| 205 | `/root/projects/876/docs/delivery/console-record-pages/02-remaining-pages-brief.md` | `CONS` | Brief 02: The remaining Console pages, on the canvas-and-card look |
| 206 | `/root/projects/876/docs/delivery/console-record-pages/02-report.md` | `CONS` | Brief 02 report |
| 207 | `/root/projects/876/docs/delivery/console-record-pages/brief.md` | `CONS` | Brief: Console record pages — grey canvas with white cards, tidy organization tabs |
| 208 | `/root/projects/876/docs/delivery/console-record-pages/report.md` | `CONS` | Report: Console record pages (PROJ-39) |
| 209 | `/root/projects/876/docs/delivery/console-sdk/crm-authorization.md` | `CONS` | Console CRM authorization |
| 210 | `/root/projects/876/docs/delivery/console-sdk/plan.md` | `CONS` | Console SDK — revised plan (rev 2, after adversarial review 01) |
| 211 | `/root/projects/876/docs/delivery/console-sdk/review-01-plan-brief.md` | `CONS` | Brief — adversarial review of the Console SDK plan |
| 212 | `/root/projects/876/docs/delivery/console-sdk/review-01-plan-report.md` | `CONS` | Review 01 — Console SDK plan (adversarial) |
| 213 | `/root/projects/876/docs/delivery/console-sdk/review-02-diff-brief.md` | `CONS` | Brief — adversarial review of the Console SDK branch diff |
| 214 | `/root/projects/876/docs/delivery/console-sdk/review-02-diff-report.md` | `CONS` | Review 02 - Console SDK branch diff (adversarial) |
| 215 | `/root/projects/876/docs/delivery/console-sdk/run1-brief.md` | `CONS` | Brief run 1 — Console app rename, versions, rules, and the `@876/console` SDK |
| 216 | `/root/projects/876/docs/delivery/console-sdk/run1-report.md` | `CONS` | Run 1 report — Console app rename, versions, rules, `@876/console` SDK |
| 217 | `/root/projects/876/docs/delivery/console-sdk/run2-brief.md` | `CONS` | Brief run 2 — retire `@876/platform/compat` |
| 218 | `/root/projects/876/docs/delivery/console-sdk/run2-report.md` | `CONS` | Run 2 report — retire `@876/platform/compat` |
| 219 | `/root/projects/876/docs/delivery/console-sdk/run3-fixes-brief.md` | `CONS` | Brief run 3 — review-02 fixes |
| 220 | `/root/projects/876/docs/delivery/console-sdk/run3-report.md` | `CONS` | Run 3 report — review-02 fixes |
| 230 | `/root/projects/876/docs/delivery/metrics-and-dashboards/briefs/00-shared-rules.md` | `CORE` | Shared rules for every metrics and dashboards worker |
| 231 | `/root/projects/876/docs/delivery/metrics-and-dashboards/briefs/01-core-contracts.md` | `CORE` | Run 1 — Core metric, period and dashboard contracts (`@876/core`) |
| 232 | `/root/projects/876/docs/delivery/metrics-and-dashboards/briefs/02-finance-metrics.md` | `CORE` | Run 2a — Finance metrics (`@876/billing` and `apps/billing-api`) |
| 233 | `/root/projects/876/docs/delivery/metrics-and-dashboards/briefs/03-platform-metrics.md` | `CORE` | Run 2b — Platform metrics for Console (`@876/platform` and Core `apps/api`) |
| 234 | `/root/projects/876/docs/delivery/metrics-and-dashboards/briefs/04-dashboard-shell.md` | `CORE` | Run 2c — Dashboard shell (`@876/ui`, Console design system, both home pages) |
| 235 | `/root/projects/876/docs/delivery/metrics-and-dashboards/briefs/05-tile-design.md` | `CORE` | Run 3a — Tile designs (orchestrator) |
| 236 | `/root/projects/876/docs/delivery/metrics-and-dashboards/briefs/06-tile-components.md` | `CORE` | Run 3b — Tile components and default layouts (worker, after approval) |
| 237 | `/root/projects/876/docs/delivery/metrics-and-dashboards/briefs/07-platform-metrics-postgres-check.md` | `CORE` | Run 4 — Check the platform metric SQL against a real Postgres |
| 238 | `/root/projects/876/docs/delivery/metrics-and-dashboards/design.md` | `CORE` | Dashboard tile design |
| 239 | `/root/projects/876/docs/delivery/metrics-and-dashboards/plan.md` | `CORE` | Metrics and dashboards |
| 240 | `/root/projects/876/docs/delivery/metrics-and-dashboards/previews/console-desktop-dark.png` | `CORE` | Reference/preview image (`console-desktop-dark.png`) |
| 241 | `/root/projects/876/docs/delivery/metrics-and-dashboards/previews/console-desktop-light.png` | `CORE` | Reference/preview image (`console-desktop-light.png`) |
| 242 | `/root/projects/876/docs/delivery/metrics-and-dashboards/previews/console-phone-dark.png` | `CORE` | Reference/preview image (`console-phone-dark.png`) |
| 243 | `/root/projects/876/docs/delivery/metrics-and-dashboards/previews/console-phone-light.png` | `CORE` | Reference/preview image (`console-phone-light.png`) |
| 244 | `/root/projects/876/docs/delivery/metrics-and-dashboards/previews/invoice-desktop-dark.png` | `CORE` | Reference/preview image (`invoice-desktop-dark.png`) |
| 245 | `/root/projects/876/docs/delivery/metrics-and-dashboards/previews/invoice-desktop-light.png` | `CORE` | Reference/preview image (`invoice-desktop-light.png`) |
| 246 | `/root/projects/876/docs/delivery/metrics-and-dashboards/previews/invoice-phone-dark.png` | `CORE` | Reference/preview image (`invoice-phone-dark.png`) |
| 247 | `/root/projects/876/docs/delivery/metrics-and-dashboards/previews/invoice-phone-light.png` | `CORE` | Reference/preview image (`invoice-phone-light.png`) |
| 248 | `/root/projects/876/docs/delivery/metrics-and-dashboards/reference/quickbooks-business-overview.jpg` | `CORE` | Reference/preview image (`quickbooks-business-overview.jpg`) |
| 249 | `/root/projects/876/docs/delivery/metrics-and-dashboards/reference/shopify-overview.jpg` | `CORE` | Reference/preview image (`shopify-overview.jpg`) |
| 250 | `/root/projects/876/docs/delivery/metrics-and-dashboards/reference/zoho-books-dashboard.jpg` | `CORE` | Reference/preview image (`zoho-books-dashboard.jpg`) |
| 251 | `/root/projects/876/docs/delivery/metrics-and-dashboards/reference/zoho-invoice-dashboard.jpg` | `CORE` | Reference/preview image (`zoho-invoice-dashboard.jpg`) |
| 258 | `/root/projects/876/docs/deployment/netlify.md` | `CORE` | Netlify production |
| 259 | `/root/projects/876/docs/handoff-ecosystem-sync.md` | `CORE` | Handoff — Ecosystem sync consistency & org/membership management |
| 260 | `/root/projects/876/docs/handoff/2026-08-28-console-org-app-data.md` | `CONS` | Handoff — Console org app data: two axes, one flexible UI |
| 261 | `/root/projects/876/docs/handoff/2026-08-31-provisioning-app-profiles-handoff.md` | `CORE` | Application provisioning profiles — implementation handoff |
| 262 | `/root/projects/876/docs/handoff/2026-08-31-provisioning-app-profiles-tracker.md` | `CORE` | Application Provisioning Profiles — Implementation Tracker |
| 263 | `/root/projects/876/docs/handoff/2026-08-31-provisioning-phase-1-final-status.md` | `CORE` | Provisioning Phase 1 — final status addendum |
| 264 | `/root/projects/876/docs/handoff/2026-08-31-provisioning-phase-1.md` | `CORE` | Provisioning Phase 1 — implementation and local database handoff |
| 265 | `/root/projects/876/docs/handoff/2026-08-31-provisioning-phase-2-handoff.md` | `CORE` | Provisioning Phase 2 — final handoff |
| 266 | `/root/projects/876/docs/handoff/2026-08-31-provisioning-phase-2-tracker.md` | `CORE` | Provisioning Phase 2 implementation tracker |
| 270 | `/root/projects/876/docs/migrations/naming-contract-migration-report.md` | `CORE` | Platform Naming Contract — Migration Report |
| 271 | `/root/projects/876/docs/migrations/naming-contract-todo.md` | `CORE` | Platform Naming Contract Migration — Implementation Tracker |
| 272 | `/root/projects/876/docs/migrations/portfolio-split/baseline.md` | `CORE` | Invoice-first portfolio consolidation baseline |
| 273 | `/root/projects/876/docs/migrations/portfolio-split/books-removal.md` | `—` | Books frontend removal |
| 274 | `/root/projects/876/docs/migrations/portfolio-split/couriers-removal.md` | `—` | Couriers removal |
| 276 | `/root/projects/876/docs/migrations/portfolio-split/databases.md` | `CORE` | Database ownership inventory |
| 277 | `/root/projects/876/docs/migrations/portfolio-split/deployments.md` | `CORE` | Deployment inventory and disposition |
| 278 | `/root/projects/876/docs/migrations/portfolio-split/documentation.md` | `CORE` | Documentation classification |
| 279 | `/root/projects/876/docs/migrations/portfolio-split/environment.md` | `CORE` | Environment ownership inventory |
| 280 | `/root/projects/876/docs/migrations/portfolio-split/events-removal.md` | `—` | Events removal |
| 281 | `/root/projects/876/docs/migrations/portfolio-split/hr-removal.md` | `—` | HR removal |
| 282 | `/root/projects/876/docs/migrations/portfolio-split/preservation.md` | `CORE` | Frozen source preservation verification |
| 284 | `/root/projects/876/docs/migrations/portfolio-split/shop-removal.md` | `—` | Shop removal |
| 285 | `/root/projects/876/docs/migrations/portfolio-split/verification.md` | `CORE` | Portfolio split verification |
| 286 | `/root/projects/876/docs/migrations/portfolio-split/workspace-manifest.md` | `CORE` | Workspace migration manifest |
| 292 | `/root/projects/876/docs/plans/twilio-communications.md` | `CORE` | Twilio Communications |

---

## 4. Validation results (41 staged Markdoc pages)

Validated with `validateMarkdoc` + `extractMarkdocLintSignals` from `sdk/src/docs-markdoc` via `pnpm --filter @876/projects exec tsx ../plans/ecosystem-docs-engine/staging/CORE/_validate-core.mts` (temporary script deleted after final run). Checks verified:
1. Phase 5a Markdoc schema & allowlist validation (`validateMarkdoc`: **0 errors**).
2. Front matter completeness (`title`, `summary`, `layer`, `kind`, `sources`, `replaces`), valid `layer` and `DOCS_UNIT_KINDS`.
3. Strict DW-08 check (no raw code paths or file extensions in `title`, `summary`, or Guides/Reference reader prose).
4. On-disk existence in `/root/projects/876` for every front-matter `sources` path and every `{% source path="..." /%}` tag.
5. 100% coverage of all **30/30** `rewrite` inventory files across `replaces:`.

| Page path (`plans/ecosystem-docs-engine/staging/...`) | Layer | Kind | `validateMarkdoc` | DW-08 & source paths | Result |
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

**Totals:** `41` pages staged (`CORE`: 28 · `CONS`: 6 · `PERS`: 3 · `ENT`: 2 · `UI`: 2), **0 errors**, **30/30** `rewrite` files covered.

---

## 5. Pages and code findings needing a human decision

1. **Bug in `@876/personalization` session client (`PERS/reference/personalization-api.md`):** `packages/personalization/src/session.ts` calls `GET /preferences?keys=...` and `GET /view-preferences?resource=...` without the `/v1` prefix, whereas `apps/personalization-api/src/app.ts` mounts all preference routes under `/v1/preferences` and `/v1/view-preferences` (only `PUT`/`DELETE`/`POST` in `session.ts` include `/v1/`). Confirm and fix in `876` so reads do not 404 in production.
2. **Missing WorkOS reconciliation CLI script (`CORE/operations/workos-identity-sync.md`):** Legacy `apps/api/scripts/reconcile_workos.py` was removed during the Python → TypeScript migration and no TypeScript replacement exists under `apps/api/scripts/`. Decide whether to build a `reconcile-workos.ts` CLI script or keep manual/webhook recovery only.
3. **Core commercial-sync and core-status cron cadence (`CONS/internals/commercial-outbox-and-module-decisions.md`):** ADR-032 intended 15-minute crons for `/billing/commercial-sync/cron` and `/billing/core-status/cron`, but `apps/api/vercel.json` schedules both daily at `0 4 * * *` (04:00 UTC). Decide whether to upgrade the Vercel cron schedule once on the target Vercel plan or treat daily reconciliation as the intended cadence.
4. **Pending post-deploy column drop migration (`CONS/internals/commercial-outbox-and-module-decisions.md`):** `apps/api/prisma/post-deploy-migrations/20261101090000_drop_legacy_columns_after_deploy` has not yet been moved into `apps/api/prisma/migrations/`. Decide when to apply and remove the note from docs.
5. **Stale `876-couriers` entry in `APPLICATION_CATALOGS` (`CORE/guides/standard-saas-onboarding.md`, `CORE/internals/onboarding-engine-and-sealing.md`):** `apps/api/src/modules/onboarding/onboarding.catalog.ts` still registers only `'876-couriers'` (a frozen app) in `APPLICATION_CATALOGS`. Decide whether to prune it or add catalogs for retained apps (`876-invoice`, etc.).
6. **Production startup guard for WorkOS Vault (`CORE/internals/sensitive-field-encryption.md`, `CORE/internals/data-protection-reveal-and-access-grants.md`):** ADR-035 D12's startup check failing when `ENVIRONMENT=production` and `WORKOS_VAULT_ENABLED=false` remains a D24 pre-launch gate (not yet enforced in code).
7. **`UI` project scope for PWA docs (`UI/guides/pwa-and-service-worker-setup.md`, `UI/internals/serwist-worker-architecture.md`):** Inventory placed `docs/pwa.md` under `UI` (because `@876/ui/service-worker-registration` owns registration/recovery), though the build scripts live at monorepo root `scripts/build-serwist.mjs` and `scripts/serwist-shell-worker.ts`. Confirm whether `UI` is the final upload project or if cross-linking from `CORE` is desired.
