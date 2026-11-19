# Phase 7 Documentation Review Report — Group `apps` (`INV`, `BILL`, `COMM`, `DOC`, `STOR`, `WORK`, `TIME`, `WID`, `CRM`)

- **Reviewer scope:** All 35 staged Markdoc pages under `plans/ecosystem-docs-engine/staging/{INV,BILL,COMM,DOC,STOR,WORK,TIME,WID,CRM}/**` against `briefs/07-docs-migration-writer.md`, `research/docs-engine-spec.md` (§1, §3, §4.2), `research/inventory.md` (§2), and live source code in `/root/projects/876` and `/root/projects/876-projects` (`feature/ecosystem-docs-engine`).
- **Outcome:** **35/35 pages PASS** Phase 5a Markdoc validation (`validateMarkdoc`: **0 errors**), strict DW-02 / DW-06 / DW-08 / DW-11 / source-path / source-symbol checks (**0 errors, 0 warnings**), and **30/30** `rewrite` inventory files covered.
- **Edits applied:** **31 pages edited**, **4 pages verified clean with no changes needed**.

---

## 1. High-severity factual & security bugs caught against live code

Before the per-page ledger, these were the highest-impact factual discrepancies between staged pages and live `/root/projects/876` source code, all fixed directly in staging:

1. **PCI DSS / Card PAN vaulting contradiction (`BILL/guides/payment-instruments.md`, `BILL/internals/stripe-object-mapping.md`):** Both staged pages claimed `storage: 'vault'` could seal full card PANs when a processor lacks tokenization. Live `apps/billing-api/src/modules/payment-methods/payment-methods.service.ts` (lines 42–55) explicitly rejects full card numbers with `payment_method/card_number_not_accepted` (HTTP 400) to keep Billing out of PCI DSS scope, allows `storage: 'vault'` strictly for `BANK_ACCOUNT` (`PaymentCredentialType`: `BANK_ACCOUNT_NUMBER | PROVIDER_TOKEN`), and rejects any credential object (including `{ storage: 'none' }`) on `MANUAL` payment methods.
2. **Non-manual `PaymentIntent` confirmation error behavior (`BILL/guides/payment-instruments.md`):** Staged page claimed confirming a non-manual intent simply transitions to `processing`. Live `apps/billing-api/src/modules/payment-intents/payment-intents.service.ts` (lines 116–125) transitions to `PROCESSING` **and throws HTTP 503 (`payment/provider-unavailable`)**; manual confirmation requires an active payment mode and matching-currency deposit account (`422 payment-intent/manual-settlement-unavailable`) and records an unapplied `Payment` + `PaymentAttempt`.
3. **12 wrong canonical ID prefixes & unimplemented failure-code list (`BILL/internals/stripe-object-mapping.md`):** Staged page carried aspirational Stripe prefixes (`acct_`, `price_`, `sch_`, `il_`, `ii_`, `quote_`, `cbt_`, `tax_`, `pat_`, `coupon_`, `disc_`, `evt_` for provider events) instead of live `apps/billing-api/src/platform/ids.ts` (`ten_`, `prc_`, `ssch_`, `invl_`, `schg_`, `qt_`, `cled_`, `taxr_`/`taxa_`, `patm_`, `cpn_`, `sdisc_`, `ppevt_`), and listed 14 unimplemented `payment/*` decline codes plus `PaymentProviderAdapter` as active.
4. **Issued-document retention `purge=true` bypass bug (`STOR/operations/storage-provider-and-r2-setup.md`, `STOR/operations/storage-quotas-and-reconciliation.md`):** Both staged runbooks copied the legacy doc claim that `DELETE /v1/files/{id}?purge=true` with `storage.jobs.run` bypasses `issued_document` `retain_until`. Live `apps/storage-api/domains/files/router.py` (lines 91–100) and `tests/test_issued_document_archive.py` (lines 214–229) prove `purge=true` requires **both** `storage.platform.manage` and `storage.jobs.run` and lifts **only** `engagement_lifetime` holds; `issued_document` deletes still return `409 storage/file-retained` until `retain_until` passes.
5. **Non-existent `GET /api/v1/items?sourceAppId=` query filter (`BILL/internals/billing-lifecycle-trials-and-accounts.md`):** Staged page claimed callers pass `?sourceAppId=<id>` on `GET /api/v1/items`. Live `apps/billing-api/src/modules/catalog/catalog.schemas.ts` (`activeQuerySchema`) uses `z.strictObject({ active, q, limit })` (rejecting `sourceAppId`), and `catalog.controller.ts` scopes `sourceAppId` solely on `/api/v1/integrations/organizations/:organizationId/items` from the verified app credential.
6. **Four wrong route mount paths in Work Internals (`WORK/internals/work-service-architecture-and-models.md`):** Staged page listed `/v1/organizations/:organizationId/{calendar-subscriptions,sync-mappings,notification-outbox}` and omitted `/v1/internal/sync`. Live `apps/work-api/src/http/routes.ts` mounts `calendars/:calendarId/subscriptions`, `sync-connections/:connectionId/mappings`, `/v1/internal/notifications`, and `/v1/internal/sync`.
7. **Two non-existent HTTP `GET` handlers in Widgets (`WID/internals/widgets-service-and-contracts.md`):** Staged page listed `GET / PATCH / DELETE` on `/api/v1/notes/:id` and `/api/v1/admin/notes/:id`, and wrong `@876/widgets` subpath layout. Neither route exports `GET` (only `PATCH` and `DELETE`), and `service`/`operator` are top-level subpaths (`@876/widgets/service`, `@876/widgets/operator`), not under `src/server/`.
8. **Wrong Invoice email BFF routes & missing quickstart example (`INV/guides/send-your-first-invoice-email.md`):** Staged page claimed browser calls hit `/api/documents/*` forwarded to `document-deliveries/`. Live `packages/invoice/src/session/resources/documents.ts` calls `/api/{invoices,quotes,sales-receipts,credit-notes,payments}/:id/email` (and `customers.ts` calls `/api/customers/:id/statement/email`), handled by `apps/billing-api/src/modules/documents/document-email.service.ts`.
9. **Internal hostnames & machine-specific filesystem paths leaked into runbooks (`INV/operations/testing-the-invoice-platform.md`, `BILL/operations/billing-operations-and-jobs.md`):** Removed `/root/projects/876` and `hz-main` from reader/operator prose.
10. **Non-existent file paths & private symbol citations (`CRM/internals/crm-service-and-auth-boundaries.md`, `BILL/internals/billing-app-stats.md`, `INV/internals/invoice-product-api-boundaries.md`):** Fixed `apps/invoice/src/lib/clients/crm-support.ts` → `apps/invoice/src/lib/clients/crm-support/index.ts`, `apps/console/src/app/(app)/apps/[slug]/page.tsx` → `_data.ts`, and `proxyInvoiceResourceRequest` (private) → `createInvoiceResourceRoute` (exported).

