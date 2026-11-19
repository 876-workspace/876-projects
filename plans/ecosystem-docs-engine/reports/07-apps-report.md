# Phase 7 Docs Migration Report — Group `apps` (`INV`, `BILL`, `COMM`, `DOC`, `STOR`, `WORK`, `TIME`, `WID`, `CRM`)

- **Scope:** All 72 inventory rows in `research/inventory.md` §2 belonging to `INV` (13), `BILL` (21), `COMM` (24), `DOC` (1), `STOR` (2), `WORK` (3), `TIME` (2), `WID` (1), and `CRM` (5).
- **Breakdown by inventory class:** `rewrite`: 30 · `generated`: 20 · `history`: 20 · `obsolete`: 2.
- **Output root:** `plans/ecosystem-docs-engine/staging/<KEY>/<layer>/<slug>.md`.
- **Code verification:** Read-only against `/root/projects/876` (current `HEAD`) and `/root/projects/876-projects` (branch `feature/ecosystem-docs-engine`). Code wins on every disagreement with legacy docs.

---

## 1. Migration ledger (`rewrite` files — 30 files)

### Batch 1 — `DOC`, `WID`, `TIME` (3 legacy files → 6 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 149 | `/root/projects/876/docs/architecture/027-document-templates-and-branding.md` | `DOC` | `staging/DOC/guides/document-templates-and-branding.md`, `staging/DOC/internals/documents-rendering-and-snapshots.md` | **Annexures & image assets now implemented:** Legacy doc claimed annexures and background/signature image uploads were "still pending (P8 follow-up)". Current code implements `appendPdfs` (up to 3 base64 PDFs), `appendImages` (up to 3 PNG/JPEG images via `apps/documents-api/src/modules/rendering/annexure-images.ts`), `background-patterns.ts`, `stampLaterPagesHeader` via `pdf-lib`, and Billing asset verification (`document-templates.asset-verification.test.ts`). **New Billing archiving & share tables:** `billing_document_artifacts` (with one-time `fileId`/`archivedAt` backfill via `document.archive`), `billing_document_archive_cache`, `billing_document_share_links`, `billing_document_deliveries`, and `billing_document_views` are live in `document-template.prisma`. **Contract paths & frozen scope:** `@876/core/document-templates` and `@876/core/branding` live under `packages/core/src/lib/` (not `packages/core/src/`); 876 Couriers was removed/frozen. |
| 305 | `/root/projects/876/docs/widgets.md` | `WID` | `staging/WID/guides/shared-widgets-platform.md`, `staging/WID/internals/widgets-service-and-contracts.md` | **Auth rewrite (`WIDGETS_SERVICE_KEY` removed):** Legacy doc instructed generating a shared `WIDGETS_SERVICE_KEY` across `apps/widgets-api`, `apps/console`, and `apps/books` (removed/frozen). Current `apps/widgets-api` uses Core-issued scoped service tokens (`@876/core/service-auth/scoped`, scope `widgets.service.use` verified against `API_URL` JWKS) plus `x-876-actor-user-id` and `x-876-widget-role: admin`. **Expanded catalog & schema:** `packages/widgets/src/catalog.ts` now defines three shared widgets (`notepad`, `work` / 876 Calendar on `invoice`, and `chat` / 876 Chat on `surface: 'secondary-rail'`) and `apps/widgets-api` also persists `NotepadCollection` (`notepad_collections`) with `/api/v1/collections` and `/api/v1/admin/stats/notepad`. **Code drift flagged:** `KNOWN_WIDGET_HOSTS` in `apps/widgets-api/src/lib/auth/service-key.ts` still omits `'invoice'` (even though `catalog.ts` includes `'invoice'`) and retains frozen `'couriers'`/`'billing'`; `scripts/check-widgets-env.mjs` error output still links `docs/widgets.md#local-environment`. |
| 302 | `/root/projects/876/docs/time-tracking.md` | `TIME` | `staging/TIME/guides/time-tracking-and-approvals.md`, `staging/TIME/internals/time-service-and-billing-boundary.md` | **Auth rewrite (`x-internal-key` / `x-time-service-key` removed):** Legacy doc claimed `apps/time-api` accepted `x-internal-key` and `x-time-service-key`. Current `apps/time-api/src/http/auth.ts` verifies Core-issued scoped service tokens (`x-876-service-token` or app API key without Bearer, plus `x-actor-user-id`) against Core JWKS for `time.platform.manage` (operator) or `time.service.use` (service), alongside Core session verification (`x-876-api-key` + `Bearer`). **Module path & frozen app:** Inventory cited `apps/billing-api/src/modules/time-billing`, whereas commercial projects, rates, time billings, and client approvals live in `apps/billing-api/src/modules/projects/`; 876 Books (`apps/books`) was removed/frozen. **Deployment config:** `apps/time-api/vercel.json` is now present and wired to `vercel-ignore-build.mjs @876/time-api` (legacy doc said it lacked a Vercel project). |