---

## 2. Per-page review ledger (35 pages)

### `BILL` (10 pages)

| Staged page | Layer / Kind | Changes made & why |
| --- | --- | --- |
| `BILL/guides/876-billing-overview.md` | `guides` / `overview` | **Edited.** Aligned H2 headings to the `overview` template (`In plain words`, `What it does`, `Boundaries`); removed raw env-var names (`BILLING_*_ENABLED`) and Prisma model identifiers from reader prose (moved env names into `{% under-the-hood %}`); replaced time-relative phrasing (`today`) with timeless present tense. |
| `BILL/guides/payment-instruments.md` | `guides` / `concept` | **Edited.** Fixed critical PCI error (`storage: 'vault'` is `BANK_ACCOUNT` only; `CARD` PANs are rejected with `payment_method/card_number_not_accepted`; `MANUAL` omits `credential`); fixed non-manual confirm behavior (`PROCESSING` + `503 payment/provider-unavailable`) and manual confirm requirements (`422 payment-intent/manual-settlement-unavailable`, unapplied payment + attempt); nested `Payment intent lifecycle` as `###` under `## Definition` to match the `concept` formula; expanded `Relationships` operations to include `list`, `setDefault`, `detach`, and customer list; added service files to `sources`. |
| `BILL/guides/payment-reminders.md` | `guides` / `feature` | **Edited.** Split non-template `## Rules and error handling` into `## Rules` and `## When it fails` to match the §3.2 `feature` formula; replaced uppercase enum tokens (`OPEN`, `SENT`, `PARTIALLY_PAID`, `OVERDUE`) in reader prose with plain words. |
| `BILL/internals/billing-app-stats.md` | `internals` / `architecture` | **Edited.** Changed `kind` from `data-model` to `architecture` (multi-endpoint rollup + MRR math, not a single entity); fixed non-existent Console path `apps/console/src/app/(app)/apps/[slug]/page.tsx` → `_data.ts`; noted `buildPlanStats` groups subscriptions by their first item's plan; removed change-note phrasing (`legacy`). |
| `BILL/internals/billing-catalog-and-subscription-sync.md` | `internals` / `architecture` | **Edited.** Rewrote callout in timeless present tense (removed `legacy` and `have been removed` change narration). Verified all `/api/v1/admin/*/ensure` paths, `50`-row dispatch batch, `0 4 * * *` crons, and status/decimal guards against `commercial-sync.ts` and `apps/api/vercel.json`. |
| `BILL/internals/billing-customer-sync.md` | `internals` / `architecture` | **Edited.** Fixed backoff example sequence from `5s, 10s, 20s` to `10s, 20s, 40s` (`attempt_count` increments to `1` during claim before failure, so `5 * 2^1 = 10s` per `billing-customer-dispatch.repository.ts:62,112`); removed raw file path from H2 heading `## Admin and cron endpoints`. |
| `BILL/internals/billing-lifecycle-trials-and-accounts.md` | `internals` / `workflow` | **Edited.** Fixed false `GET /api/v1/items?sourceAppId=` claim (tenant `activeQuerySchema` is strict and omits `sourceAppId`; scoping occurs only on `/api/v1/integrations/organizations/:organizationId/items` via verified app credential); restructured to match the §3.3 #11 `workflow` formula (`State diagram and transitions`, `Statuses`, `Changes that are not allowed`, `Billing runs, customer ledger, and item scoping`, `Side effects`, `When something fails`, `Used by`, `Implementation and decisions`); tightened title to <= 65 chars (`How Billing subscriptions and customer accounts work`); updated `$0` rule source to `subscriptions/repositories/charges.ts`; removed `legacy Python` wording. |
| `BILL/internals/stripe-object-mapping.md` | `internals` / `architecture` | **Edited.** Changed `kind` from `data-model` to `architecture`; corrected 12 canonical ID prefixes against `apps/billing-api/src/platform/ids.ts` (`ten_`, `plan_`, `prc_`, `addon_`, `ssch_`, `schg_`, `invl_`, `qt_`, `sr_`, `patm_`, `cled_`, `cpn_`, `sdisc_`, `taxa_`, `taxr_`, `ppevt_`, `pref_`) and noted `SetupIntent`/`Mandate`/`Dispute` lack `entityPrefixes` entries; fixed Tier 2/Tier 3 PCI split (no card PANs stored or accepted); replaced unimplemented 14-code failure list and non-existent `PaymentProviderAdapter` with live payment instrument error codes; added `ids.ts` and `payment-methods.service.ts` to `sources`. |
| `BILL/operations/accounting-providers-zoho-books.md` | `operations` / `runbook` | **Edited.** Removed `legacy` and `previously` change-note words while keeping all verified Zoho OAuth, coalescing generation, `billing.jobs.run`, and preview-and-adopt rules intact. |
| `BILL/operations/billing-operations-and-jobs.md` | `operations` / `runbook` | **Edited.** Removed internal machine hostname `hz-main` from the development timer row (replaced with `local Linux host`). Verified all 7 handlers, `retryDelays`, `DISPATCH_BATCH_SIZE = 10`, `DISPATCH_LEASE_SECONDS = 900`, and Vercel cron config against live code. |

### `COMM` (7 pages)

| Staged page | Layer / Kind | Changes made & why |
| --- | --- | --- |
| `COMM/guides/connect-gmail-or-microsoft-365.md` | `guides` / `how-to` | **Edited.** Added explicit SMTP relay rate-limit line (`connections.limits.ts:37`: no built-in per-minute limit, honors only organization-configured `dailySendLimit`); distinguished `communications/transport-not-supported` (disabled deployment flag) from `communications/transport-disabled` (inactive/unsendable connection) per `transports.resolver.ts:81-93`. |
| `COMM/guides/delivery-statuses.md` | `guides` / `concept` | **Verified clean (no edits).** Verified status labels, monotonic progression, `submission-unknown` non-retry rule, and Billing `provider-status.ts` rank map against code; follows `concept` formula cleanly. |
| `COMM/guides/email-templates-and-placeholders.md` | `guides` / `feature` | **Verified clean (no edits).** Verified all 24 categories, required/optional placeholders, sample strings (`packages/communications/src/placeholders.ts`), and `EMAIL_BODY_HTML_ALLOW_LIST` tags/attributes/schemes (`email-body-html.ts`) verbatim against code; follows `feature` formula cleanly. |
| `COMM/guides/from-reply-to-and-your-business-email.md` | `guides` / `concept` | **Verified clean (no edits).** Verified `senders.resolution.ts`, `senders.names.ts`, `senders.managed.ts`, `senders.reply-to.ts`, `MANAGED_FOOTER_SENT_USING` (`"Sent using 876 Invoice."`), and Core sending-profile 5m fresh / 24h stale caching against code; follows `concept` formula cleanly. |
| `COMM/guides/verify-a-sending-domain.md` | `guides` / `how-to` | **Verified clean (no edits).** Verified `domains.service.ts` record serialization, statuses, soft deletion, and `how-to` formula against code. |
| `COMM/guides/why-an-email-was-not-sent.md` | `guides` / `concept` | **Edited.** Removed time-relative word `previously` on line 72. Verified all pre-submission gate orderings (`deliveries.service.ts:290-320`), warm-up caps (`50`/`200`/`2000`), and breaker thresholds (`3`/`10`/`0.04%` at `500`/`2%` at `50`) against live code. |
| `COMM/internals/communications-delivery-platform.md` | `internals` / `architecture` | **Edited.** Removed raw file path from H2 heading `## Key environment variables`; corrected the `Org-owned provider account (org:<id>)` row to match `deliveries.service.ts:296-319` (still checked by global kill switch, org pause, and UTC warm-up cap; bypasses platform-wide suppressions and shared breaker). |