### Batch 2 — `STOR` (2 legacy files → 2 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 298 | `/root/projects/876/docs/storage-quotas.md` | `STOR` | `staging/STOR/operations/storage-quotas-and-reconciliation.md` | **Auth rewrite (`STORAGE_INTERNAL_KEY` / `x-internal-key` / `x-scheduler-key` removed):** Legacy runbook showed `x-internal-key` on `POST /v1/admin/usage/recompute` and scheduler-key auth on `POST /internal/storage-sweep`. Current `apps/storage-api/core/security.py` requires Core-issued `x-876-service-token` verified against `API_URL` JWKS (`storage.platform.manage` + `storage.operator.read`/`run` for `/v1/admin/*`, and `storage.jobs.run` for `/internal/storage-sweep` and `purge=true`). **Missing Core outbox producer (flagged for human decision):** Legacy runbook described `organization_storage_settings`, `storage_entitlement_outbox`, Python `main.py:lifespan`, and `scripts/reconcile_storage_entitlements.py` inside `apps/api`, plus `/storage/organizations/[orgId]` in Console; none of these exist in the current TypeScript Express `apps/api` or `apps/console/src/app/(app)/storage/` (only `apps/storage-api`'s receiver `POST /v1/admin/quotas/ensure` exists). |
| 299 | `/root/projects/876/docs/storage.md` | `STOR` | `staging/STOR/operations/storage-provider-and-r2-setup.md` | **Hosting & default provider shift (Cloudflare Worker + R2 → Vercel + UploadThing default / R2 optional):** Legacy runbook assumed Cloudflare Workers (`npx wrangler secret put ... --name 876-storage-api`, Worker daily cron at 03:17 UTC) and R2 only, and cited frozen Couriers for browser CORS verification. Current `apps/storage-api` deploys on **Vercel** (`apps/storage-api/vercel.json`, Python/FastAPI via `uv`), defaults `STORAGE_PROVIDER` to `uploadthing` (`UPLOADTHING_SECRET`, `UPLOADTHING_APP_ID`, `UPLOADTHING_REGION`, `UPLOADTHING_PRIVATE_FILES`) alongside `r2`, ships `scripts/migrate_r2_to_uploadthing.py`, and uses `x-876-service-token` JWKS auth (not `STORAGE_INTERNAL_KEY` / `STORAGE_SCHEDULER_KEY`). **Secret hygiene note (flagged):** `apps/storage-api/.env.example` still carries a stale `wrangler secret put` comment and a literal `SENTRY_DSN` value, and `apps/storage-api/vercel.json` has no scheduled cron entry for `/internal/storage-sweep`. |

### Batch 3 — `WORK` (2 legacy files → 3 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 142 | `/root/projects/876/docs/architecture/019-work-service-and-productivity-plane.md` | `WORK` | `staging/WORK/guides/how-876-work-works.md`, `staging/WORK/internals/work-service-architecture-and-models.md` | **Auth rewrite (`WORK_INTERNAL_KEY` removed) + Phase 2 & Phase 6 shipped:** Legacy ADR described `WORK_INTERNAL_KEY`, single `context_*`/`assignee_id` columns as current state, and "tasks and reminders only". Current `apps/work-api` uses Core-issued scoped service tokens (`work.platform.manage` via `apps/work-api/src/http/auth/scoped-auth.ts`) for operator access, ships full Phase 2 productivity tables (`WorkTaskList`, `WorkTaskLink`, `WorkTaskAssignment`, `WorkCalendar`, `WorkCalendarSubscription`, `WorkEvent`, `WorkEventParticipant`, `WorkAlert`, `WorkRecurrenceRule`, `WorkNotificationOutbox`, `WorkSyncConnection`, `WorkSyncMapping`) plus `resource-work`, and ships `@876/work-widget` (876 Calendar in 876 Invoice). |
| 306 | `/root/projects/876/docs/work-service.md` | `WORK` | `staging/WORK/guides/how-876-work-works.md`, `staging/WORK/internals/work-service-architecture-and-models.md`, `staging/WORK/operations/work-service-runbook.md` | **External calendar sync now implemented & universal `$876` facade retired:** Legacy Phase 2 runbook listed Google, Microsoft, and CalDAV HTTP/OAuth implementations and secret sealing as "deliberately deferred", gave `create876ServerClient` (`$876.tasks.list`) examples from retired `packages/client`, and included one-time branch rebase instructions for `feature/work-phase-2-productivity-plane`. Current code implements `apps/work-api/src/providers/sync/{google,microsoft,caldav,caldav-network,oauth}.ts`, `/v1/sync/oauth`, `sync:run` + `notifications:run` workers, WorkOS Vault / `SECURE_FIELD_KEY` credential sealing, and `WORK_CALDAV_ALLOWED_ORIGINS`, and replaces `WORK_INTERNAL_KEY` with `work.platform.manage` scoped tokens and bounded `@876/work/{operator,service,integration,session,browser}` clients. |

### Batch 4 — `CRM` (2 legacy files → 3 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 145 | `/root/projects/876/docs/architecture/023-876-crm.md` | `CRM` | `staging/CRM/guides/how-876-crm-works.md`, `staging/CRM/internals/crm-service-and-auth-boundaries.md` | **Auth rewrite & frozen standalone app:** Legacy doc stated CRM "runs as a standalone application on port 3007" and described operator/service auth as static "internal key". Standalone `apps/crm` is frozen in `876-crm`; active callers (`apps/console`, `apps/invoice`, `apps/crm-api`) authenticate via Core-issued scoped service tokens (`crm.platform.manage`, `crm.service.use` + `SERVICE_APPS`, `crm.support.use`). Also documented live `Request` contextual fields (`relatedResourceType`, `relatedResourceId`, `relatedResourceSnapshot`, `sourceApp`) and `/v1/organizations/:organizationId/billing-customers/:billingCustomerId/requests`. |
| 297 | `/root/projects/876/docs/service-workspace-integration-guide.md` | `CRM` | `staging/CRM/guides/service-workspace-and-support-integration.md`, `staging/CRM/internals/crm-service-and-auth-boundaries.md` | **Support auth rewrite (`CRM_SUPPORT_SERVICE_KEYS` / `CRM_INTERNAL_KEY` removed):** Legacy guide specified static `CRM_SUPPORT_SERVICE_KEYS` JSON map with `x-876-service-app` + `x-876-service-key` headers and `createCrmWorkspaceClient({ internalKey: process.env.CRM_INTERNAL_KEY })`. Current `apps/crm-api/src/http/support-service-auth.ts` and `internal-auth.ts` authenticate strictly via Core-issued scoped service tokens (`crm.support.use` and `crm.platform.manage`) verified against `API_URL` JWKS, with the calling app slug read directly from the verified token claims. Note: `SERVICE_APPS` in `apps/crm-api/src/http/service-auth.ts` still retains frozen `'876-couriers'` and `'876-commerce'`. Inventory cited `apps/invoice/src/lib/clients/crm-support.ts`, whereas the actual file is `apps/invoice/src/lib/clients/crm-support/index.ts`. |

### Batch 5 — `INV` (4 legacy files → 4 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 92 | `/root/projects/876/apps/docs/src/pages/guides/send-your-first-invoice-email.md` | `INV` | `staging/INV/guides/send-your-first-invoice-email.md` | **Inventory path note; behavior verified:** Inventory cited `packages/invoice/src/resources/documents.ts`, whereas the real file is `packages/invoice/src/session/resources/documents.ts` (alongside `packages/invoice/src/session/resources/customers.ts` for `statementEmail`). Verified `prepareEmail`, `previewEmail`, `sendEmail`, `sendTestEmail`, and `statementEmail.{prepare,send,sendTest}` in code. |
| 116 | `/root/projects/876/docs/876-invoice.md` | `INV` | `staging/INV/guides/876-invoice-overview.md`, `staging/INV/internals/invoice-product-api-boundaries.md` | **Stale "Planned" table & frozen Books:** Legacy September 2026 inventory listed payment reminders (`INV-11`), statement emails (`INV-55`), billable expenses (`INV-7`), custom fields (`INV-33`), and scheduled send (`INV-12`) as "Planned", whereas current `apps/invoice/src/app/(app)/settings/` and `apps/invoice/src/app/api/` ship `/settings/reminders`, `/settings/custom-fields`, `/settings/expenses`, `/settings/storage`, `/settings/subscription-emails`, billable expenses on draft invoices, statement emails, and scheduled sends. Also removed stale "Historical tracker: do not start Projects tracking" notice and Books-parity framing since 876 Books is frozen. |
| 159 | `/root/projects/876/docs/architecture/product-api-boundaries.md` | `INV` | `staging/INV/internals/invoice-product-api-boundaries.md` | **Resource count, authority model, and helper rename:** Legacy doc listed only 6 Invoice resources (`bank-accounts`, `customers`, `invoices`, `items`, `payment-modes`, `payments`) and claimed all Invoice routes use app integration credentials via `getInvoice()`. Current `apps/invoice/src/app/api/` registers **73** top-level directories, `RESOURCE_POLICIES` in `apps/invoice/src/lib/api/resource-manifest.ts` distinguishes per-resource `authority: { kind: 'member', billingPath }` vs `{ kind: 'app', reason }` (with `deniedPaths`, module gates, and permissions), and the server helper is `getInvoiceBillingIntegration()` (`apps/invoice/src/lib/clients/billing-integration/index.ts`). Dropped the Billing-app frontend section since standalone Billing/Books frontend is retired. |
| 301 | `/root/projects/876/docs/testing.md` | `INV` | `staging/INV/operations/testing-the-invoice-platform.md` | **Matched live `package.json` scripts:** Verified `pnpm test`, `typecheck`, `lint`, `boundaries`, `test:smoke` (`playwright test --project=invoice-chromium`), `check`, `check:structure`, `check:service-bundle`, `check:sdk-boundaries`, `check:error-contract`, `check:transpile`, `check:rsc-boundaries`, and `check:env`. Dropped one-time portfolio-migration CI-skip narrative from durable runbook prose. |

### Batch 6 — `COMM` (7 legacy files → 7 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 87 | `/root/projects/876/apps/docs/src/pages/guides/connect-gmail-or-microsoft-365.md` | `COMM` | `staging/COMM/guides/connect-gmail-or-microsoft-365.md` | **Matched live code (2026-11-18):** Verified `connections.{oauth,relays,limits,service,routes}.ts` and `apps/communications-api/.env.example` (including Gmail 20/min, 400 consumer / 1800 Workspace daily; Microsoft 30/min, 9000 daily). |
| 88 | `/root/projects/876/apps/docs/src/pages/guides/delivery-statuses.md` | `COMM` | `staging/COMM/guides/delivery-statuses.md` | **Matched live code:** Verified `deliveries.{service,webhook}.ts`, `owner-events.service.ts`, and `apps/billing-api/src/modules/document-deliveries/provider-status.ts`. |
| 89 | `/root/projects/876/apps/docs/src/pages/guides/email-templates-and-placeholders.md` | `COMM` | `staging/COMM/guides/email-templates-and-placeholders.md` | **Inventory path note; catalog verified:** Inventory cited `packages/communications/src/template-placeholders.ts`, whereas the actual file is `packages/communications/src/placeholders.ts` (all 24 categories verified verbatim alongside `packages/communications/src/email-body-html.ts` and `templates.{renderer,sanitize,preview}.ts`). |
| 90 | `/root/projects/876/apps/docs/src/pages/guides/from-reply-to-and-your-business-email.md` | `COMM` | `staging/COMM/guides/from-reply-to-and-your-business-email.md` | **Matched live code:** Verified `senders.{resolution,names,reply-to,managed}.ts` and Core sending-profile caching (5 min fresh / 24 h stale fallback). |
| 93 | `/root/projects/876/apps/docs/src/pages/guides/verify-a-sending-domain.md` | `COMM` | `staging/COMM/guides/verify-a-sending-domain.md` | **Matched live code:** Verified `domains.{service,routes}.ts` and `packages/communications/src/resources/domains.ts`. |
| 94 | `/root/projects/876/apps/docs/src/pages/guides/why-an-email-was-not-sent.md` | `COMM` | `staging/COMM/guides/why-an-email-was-not-sent.md` | **Matched live code:** Verified `deliveries.service.ts`, `sending-state/breaker.ts`, and `.env.example` defaults (`50`/`200`/`2000` warm-up caps, `3`/`10` 24h and `0.04%` at 500 / `2%` at 50 7-day breaker thresholds). |
| 158 | `/root/projects/876/docs/architecture/036-communications-delivery-platform.md` | `COMM` | `staging/COMM/internals/communications-delivery-platform.md` | **Matched live code:** Verified `communications.prisma`, `vercel.json` (`0 5 * * *` cron on `/internal/owner-events/cron`), `.env.example`, and `contracts/v1/openapi.json`. Noted open deployment item from D18 (`876-communications-api` and `876-documents-api` Vercel project provisioning on `efesto1` team) for human tracking. |