### `CRM` (3 pages)

| Staged page | Layer / Kind | Changes made & why |
| --- | --- | --- |
| `CRM/guides/how-876-crm-works.md` | `guides` / `concept` | **Edited.** Replaced camelCase/snake_case schema column names (`requesterUserId`, `requesterContactId`, `relatedResourceType`, `relatedResourceId`, `relatedResourceSnapshot`, `sourceApp`, `organization_id`) and raw object literal in Guides reader prose with plain Stripe-style descriptions. Verified enums and `Request` schema against `request.prisma`. |
| `CRM/guides/service-workspace-and-support-integration.md` | `guides` / `how-to` | **Edited.** Retitled to remove DW-06 banned word `service` (`Integrate CRM support and embedded workspaces into a host app`); tightened `summary` to present tense without `today`; replaced `requesterUserId` in reader prose with plain words; replaced `legacy` inside `{% under-the-hood %}`. |
| `CRM/internals/crm-service-and-auth-boundaries.md` | `internals` / `architecture` | **Edited.** Retitled to remove DW-06 banned words `service`/`routes` (`CRM architecture, data model, and scoped auth`); removed raw file path from H2 heading `## Mounted route map`; fixed broken path in `{% used-by %}` (`apps/invoice/src/lib/clients/crm-support.ts` → `apps/invoice/src/lib/clients/crm-support/index.ts`); removed change narration (`have been replaced`); clarified `DELETION_MODE` default vs `.env.example`. |

### `DOC` (2 pages)