### Batch 7 — `BILL` Part A: Reminders, Overview, Payment Instruments, Lifecycle & Stripe Mapping (5 legacy files → 5 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 91 | `/root/projects/876/apps/docs/src/pages/guides/payment-reminders.md` | `BILL` | `staging/BILL/guides/payment-reminders.md` | **Inventory path note; behavior verified:** Inventory cited `packages/invoice/src/resources/reminders.ts`, whereas the actual file is `packages/invoice/src/session/resources/reminders.ts`. Verified `apps/billing-api/src/modules/reminders/` (`reminders.{routes,service}.ts`, `reminder-schedule.ts`). |
| 167 | `/root/projects/876/docs/billing/README.md` | `BILL` | `staging/BILL/guides/876-billing-overview.md` | **Frozen `apps/books`, retired `$876.*` facade, & remodel status:** Legacy README listed `apps/books` as the organization-facing finance app (now frozen; `apps/invoice` is the active finance app), cited `$876.paymentMethods.*` / `$876.paymentIntents.*` (retired universal facade), and marked payment instruments and price authoring as "In progress" (both are implemented in `apps/billing-api/src/modules/`). Verified `BILLING_LATE_FEES_ENABLED`, `BILLING_DUNNING_ENABLED`, and `BILLING_PAYOUTS_ENABLED` in `apps/billing-api/src/config/index.ts`. |
| 169 | `/root/projects/876/docs/billing/payment-instruments.md` | `BILL` | `staging/BILL/guides/payment-instruments.md` | **Verified with code refinements:** Verified `PaymentMethod`, `PaymentCredential` (including `LOCAL_KEY` storage enum alongside `WORKOS_VAULT` and `PROVIDER_TOKEN`), and `PaymentIntent` routes/enums. Added live permission distinction from `payment-methods.routes.ts` (`payment_methods:read`/`write` vs `payments:read`/`write` on `payment-intents.routes.ts`). |
| 164 | `/root/projects/876/docs/billing-lifecycle-trials-and-accounts.md` | `BILL` | `staging/BILL/internals/billing-lifecycle-trials-and-accounts.md` | **Major path & runtime drift (`apps/books` + Python Core dispatch → `apps/billing-api` + Express/Vercel cron):** Legacy doc cited `apps/books/prisma/schema/...`, `apps/books/src/lib/service/...`, `apps/books/src/app/api/billing/items/route.ts`, Python `apps/api/services/billing_customer_dispatch.py`, and static `x-internal-key`. Current code lives entirely under `apps/billing-api/` (`prisma/schema/`, `src/modules/billing-engine/`, `src/modules/customers/customers-ar.repository.ts`, `customer-account.service.ts`) with `/admin/billing/run` and `/admin/billing/core-status/reconcile` behind admin scoped auth. |
| 170 | `/root/projects/876/docs/billing/stripe-object-mapping.md` | `BILL` | `staging/BILL/internals/stripe-object-mapping.md` | **Enum drift vs Prisma schema & "new" status labels:** Legacy mapping listed Stripe's `SubscriptionStatus` (`incomplete | incomplete_expired | trialing | active | past_due | canceled | unpaid | paused`) and 5 `InvoiceStatus` states, and tagged `PaymentMethod`, `PaymentCredential`, `SetupIntent`, `Mandate`, `PaymentIntent`, `Dispute` as "**new**". Live `apps/billing-api/prisma/schema/enums.prisma` defines `SubscriptionStatus` as `DRAFT | TRIALING | ACTIVE | PAUSED | CANCELED | ENDED`, `InvoiceStatus` as 8 states (`DRAFT | OPEN | SENT | PARTIALLY_PAID | OVERDUE | PAID | UNCOLLECTIBLE | VOID`), and `PaymentCredentialStorage` as `WORKOS_VAULT | LOCAL_KEY | PROVIDER_TOKEN`, with all six instrument models already present in Prisma. Dropped frozen Couriers example. |

### Batch 8 — `BILL` Part B: Catalog Sync, Customer Sync, Operations, Stats & Accounting Providers (5 legacy files → 5 Markdoc pages)

| # | Legacy file | Project | Staged pages | Code / doc disagreements found |
| --: | --- | --- | --- | --- |
| 162 | `/root/projects/876/docs/billing-catalog-sync.md` | `BILL` | `staging/BILL/internals/billing-catalog-and-subscription-sync.md` | **Complete architecture replacement (Console synchronous mirror deleted → Core outbox):** Legacy doc described `apps/console/src/lib/billing/mirror.ts`, `mirrorCoreProductPrices`, `mirrorCoreSubscription`, `x-876-billing-sync`, and `$876.plans.admin.*`. `mirror.ts` is **deleted** (enforced by `apps/console/src/lib/billing/__tests__/no-mirror.test.ts`). Current sync runs in Core's transactional outbox `apps/api/src/workers/commercial-sync.ts` (`deliverCommercialAggregate`, `dispatchCommercialSyncOnce`), adds `kind: 'addon'` → `billing.addons.create`, rejects `unitAmountDecimal` without rounding, omits `status` for `past_due` (delegating to `/billing/core-status/cron`), exposes `/billing/commercial-sync/{dispatch,cron,reconcile,failures}` (daily cron `0 4 * * *` in `apps/api/vercel.json`), and Console `POST /api/finance/reconcile` delegates to `platform.commercialSync.reconcile()`. |
| 163 | `/root/projects/876/docs/billing-customer-sync.md` | `BILL` | `staging/BILL/internals/billing-customer-sync.md` | **Python FastAPI & static `x-internal-key` → TypeScript Express & scoped tokens:** Legacy doc cited Python `apps/api/db/models/billing_customer_sync.py`, `apps/api/services/billing_customer_dispatch.py`, `apps/books/src/lib/service/customers/ensure.ts`, and `BILLING_INTERNAL_KEY` / `x-internal-key`. Current code lives in TypeScript `apps/api/src/services/billing-customer-sync.ts`, `apps/api/src/workers/billing-customer-dispatch.ts` (pre-resolving `getCoreServiceCredential().headersFor('billing')` with `billing.platform.manage`), `apps/api/src/modules/billing/billing.routes.ts`, `apps/api/vercel.json` (`0 5 * * *` cron), and `apps/billing-api/src/modules/customers/customers.internal-routes.ts`. |
| 165 | `/root/projects/876/docs/billing-operations.md` | `BILL` | `staging/BILL/operations/billing-operations-and-jobs.md` | **Verified closely against live code; minor drift & config hygiene flagged:** Verified `apps/billing-api/vercel.json` (`0 6 * * *`), all 7 job handlers, CLI scripts (`billing:jobs:*`, `billing:reconcile`), and 4 kill switches. Removed frozen `Books` mention on scheduled-send UI. Flagged two env hygiene findings in `apps/billing-api/.env.example`: `COMMUNICATIONS_API_URL=http://127.0.0.1:4040` disagrees with `apps/communications-api/.env.example` default `PORT=4050`, and a literal `SENTRY_DSN` is present in `.env.example`. |
| 166 | `/root/projects/876/docs/billing-stats.md` | `BILL` | `staging/BILL/internals/billing-app-stats.md` | **Module location & auth rewrite:** Legacy doc cited `apps/books/src/app/api/admin/stats/apps/route.ts`, `apps/books/src/lib/service/stats/{apps,mrr}.ts`, and static `x-internal-key` (`requireInternalAdmin`). Inventory also cited `apps/billing-api/src/modules/stats` (does not exist). Live endpoints and `platformAppStats` / `calculateMonthlyRecurringRevenue` live in `apps/billing-api/src/modules/finance-connections/` behind Core scoped `billing.platform.manage` auth (`security: { kind: 'admin' }`), consumed via `packages/billing/src/admin/resources/stats.ts`. |
| 168 | `/root/projects/876/docs/billing/accounting-providers.md` | `BILL` | `staging/BILL/operations/accounting-providers-zoho-books.md` | **Auth rewrite (`BILLING_SCHEDULER_KEY` & `internalKey` removed) + frozen Books UI:** Legacy doc cited `BILLING_SCHEDULER_KEY`, `createBillingOperatorClient({ internalKey })`, Cloudflare worker startup, and `apps/books-app` (`/settings/accounting-providers` UI). Current `POST /internal/accounting-sync` (`accounting-sync.routes.ts`) authenticates via `security: { kind: 'scheduler' }` requiring a Core scoped token with `billing.jobs.run` (per `apps/billing-api/src/http/auth/guards.ts`), admin routes require `billing.platform.manage`, and `apps/books` is frozen (876 Invoice intentionally omits Accounting Providers UI). Also note inventory cited `packages/billing/src/resources/accounting-providers.ts` whereas the admin client resource lives under `packages/billing/src/admin/`. |

---

## 2. `generated` files (20 files)

Per the Phase 7 brief, `generated` files are **not** rewritten into staged Markdoc pages. Each file below was previously static Astro Markdown under `apps/docs/src/pages/reference/` and is covered by Phase 6 generated reference collectors (`apps/api/src/modules/docs/docs.reference-generators.ts` and `sdk/src/doc-generator-contracts.ts`).