| Staged page | Layer / Kind | Changes made & why |
| --- | --- | --- |
| `DOC/guides/document-templates-and-branding.md` | `guides` / `feature` | **Edited.** Clarified appearance choices (`system`, `light`, `dark` per `BRAND_APPEARANCES`); documented inactive-template precedence nuance (`pickTemplate` skips inactive customer preferences while preserving explicit/pinned selections); added missing code-enforced limits to `## Limits` (**25 templates per document type** per `document-templates.repository.ts:74` and **20 MB archive ceiling** per `document-archive.service.ts:15`). |
| `DOC/internals/documents-rendering-and-snapshots.md` | `internals` / `architecture` | **Edited.** Removed raw path from H2 heading `## Environment configuration`; replaced `legacy` with `older`; documented A4 orientation-fitted image annexure pages (`annexure-images.ts`), `20 MB` archive cache limit, and the remaining two tables in `document-template.prisma` (`billing_document_deliveries`, `billing_document_views`). |

### `INV` (4 pages)

| Staged page | Layer / Kind | Changes made & why |
| --- | --- | --- |
| `INV/guides/876-invoice-overview.md` | `guides` / `overview` | **Edited.** Aligned H2 headings to the `overview` template (`In plain words`, `What it does`, `What it depends on`, `Boundaries`); removed raw route paths (`/api/<resource>`, `/settings/*`, `/invoices`) from Guides reader prose while keeping full settings and capability coverage. |
| `INV/guides/send-your-first-invoice-email.md` | `guides` / `quickstart` | **Edited.** Fixed wrong `/api/documents/*` BFF route claim in `{% under-the-hood %}` to match `packages/invoice/src/session/resources/documents.ts` (`/api/{invoices,quotes,sales-receipts,credit-notes,payments}/:id/email` and `/api/customers/:id/statement/email`) and added `apps/billing-api/src/modules/documents/document-email.service.ts` to `sources`; added a verified TypeScript `prepareEmail` + `sendEmail` quickstart snippet matching `DocumentEmailComposition` and `DocumentEmailSendParams` (satisfies DW-10); replaced uppercase invoice status tokens in reader prose with plain words. |
| `INV/internals/invoice-product-api-boundaries.md` | `internals` / `architecture` | **Edited.** Fixed `{% source %}` symbol from private `proxyInvoiceResourceRequest` to exported `createInvoiceResourceRoute`; documented `readPaths` policy support (`resource-manifest.ts:185`, e.g., read-only `POST` report runs under `reports:read`). Verified all 73 API dirs and 13 bounded client folders on disk. |
| `INV/operations/testing-the-invoice-platform.md` | `operations` / `runbook` | **Edited.** Removed machine-specific absolute filesystem path `/root/projects/876` from prose (replaced with `the 876 monorepo`). Verified all `package.json` scripts (`check`, `check:*`, `test:smoke`, `test:ui`, `boundaries`). |

### `STOR` (2 pages)

| Staged page | Layer / Kind | Changes made & why |
| --- | --- | --- |
| `STOR/operations/storage-provider-and-r2-setup.md` | `operations` / `runbook` | **Edited.** Split `POST /internal/storage-sweep` (`storage.jobs.run`) from `DELETE /v1/files/{id}?purge=true` (`storage.platform.manage` + `storage.jobs.run`, `engagement_lifetime` bypass only) per `apps/storage-api/domains/files/router.py:91-100`; added `domains/files/router.py` to `sources`. |
| `STOR/operations/storage-quotas-and-reconciliation.md` | `operations` / `runbook` | **Edited.** Fixed critical factual bug on `issued_document` retention (`retain_until` blocks **all** per-file deletes including `purge=true` with `storage.jobs.run` until `retain_until` elapses, verified in `router.py:95-100` and `test_issued_document_archive.py:214-229`); shortened title from 66 to 58 chars (`<= 65` DW-06); removed `legacy` phrasing in callout; added `domains/files/router.py` to `sources`. |

### `TIME` (2 pages)