| # | Legacy file | Project | Phase 6 generator | Source contract / module |
| --: | --- | --- | --- | --- |
| 96 | `/root/projects/876/apps/docs/src/pages/reference/billing/document-email.md` | `BILL` | `openapi` | `apps/billing-api/contracts/v1/openapi.json` (`document-deliveries`) |
| 97 | `/root/projects/876/apps/docs/src/pages/reference/billing/document-timeline.md` | `BILL` | `openapi` | `apps/billing-api/contracts/v1/openapi.json` (`document-deliveries`) |
| 98 | `/root/projects/876/apps/docs/src/pages/reference/billing/reminder-policy.md` | `BILL` | `openapi` | `apps/billing-api/contracts/v1/openapi.json` (`reminders`) |
| 99 | `/root/projects/876/apps/docs/src/pages/reference/billing/scheduled-send.md` | `BILL` | `openapi` | `apps/billing-api/contracts/v1/openapi.json` (`schedules`) |
| 100 | `/root/projects/876/apps/docs/src/pages/reference/billing/subscription-notifications.md` | `BILL` | `openapi` | `apps/billing-api/contracts/v1/openapi.json` (`subscription-notifications`) |
| 101 | `/root/projects/876/apps/docs/src/pages/reference/communications/audit-events.md` | `COMM` | `openapi` | `apps/communications-api/contracts/v1/openapi.json` (`sending-safety`) |
| 102 | `/root/projects/876/apps/docs/src/pages/reference/communications/connections.md` | `COMM` | `openapi` | `apps/communications-api/contracts/v1/openapi.json` (`connections`) |
| 103 | `/root/projects/876/apps/docs/src/pages/reference/communications/deliveries.md` | `COMM` | `openapi` | `apps/communications-api/contracts/v1/openapi.json` (`deliveries`) |
| 104 | `/root/projects/876/apps/docs/src/pages/reference/communications/domains.md` | `COMM` | `openapi` | `apps/communications-api/contracts/v1/openapi.json` (`domains`) |
| 105 | `/root/projects/876/apps/docs/src/pages/reference/communications/metrics.md` | `COMM` | `openapi` (+ `typedoc` for `@876/communications/metrics`) | `apps/communications-api/contracts/v1/openapi.json`, `packages/communications/src/metrics` |
| 106 | `/root/projects/876/apps/docs/src/pages/reference/communications/owner-events.md` | `COMM` | `openapi` | `apps/communications-api/contracts/v1/openapi.json` (`owner-events`) |
| 107 | `/root/projects/876/apps/docs/src/pages/reference/communications/provider-accounts.md` | `COMM` | `openapi` | `apps/communications-api/contracts/v1/openapi.json` (`provider-accounts`) |
| 108 | `/root/projects/876/apps/docs/src/pages/reference/communications/senders.md` | `COMM` | `openapi` | `apps/communications-api/contracts/v1/openapi.json` (`senders`) |
| 109 | `/root/projects/876/apps/docs/src/pages/reference/communications/sending-state.md` | `COMM` | `openapi` | `apps/communications-api/contracts/v1/openapi.json` (`sending-safety`) |
| 110 | `/root/projects/876/apps/docs/src/pages/reference/communications/service.md` | `COMM` | `openapi` | `apps/communications-api/contracts/v1/openapi.json` (`health`) |
| 111 | `/root/projects/876/apps/docs/src/pages/reference/communications/suppressions.md` | `COMM` | `openapi` | `apps/communications-api/contracts/v1/openapi.json` (`sending-safety`) |
| 112 | `/root/projects/876/apps/docs/src/pages/reference/communications/templates.md` | `COMM` | `openapi` | `apps/communications-api/contracts/v1/openapi.json` (`templates`) |
| 113 | `/root/projects/876/apps/docs/src/pages/reference/communications/usage.md` | `COMM` | `openapi` | `apps/communications-api/contracts/v1/openapi.json` (`sending-safety`) |
| 114 | `/root/projects/876/apps/docs/src/pages/reference/communications/webhooks.md` | `COMM` | `openapi` | `apps/communications-api/contracts/v1/openapi.json` (`webhooks`) |
| 115 | `/root/projects/876/apps/docs/src/pages/reference/index.md` | `COMM` | `openapi` (set index / continuous reference manifest) | `apps/communications-api/contracts/v1/openapi.json`, `apps/billing-api/contracts/v1/openapi.json` |

---

## 3. Non-migrated files (`obsolete` — 2 files; `history` — 20 files)

Per the Phase 7 brief and D06, `obsolete` and `history` files are **not** rewritten into Markdoc pages. They remain untouched by this worker and will be removed by the orchestrator during repo cleanup with git history preserved (and `history` decisions/plans recorded as Decision/Plan records).

### 3.1 `obsolete` files (2 files — do not migrate; delete)

| # | Legacy file | Project | Title / reason not migrated |
| --: | --- | --- | --- |
| 86 | `/root/projects/876/apps/docs/src/layouts/base-layout.astro` | `COMM` | BaseLayout Astro layout (standalone Astro docs site removed by D06) |
| 95 | `/root/projects/876/apps/docs/src/pages/index.astro` | `COMM` | 876 Docs index page (standalone Astro docs site removed by D06) |

### 3.2 `history` files (20 files — do not migrate; Decision / plan history)