| Staged page | Layer / Kind | Changes made & why |
| --- | --- | --- |
| `TIME/guides/time-tracking-and-approvals.md` | `guides` / `concept` | **Edited.** Replaced camelCase code field names (`shareNotes`, `effectiveFrom`, `includeExpenses`) and time-relative heading (`Current limitations` → `Limitations`) in Guides reader prose with plain Stripe-style words. Verified pricing math (`projects.pricing.ts`) and approval invariants (`time.service.ts`). |
| `TIME/internals/time-service-and-billing-boundary.md` | `internals` / `architecture` | **Edited.** Changed `kind` from `data-model` to `architecture` (multi-table service + state machine + auth + Billing boundary); retitled to remove DW-06 banned word `service` (`876 Time data models, authentication, and Billing boundary`); expanded `TimeEntry.source` enum to all 6 live values in `packages/time/src/types.ts` (`manual`, `timer`, `weekly-timesheet`, `import`, `api`, `integration`); added `BillingClientApproval` recall transition (`SUBMITTED -> DRAFT` resetting `customerApprovalStatus` to `NOT_REQUIRED`, per `client-approvals.service.ts:279-292`); removed raw path from H2 heading `## Deployment and environment`; removed `currently` and `legacy`; added `packages/time/src/types.ts` to `sources`. |

### `WID` (2 pages)

| Staged page | Layer / Kind | Changes made & why |
| --- | --- | --- |
| `WID/guides/shared-widgets-platform.md` | `guides` / `concept` | **Edited.** Clarified that dock panel resolvers filter `surface === 'panel'` while `secondary-rail` widgets (876 Chat) evaluate the same layered flags independently (`packages/widgets/src/catalog.ts:271-300`); replaced `legacy underscore keys` with `underscore-delimited feature keys`. |
| `WID/internals/widgets-service-and-contracts.md` | `internals` / `architecture` | **Edited.** Removed non-existent `GET` methods from `/api/v1/notes/:id` and `/api/v1/admin/notes/:id` (only `PATCH` and `DELETE` exist); named the `x-876-widget-host` header explicitly (`service-key.ts:69`); fixed `@876/widgets` subpath export layout (`src/service.ts`, `src/operator.ts`, `src/server/`, `src/react/`, `src/notepad/` per `packages/widgets/package.json`); retitled to remove DW-06 banned word `service` (`876 Widgets architecture, authentication, and data models`); removed `currently`. |

### `WORK` (3 pages)

| Staged page | Layer / Kind | Changes made & why |
| --- | --- | --- |
| `WORK/guides/how-876-work-works.md` | `guides` / `concept` | **Edited.** Replaced DW-05 soft-pattern word `follow-up` with `action item` and replaced camelCase field names (`startAt`, `endAt`, `timeZone`, `startDate`, `endDate`, `uid`) in Guides reader prose with plain words. |
| `WORK/internals/work-service-architecture-and-models.md` | `internals` / `architecture` | **Edited.** Fixed 4 route inaccuracies against `apps/work-api/src/http/routes.ts` (`calendars/:calendarId/subscriptions`, `sync-connections/:connectionId/mappings`, `/v1/internal/notifications`, and `/v1/internal/sync`); refined Integration and Session auth descriptions to reflect `authorizeWorkScope` pre-check in `guards.ts:124-188`; removed raw path from H2 heading `## Mounted route groups`; retitled to remove DW-06 banned word `service` and satisfy `<= 65` chars (`876 Work architecture, authentication tiers, and sync providers`); removed `legacy` and `currently`. |
| `WORK/operations/work-service-runbook.md` | `operations` / `runbook` | **Edited.** Added scheduler HTTP endpoints (`/v1/internal/notifications`, `/v1/internal/sync`) alongside the CLI worker scripts (`notifications:run`, `sync:run`); replaced `legacy CRM` with `pre-cutover CRM`. |

---

## 3. Coverage gaps & inventory reconciliation

- **`rewrite` files (30/30 covered — 0 gaps):** Every single one of the 30 `rewrite` rows in `research/inventory.md` §2 for `INV` (4), `BILL` (10), `COMM` (7), `DOC` (1), `STOR` (2), `WORK` (2), `TIME` (1), `WID` (1), and `CRM` (2) is covered in `replaces:` front matter across the 35 staged pages.
- **`generated` files (20 files — properly excluded):** All 5 `BILL` and 15 `COMM` static OpenAPI/reference pages under `apps/docs/src/pages/reference/` remain unstaged because Phase 6 `openapi` (and `typedoc` for `@876/communications/metrics`) covers them.
- **`history` (20 files) and `obsolete` (2 files) — properly excluded:** None migrated into staging.
- **Residual code-level drift (for human follow-up, not a staging coverage gap):** The 8 codebase items flagged in `reports/07-apps-report.md` §5 remain true in `/root/projects/876` (missing Express Core storage-entitlement producer/UI, missing Vercel cron entry in `apps/storage-api/vercel.json`, `COMMUNICATIONS_API_URL` port `4040` vs `4050` mismatch in `apps/billing-api/.env.example`, literal `SENTRY_DSN` values in `.env.example` files, missing `'invoice'` in `KNOWN_WIDGET_HOSTS` in `apps/widgets-api/src/lib/auth/service-key.ts`, stale frozen app slugs in `apps/crm-api/src/http/service-auth.ts`, `876-communications-api` / `876-documents-api` Vercel project provisioning, and post-Books accounting-provider UI decision). In addition, review found that `SetupIntent`, `Mandate`, and `Dispute` tables exist in `apps/billing-api/prisma/schema/` without `entityPrefixes` entries in `apps/billing-api/src/platform/ids.ts`.

---

## 4. Phase 5a validation results

Validated every page with a temporary script `plans/ecosystem-docs-engine/staging/_validate-apps-review.mts` run via:

```bash
pnpm --filter @876/projects exec tsx ../plans/ecosystem-docs-engine/staging/_validate-apps-review.mts
```

and deleted immediately after the final green pass (`rm -f plans/ecosystem-docs-engine/staging/_validate-apps-review.mts`).

Checks enforced on every page:
1. **Phase 5a Markdoc schema & allowlist (`validateMarkdoc`):** 0 errors across all 35 pages.
2. **Front matter completeness & layer/kind match:** `title`, `summary`, `layer` matching directory, valid `DOCS_UNIT_KINDS`, `sources`, `replaces`.
3. **Code provenance verification:** Every path in front-matter `sources` and every `{% source path="..." symbol="..." /%}` verified to exist on disk, and every named `symbol` verified present inside its target source file.
4. **DW-02 (secrets), DW-06 (title length `<= 65` & no banned words on non-maintainer kinds), DW-08 (no raw paths/symbols in `title`, `summary`, Guides/Reference reader prose/`{% callout %}`/`{% steps %}`, or H2 headings), DW-11 (Guide template headings), and no internal hostnames or absolute local paths:** 0 errors, 0 warnings.
5. **Inventory coverage:** 30/30 `rewrite` files covered.