| # | Legacy file | Project | Title |
| --: | --- | --- | --- |
| 120 | `/root/projects/876/docs/architecture/001-finance-workspaces-and-billing-entitlements.md` | `BILL` | ADR-001: Separate finance workspaces from Billing entitlements |
| 133 | `/root/projects/876/docs/architecture/013-billing-commercial-platform.md` | `BILL` | 013 — 876 Billing as the Financial + Commercial Data Plane |
| 147 | `/root/projects/876/docs/architecture/025-finance-and-commerce-product-lineup.md` | `BILL` | 025 — Finance and Commerce Product Lineup |
| 150 | `/root/projects/876/docs/architecture/028-unified-time-ownership-boundary.md` | `TIME` | 028 — Unified Time Ownership Boundary |
| 161 | `/root/projects/876/docs/billing-api-cutover.md` | `BILL` | Billing API Express cutover |
| 174 | `/root/projects/876/docs/crm-config-provisioning-implementation.md` | `CRM` | CRM Config Provisioning — Implementation & Handoff |
| 221 | `/root/projects/876/docs/delivery/crm-sdk/review.md` | `CRM` | CRM SDK boundaries and verification |
| 222 | `/root/projects/876/docs/delivery/invoice-sdk/01-consolidate-small-packages.md` | `INV` | Brief 01 — Fold small packages into their owners |
| 223 | `/root/projects/876/docs/delivery/invoice-sdk/02-merge-ui-packages.md` | `INV` | Brief 02 — Merge domain UI packages into `@876/ui` |
| 224 | `/root/projects/876/docs/delivery/invoice-sdk/03-invoice-package.md` | `INV` | Brief 03 — Create `@876/invoice` and switch Invoice and Console to it |
| 225 | `/root/projects/876/docs/delivery/invoice-sdk/04-invoice-react-lint.md` | `INV` | Brief 04 — Fix the four React lint errors in `@876/invoice/react` |
| 226 | `/root/projects/876/docs/delivery/invoice-sdk/2026-11-04-differential-review.md` | `INV` | Console and Invoice SDK differential review |
| 227 | `/root/projects/876/docs/delivery/invoice-sdk/attachment-feasibility.md` | `INV` | Persistent invoice-record attachments: NO-GO |
| 228 | `/root/projects/876/docs/delivery/invoice-sdk/consolidated-followup.md` | `INV` | Console + Invoice SDK follow-up: implementation report |
| 229 | `/root/projects/876/docs/delivery/invoice-sdk/plan.md` | `INV` | Invoice SDK and package consolidation |
| 256 | `/root/projects/876/docs/delivery/work-sdk/review.md` | `WORK` | Work SDK boundaries and verification |
| 267 | `/root/projects/876/docs/handoff/2026-09-01-billing-accounting-providers-tracker.md` | `BILL` | Billing Accounting Providers / Zoho Books — Detailed Implementation Plan + Live Progress |
| 269 | `/root/projects/876/docs/invoice-completion-audit.md` | `INV` | Invoice source and completion audit — 2026-10-23 |
| 275 | `/root/projects/876/docs/migrations/portfolio-split/crm-removal.md` | `CRM` | Standalone CRM frontend removal |
| 291 | `/root/projects/876/docs/plans/console-billing-integration.md` | `BILL` | Console ↔ Billing Integration |

---

## 4. Validation results

Validated with `validateMarkdoc` + `extractMarkdocLintSignals` from `sdk/src/docs-markdoc` via `pnpm --filter @876/projects exec tsx ../plans/ecosystem-docs-engine/staging/_validate-apps.mts` (temporary script deleted after final run). Checks verified:
1. Phase 5a Markdoc schema & allowlist validation (`validateMarkdoc`: **0 errors**).
2. Front matter completeness (`title`, `summary`, `layer`, `kind`, `sources`, `replaces`), valid `layer` matching directory, and valid `DOCS_UNIT_KINDS`.
3. Strict DW-08 check (no raw code paths, file extensions, or code-symbol calls in `title`, `summary`, or Guides/Reference reader prose / `{% callout %}` / `{% steps %}`) and DW-02 secret pattern check.
4. On-disk existence in `/root/projects/876` for every front-matter `sources` path and every `{% source path="..." /%}` tag.
5. 100% coverage of all **30/30** `rewrite` inventory files across `replaces:`.

| Page path (`plans/ecosystem-docs-engine/staging/...`) | Layer | Kind | `validateMarkdoc` | DW-08, DW-02 & source paths | Result |
| --- | --- | --- | --- | --- | --- |
| `BILL/guides/876-billing-overview.md` | `guides` | `overview` | 0 errors | 0 errors | PASS |
| `BILL/guides/payment-instruments.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `BILL/guides/payment-reminders.md` | `guides` | `feature` | 0 errors | 0 errors | PASS |
| `BILL/internals/billing-app-stats.md` | `internals` | `data-model` | 0 errors | 0 errors | PASS |
| `BILL/internals/billing-catalog-and-subscription-sync.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `BILL/internals/billing-customer-sync.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `BILL/internals/billing-lifecycle-trials-and-accounts.md` | `internals` | `workflow` | 0 errors | 0 errors | PASS |
| `BILL/internals/stripe-object-mapping.md` | `internals` | `data-model` | 0 errors | 0 errors | PASS |
| `BILL/operations/accounting-providers-zoho-books.md` | `operations` | `runbook` | 0 errors | 0 errors | PASS |
| `BILL/operations/billing-operations-and-jobs.md` | `operations` | `runbook` | 0 errors | 0 errors | PASS |
| `COMM/guides/connect-gmail-or-microsoft-365.md` | `guides` | `how-to` | 0 errors | 0 errors | PASS |
| `COMM/guides/delivery-statuses.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `COMM/guides/email-templates-and-placeholders.md` | `guides` | `feature` | 0 errors | 0 errors | PASS |
| `COMM/guides/from-reply-to-and-your-business-email.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `COMM/guides/verify-a-sending-domain.md` | `guides` | `how-to` | 0 errors | 0 errors | PASS |
| `COMM/guides/why-an-email-was-not-sent.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `COMM/internals/communications-delivery-platform.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `CRM/guides/how-876-crm-works.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `CRM/guides/service-workspace-and-support-integration.md` | `guides` | `how-to` | 0 errors | 0 errors | PASS |
| `CRM/internals/crm-service-and-auth-boundaries.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `DOC/guides/document-templates-and-branding.md` | `guides` | `feature` | 0 errors | 0 errors | PASS |
| `DOC/internals/documents-rendering-and-snapshots.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `INV/guides/876-invoice-overview.md` | `guides` | `overview` | 0 errors | 0 errors | PASS |
| `INV/guides/send-your-first-invoice-email.md` | `guides` | `quickstart` | 0 errors | 0 errors | PASS |
| `INV/internals/invoice-product-api-boundaries.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `INV/operations/testing-the-invoice-platform.md` | `operations` | `runbook` | 0 errors | 0 errors | PASS |
| `STOR/operations/storage-provider-and-r2-setup.md` | `operations` | `runbook` | 0 errors | 0 errors | PASS |
| `STOR/operations/storage-quotas-and-reconciliation.md` | `operations` | `runbook` | 0 errors | 0 errors | PASS |
| `TIME/guides/time-tracking-and-approvals.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `TIME/internals/time-service-and-billing-boundary.md` | `internals` | `data-model` | 0 errors | 0 errors | PASS |
| `WID/guides/shared-widgets-platform.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `WID/internals/widgets-service-and-contracts.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `WORK/guides/how-876-work-works.md` | `guides` | `concept` | 0 errors | 0 errors | PASS |
| `WORK/internals/work-service-architecture-and-models.md` | `internals` | `architecture` | 0 errors | 0 errors | PASS |
| `WORK/operations/work-service-runbook.md` | `operations` | `runbook` | 0 errors | 0 errors | PASS |