| Staged page (`plans/ecosystem-docs-engine/staging/...`) | Layer | Kind | `validateMarkdoc` | Review lint & provenance | Status |
| --- | --- | --- | --- | --- | --- |
| `BILL/guides/876-billing-overview.md` | `guides` | `overview` | 0 errors | 0 errors, 0 warnings | PASS |
| `BILL/guides/payment-instruments.md` | `guides` | `concept` | 0 errors | 0 errors, 0 warnings | PASS |
| `BILL/guides/payment-reminders.md` | `guides` | `feature` | 0 errors | 0 errors, 0 warnings | PASS |
| `BILL/internals/billing-app-stats.md` | `internals` | `architecture` | 0 errors | 0 errors, 0 warnings | PASS |
| `BILL/internals/billing-catalog-and-subscription-sync.md` | `internals` | `architecture` | 0 errors | 0 errors, 0 warnings | PASS |
| `BILL/internals/billing-customer-sync.md` | `internals` | `architecture` | 0 errors | 0 errors, 0 warnings | PASS |
| `BILL/internals/billing-lifecycle-trials-and-accounts.md` | `internals` | `workflow` | 0 errors | 0 errors, 0 warnings | PASS |
| `BILL/internals/stripe-object-mapping.md` | `internals` | `architecture` | 0 errors | 0 errors, 0 warnings | PASS |
| `BILL/operations/accounting-providers-zoho-books.md` | `operations` | `runbook` | 0 errors | 0 errors, 0 warnings | PASS |
| `BILL/operations/billing-operations-and-jobs.md` | `operations` | `runbook` | 0 errors | 0 errors, 0 warnings | PASS |
| `COMM/guides/connect-gmail-or-microsoft-365.md` | `guides` | `how-to` | 0 errors | 0 errors, 0 warnings | PASS |
| `COMM/guides/delivery-statuses.md` | `guides` | `concept` | 0 errors | 0 errors, 0 warnings | PASS |
| `COMM/guides/email-templates-and-placeholders.md` | `guides` | `feature` | 0 errors | 0 errors, 0 warnings | PASS |
| `COMM/guides/from-reply-to-and-your-business-email.md` | `guides` | `concept` | 0 errors | 0 errors, 0 warnings | PASS |
| `COMM/guides/verify-a-sending-domain.md` | `guides` | `how-to` | 0 errors | 0 errors, 0 warnings | PASS |
| `COMM/guides/why-an-email-was-not-sent.md` | `guides` | `concept` | 0 errors | 0 errors, 0 warnings | PASS |
| `COMM/internals/communications-delivery-platform.md` | `internals` | `architecture` | 0 errors | 0 errors, 0 warnings | PASS |
| `CRM/guides/how-876-crm-works.md` | `guides` | `concept` | 0 errors | 0 errors, 0 warnings | PASS |
| `CRM/guides/service-workspace-and-support-integration.md` | `guides` | `how-to` | 0 errors | 0 errors, 0 warnings | PASS |
| `CRM/internals/crm-service-and-auth-boundaries.md` | `internals` | `architecture` | 0 errors | 0 errors, 0 warnings | PASS |
| `DOC/guides/document-templates-and-branding.md` | `guides` | `feature` | 0 errors | 0 errors, 0 warnings | PASS |
| `DOC/internals/documents-rendering-and-snapshots.md` | `internals` | `architecture` | 0 errors | 0 errors, 0 warnings | PASS |
| `INV/guides/876-invoice-overview.md` | `guides` | `overview` | 0 errors | 0 errors, 0 warnings | PASS |
| `INV/guides/send-your-first-invoice-email.md` | `guides` | `quickstart` | 0 errors | 0 errors, 0 warnings | PASS |
| `INV/internals/invoice-product-api-boundaries.md` | `internals` | `architecture` | 0 errors | 0 errors, 0 warnings | PASS |
| `INV/operations/testing-the-invoice-platform.md` | `operations` | `runbook` | 0 errors | 0 errors, 0 warnings | PASS |
| `STOR/operations/storage-provider-and-r2-setup.md` | `operations` | `runbook` | 0 errors | 0 errors, 0 warnings | PASS |
| `STOR/operations/storage-quotas-and-reconciliation.md` | `operations` | `runbook` | 0 errors | 0 errors, 0 warnings | PASS |
| `TIME/guides/time-tracking-and-approvals.md` | `guides` | `concept` | 0 errors | 0 errors, 0 warnings | PASS |
| `TIME/internals/time-service-and-billing-boundary.md` | `internals` | `architecture` | 0 errors | 0 errors, 0 warnings | PASS |
| `WID/guides/shared-widgets-platform.md` | `guides` | `concept` | 0 errors | 0 errors, 0 warnings | PASS |
| `WID/internals/widgets-service-and-contracts.md` | `internals` | `architecture` | 0 errors | 0 errors, 0 warnings | PASS |
| `WORK/guides/how-876-work-works.md` | `guides` | `concept` | 0 errors | 0 errors, 0 warnings | PASS |
| `WORK/internals/work-service-architecture-and-models.md` | `internals` | `architecture` | 0 errors | 0 errors, 0 warnings | PASS |
| `WORK/operations/work-service-runbook.md` | `operations` | `runbook` | 0 errors | 0 errors, 0 warnings | PASS |

**Totals:** `35/35` pages PASS · `0` Markdoc errors · `0` hard errors · `0` warnings · `30/30` `rewrite` files covered.