**Totals:** `35` pages staged (`BILL`: 10 · `COMM`: 7 · `INV`: 4 · `WORK`: 3 · `CRM`: 3 · `DOC`: 2 · `STOR`: 2 · `TIME`: 2 · `WID`: 2), **0 errors**, **30/30** `rewrite` files covered.

---

## 5. Pages and code findings needing a human decision

1. **Missing Core storage-entitlement producer and Console override UI (`STOR/operations/storage-quotas-and-reconciliation.md`):** `apps/storage-api` implements `POST /v1/admin/quotas/ensure`, `GET /v1/admin/quotas`, and `GET /v1/quotas/{subject_type}/{subject_id}`, but the legacy Python Core `organization_storage_settings` table, `storage_entitlement_outbox` worker, `reconcile_storage_entitlements.py` script, and Console `/storage/organizations/[orgId]` override UI are absent in the Express TypeScript `apps/api` and current `apps/console`. Decide whether to re-implement Core-driven quota overrides/outbox in Express `apps/api` or administer Storage quotas directly through Storage's admin API from Console.
2. **Missing scheduled Vercel cron for Storage reclamation sweep (`STOR/operations/storage-provider-and-r2-setup.md`, `STOR/operations/storage-quotas-and-reconciliation.md`):** Legacy Cloudflare Workers triggered `POST /internal/storage-sweep` daily at 03:17 UTC, whereas current `apps/storage-api/vercel.json` contains no `crons` entry. Decide how `/internal/storage-sweep` (requiring `storage.jobs.run`) will be scheduled on Vercel.
3. **Default local `COMMUNICATIONS_API_URL` port mismatch in `apps/billing-api/.env.example` (`BILL/operations/billing-operations-and-jobs.md`, `COMM/internals/communications-delivery-platform.md`):** `apps/billing-api/.env.example` sets `COMMUNICATIONS_API_URL=http://127.0.0.1:4040`, while `apps/communications-api/.env.example` defaults `PORT=4050` (noting `4040` belonged to frozen `@876/commerce-api`). Confirm and align the default dev port in `876`.
4. **Literal `SENTRY_DSN` values in `.env.example` files (`STOR/operations/storage-provider-and-r2-setup.md`, `BILL/operations/billing-operations-and-jobs.md`):** Both `apps/storage-api/.env.example` (which also keeps a stale `wrangler secret put` comment) and `apps/billing-api/.env.example` commit literal `SENTRY_DSN` URLs. Decide whether to replace them with blank placeholders.
5. **Missing `'invoice'` in `KNOWN_WIDGET_HOSTS` & stale doc link (`WID/internals/widgets-service-and-contracts.md`):** `packages/widgets/src/catalog.ts` includes `'invoice'` in `WidgetHost`, but `apps/widgets-api/src/lib/auth/service-key.ts` omits `'invoice'` from `KNOWN_WIDGET_HOSTS` (while still listing frozen `'couriers'` and `'billing'`). Also `scripts/check-widgets-env.mjs` prints `See docs/widgets.md#local-environment` on failure, which will break once repo docs are deleted.
6. **Stale frozen app slugs in CRM `SERVICE_APPS` allowlist (`CRM/internals/crm-service-and-auth-boundaries.md`):** `apps/crm-api/src/http/service-auth.ts` still allows `'876-couriers'` and `'876-commerce'` in `SERVICE_APPS`. Decide whether to prune frozen app slugs.
7. **Vercel project provisioning for Communications and Documents (`COMM/internals/communications-delivery-platform.md`, `DOC/internals/documents-rendering-and-snapshots.md`):** Per ADR-036 D18, `876-communications-api` and `876-documents-api` do not yet have Vercel projects provisioned on the `efesto1` team (while `apps/communications-api/vercel.json` is already in place). Confirm when those Vercel projects are created so deployment docs stay accurate.
8. **Accounting providers management UI after Books freeze (`BILL/operations/accounting-providers-zoho-books.md`):** `apps/billing-api/src/modules/accounting-providers/` and `@876/billing/admin` remain active, while the old `/settings/accounting-providers` UI lived in frozen `apps/books` and is intentionally excluded from `apps/invoice`. Decide whether Console will host operator accounting-provider UI or whether the Zoho Books integration remains API-only/parked.
