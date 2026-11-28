# Phase 9, Step 2: Review the Split and Finish the Ten Priority Resources — Report

- **Brief**: `phase-9-step-2-review-the-split-then-finish-the-e7b2314075` (`impbrf_30706103cf8f4dcf8e77c8e7b2314075`)
- **Session**: `agex_6d73d4c55d6642a2933a01039b22ad0a`
- **Repository / Branch**: `/root/projects/876` on `feature/contract-words` at `e89dc3fd1` (no commits, pushes, branch switches, stashes, or resets; `/root/backups/876-invoice-fixes-split.patch` untouched)
- **Status**: **Final — Complete**

## Verdict on the Split

**PASS (after fixes): Code/test separation passed outright (zero runtime Invoice fixes left in the working tree; zero tests deleted, skipped, or loosened; `/root/backups/876-invoice-fixes-split.patch` untouched and still passes `git apply --check`). Wording and boundary review uncovered 6 Blockers (B1–B6), 7 Should-fix items (S1–S7), 1 Nit (N1), and 2 branch-introduced `depcruise` module-boundary violations — all fixed and verified.**

- All 130 initial working-tree entries from Step 1 were audited against `e89dc3fd1`, `main` (`0c6764bc2`), and `/root/backups/876-invoice-fixes-split.patch` (61 files).
- Zero runtime Invoice defect fixes (INV-218, INV-219, INV-220, INV-221, INV-222) remained in the working tree. The non-wording changes kept in the working tree are strictly Phase 9 contract work:
  - Restoring `z.object` on 4 schemas (`packages/billing/src/customer-import.ts` and `packages/billing/src/types/customer.schema.ts`) that `c582cd0c1` on this branch had accidentally tightened from `0c6764bc2`'s `z.object` to `z.strictObject`.
  - Adding already-live `PENDING_APPROVAL` to `InvoiceDetailSchema.status` in `packages/billing/src/types/invoice.schema.ts` (already present in `packages/billing/src/types/invoice.ts` and emitted by `billing-api` on `e89dc3fd1`).
  - Replacing opaque `.passthrough()` OpenAPI response stubs with full response schemas (`apps/billing-api/src/modules/catalog/catalog-resources.schemas.ts`, `apps/billing-api/src/modules/documents/schemas/document-responses.ts`) — never validated at runtime by Express (`validate(spec.request)` validates requests only).
  - Syncing `packages/projects-hosted/src/providers/billing/` wire names (`addon_association_batch`, `price_resolution`, `staleUnpublishedEvents`) with the live names already updated in `packages/billing` by `e89dc3fd1` after dropping the frozen contract.
- Zero tests were deleted, skipped, or loosened. Removing the `INTENTIONAL_ADDITIONS` allowlist test in `apps/billing-api/src/test/openapi-contract.test.ts` corresponded to deleting the frozen-contract allowlist itself (strictly tightening the check); `contract-examples.test.ts` expanded from 2 to all 10 priority resources plus field-level JSON Schema validation and loophole unit tests; the 4 `apps/invoice` contract tests moved from substring regex matching to structured JSON Schema assertions against `contracts/v1/openapi.json`.
- Because no runtime Invoice fixes needed moving, `/root/backups/876-invoice-fixes-split.patch` was not modified and still applies cleanly with `git apply --check /root/backups/876-invoice-fixes-split.patch` (exit `0`) even after regenerating `apps/billing-api/contracts/v1/openapi.json`.

## 1. Review Findings and Fixes

38 field and operation descriptions were spot-checked across all 10 priority resources (`customers`, `contacts`, `items`, `quotes`, `invoices`, `recurring-invoices`, `payments`, `credit-notes`, `expenses`, `taxes`) directly against their Express routes, controllers, services, workflows, and repositories. Every finding below has been fixed and verified.

### Blockers (all 6 fixed + 1 boundary regression fixed)

- **B1 (`apps/billing-api/src/modules/documents/credit-notes.docs.ts:295`, `apps/billing-api/src/modules/documents/schemas/document-responses.ts:35`)** — `POST /credit-notes/{creditNoteId}/void` 409 `when` claimed unissued `DRAFT` or `PENDING_APPROVAL` credit notes are rejected with 409 (INV-218 behavior parked in the split patch). Actual code (`apps/billing-api/src/modules/documents/repositories/credit-notes/void.ts:42-57,128-129`) does not check `DRAFT`/`PENDING_APPROVAL`; it returns 409 only for `VOID`, `refunds.length > 0`, closed accounting periods, or retryable transaction conflicts. Likewise `document-responses.ts:35` described `VOID` as `"Canceled after issue..."`.
  - **Fix applied**: Updated `credit-notes.docs.ts` and `document-responses.ts` to match live `void.ts` behavior on `feature/contract-words`.
- **B2 (`packages/billing/src/types/invoice.schema.ts:36-37,107,118,189`, `apps/billing-api/src/modules/documents/schemas/invoice-preference.ts:14-15,29,68,73`)** — `FIXED` late-fee enum descriptions, `lateFeeAmount`, and `LateFeeRun.skipped` claimed `FIXED` late fees apply only to base-currency overdue invoices and skip foreign-currency invoices (INV-220 behavior parked in the split patch). Actual code (`apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.ts:34-40,62-100,234-242`) does not filter or skip by currency; `skipped` increments only when the calculated fee is `<= 0`, the invoice changed during the transaction, or a unique-constraint race occurs.
  - **Fix applied**: Updated both files to describe actual current `late-fee.ts` behavior without touching context lines needed by `/root/backups/876-invoice-fixes-split.patch`.
- **B3 (`apps/billing-api/src/modules/document-rendering/document-rendering.routes.ts:486-490`)** — `POST /public/documents/{token}/accept` and `POST /public/documents/{token}/decline` claimed `idempotency.supported: true` ("Repeating the same terminal decision replays cleanly once already recorded."). Actual code (`apps/billing-api/src/modules/documents/documents.service.ts:521-536`) throws `409 billing/quote-invalid-state` whenever `quote.status !== 'SENT'` before calling `transitionQuote`, so repeating accept/decline returns 409.
  - **Fix applied**: Set `idempotency.supported: false` and described the 409 conflict on repeat submissions accurately.
- **B4 (`apps/billing-api/src/modules/catalog/catalog.schemas.ts:406-410`, `apps/billing-api/src/modules/catalog/catalog.docs.ts:1205`, `apps/billing-api/src/http/openapi/__tests__/contract-invariance.test.ts:34`)** — `PriceResolution` (`POST /price-lists/{priceListId}/resolve`) documented `price_list_id: string | null`. Actual code (`apps/billing-api/src/modules/catalog/repositories/price-lists/resolve.ts:36,41-51,56,69` + `catalog.service.ts:458`) returns `{ object: 'price_resolution', currency, amount, priceList }` where `priceList` is the serialized `PriceList` object (with `entries`) or `null` — `price_list_id` is never returned by the API.
  - **Fix applied**: Replaced `price_list_id` with `priceList: docField(CatalogPriceListResourceSchema.nullable(), ...)` in `catalog.schemas.ts`, updated `priceListsResolve.responseExample` in `catalog.docs.ts` to `priceList: null`, and updated the schema comment in `contract-invariance.test.ts`.
  - **Follow-up code note (left untouched)**: `packages/billing` SDK's `ResolvedPriceSchema` has a pre-existing `price_list_id` field mismatch against the live API response (`priceList`); left untouched as runtime SDK code is outside Phase 9 contract-words scope.
- **B5 (`apps/billing-api/src/modules/documents/document-email.docs.ts:315-323`)** — `POST /invoices/bulk/mark-sent` claimed it marks and finalizes eligible `DRAFT` invoices (posting receivable ledger entries) and skips already-`SENT` invoices with reason `already-sent`. Actual code (`apps/billing-api/src/modules/documents/document-delivery-actions.ts:134-168` -> `sendInvoiceWorkflow` in `send-invoice.ts:20-26`) rejects `DRAFT` invoices as `skipped` (`reason: 'not-sendable'`), never posts receivable ledger entries, and succeeds (recording another `marked-sent` delivery row) on already-`SENT` invoices (`skipReason` only emits `not-found`, `not-sendable`, or `failed`).
  - **Fix applied**: Rewrote `invoiceBulkMarkSent` description, sideEffects, and idempotency to match `document-delivery-actions.ts` and `send-invoice.ts`.
- **B6 (`apps/billing-api/src/modules/documents/document-email.docs.ts:416-422,452-457`)** — `POST /invoices/{invoiceId}/mark-sent` claimed it posts receivable ledger entries when transitioning from `DRAFT` and returns `409` on an already-sent invoice; `POST /quotes/{quoteId}/mark-sent` claimed repeating on an already-sent quote returns `409`. Actual code (`send-invoice.ts:20-26`, `quote-lifecycle.ts:46-52`, `document-delivery-actions.ts:68-112`) rejects `DRAFT` invoices with `409` (only finalized sendable statuses succeed), allows repeating on already-`SENT` invoices and quotes (recording a fresh `marked-sent` delivery row while preserving first `sentAt`), and supports `Idempotency-Key` command replay.
  - **Fix applied**: Rewrote `invoiceMarkSent` and `quoteMarkSent` descriptions, errors, sideEffects, and idempotency (`supported: true, header: 'Idempotency-Key'`).
- **B7 — Module-boundary regression (`apps/billing-api/src/modules/reporting/reporting.routes.ts:7-8`)** — Commit `e89dc3fd1` imported `@/modules/catalog/catalog.docs` and `@/modules/catalog/catalog-integration.docs` directly inside `reporting.routes.ts`, increasing `@876/billing-api` `depcruise` (`boundaries`) violations from the 158 baseline to **160** (+2 `module-boundary` errors).
  - **Fix applied**: Created `apps/billing-api/src/modules/reporting/reporting.docs.ts` holding `reportingDocs.itemSalesSummary` and `reportingIntegrationDocs.itemSalesSummary`, switched `reporting.routes.ts` to `./reporting.docs`, and removed the dead `itemSalesSummary` entries from `catalog.docs.ts` and `catalog-integration.docs.ts`. `@876/billing-api boundaries` returned to the exact **158** baseline (0 growth) with byte-for-byte identical OpenAPI output.

### Should Fix (all 7 fixed)

- **S1 (`apps/billing-api/src/modules/document-rendering/document-rendering.routes.ts:426-427`)** — `GET /public/documents/{token}/pdf` claimed `sideEffects: 'Records a customer document view event on the document timeline.'`. Actual code (`document-share-links.controller.ts:127-137`) does not record views on PDF downloads; only `presentation` (line 149) records a view event.
  - **Fix applied**: Updated `sideEffects` to read-only.
- **S2 (`apps/billing-api/src/modules/documents/quotes.docs.ts:341-366`)** — `PATCH /quotes/{quoteId}` (and integration twin) claimed only `DRAFT` quotes can be edited and omitted converted-quote rejection. Actual code (`apps/billing-api/src/modules/documents/repositories/quotes/update.ts:53-97`) also permits editing header fields (`expiresAt`, `notes`, `terms`, `billingProjectId`) on unconverted `ACCEPTED` quotes when `allow-editing-accepted` is enabled, rejects quotes converted to an invoice (`_count.invoices > 0`), and restricts `billingStages`, `issueAt`, and `exchangeRateOverride` to unconverted `DRAFT` quotes.
  - **Fix applied**: Updated both `update` and `integrationUpdate` descriptions and 409 error conditions.
- **S3 (`apps/billing-api/src/modules/expenses/expenses.docs.ts:561,571,604,614,658,668`)** — `POST /expenses/{expenseId}/post`, `POST /expenses/{expenseId}/void`, and `GET /expenses/{expenseId}/journal` omitted the accounting permissions (`accounting:post` for `post`/`void`; `accounting:read` for `journal`) enforced in `expense-posting.service.ts:37-57` via `expenses.controller.ts:99-118`.
  - **Fix applied**: Documented `accounting:post` / `accounting:read` in `authDescription` and `403` `when` for all three operations.
- **S4 (`apps/billing-api/src/modules/regional-settings/regional-settings.routes.ts:70`)** — `POST /documents/draft-seller-address` `sideEffects` mentioned only open draft invoices and quotes; actual code (`regional-settings.repository.ts:99-123`) also updates open draft **credit notes**.
  - **Fix applied**: Added credit notes to `sideEffects`.
- **S5 (`apps/billing-api/src/modules/document-rendering/document-share-links.schemas.ts:22`, `apps/billing-api/src/modules/document-rendering/document-rendering.routes.ts:340-341`)** — `expiresAt` claimed "defaults to workspace link lifetime", whereas `document-share-links.service.ts:20-21,62-63` uses a fixed 30-day default and 180-day maximum; `POST /documents/{documentType}/{resourceId}/share-links` `sideEffects` omitted that sharing a `DRAFT` quote automatically issues it (`SENT`) and freezes its snapshot (`document-share-links.service.ts:75-86`).
  - **Fix applied**: Updated `expiresAt` description (30-day default / 180-day max) and `share-links` `sideEffects`.
- **S6 (`apps/billing-api/src/modules/customers/customers.docs.ts:697`)** — `DELETE /customers/{customerId}/contacts/{contactId}` `sideEffects` omitted that deleting the primary contact automatically promotes the oldest remaining contact to `isPrimary: true` and emits `billing.customer.contact_removed` (`customers.repository.ts:248-264`).
  - **Fix applied**: Documented primary-contact promotion and `billing.customer.contact_removed` event in `sideEffects`.
- **S7 (`apps/billing-api/src/modules/tax/tax.docs.ts:99,146`, `apps/billing-api/src/modules/document-rendering/document-rendering.routes.ts:62,143`, `apps/billing-api/src/modules/catalog/catalog.docs.ts:93,125`, `apps/billing-api/src/modules/catalog/catalog-integration.docs.ts:103,135`)** — Validation errors were documented as HTTP `400 VALIDATION_ERROR`, whereas `apps/billing-api/src/http/errors.ts:28-30` and `tax.service.ts:161-166` return HTTP `422 validation/invalid-request`.
  - **Fix applied**: Updated all validation error entries in those files to `422 validation/invalid-request`.

### Nits (fixed)

- **N1 (`apps/invoice/src/app/api/items/[[...path]]/route.test.ts:705`)** — Step 1 dropped the explicit `.not.toBe('stock_level')` assertion on `variantData` while keeping it on `itemData` at line 688.
  - **Fix applied**: Restored `expect(variantData.properties.object.const).not.toBe('stock_level')` for parity with `itemData`.

## 2. TypeScript Errors Fixed in `@876/billing-api` (All 8 Fixed)

All 8 errors reported in Step 1 report §4 are fixed; `pnpm --filter @876/billing-api typecheck` now exits `0`.

| # | File & Line | Error | Fix Applied |
| ---: | --- | --- | --- |
| 1 | `apps/billing-api/scripts/compare_contract_structure.ts:338` | `TS5097`: `.ts` extension in `import('../src/application.ts')` | Changed to `import('../src/application')`. |
| 2 | `apps/billing-api/scripts/compare_contract_structure.ts:339` | `TS5097`: `.ts` extension in `import('../src/http/openapi/registry.ts')` | Changed to `import('../src/http/openapi/registry')`. |
| 3 | `apps/billing-api/src/modules/catalog/schemas/currency.ts:20` | `TS2314`: Generic `DocFieldOptions` requires 1 type argument | Typed parameter as `DocFieldOptions<typeof minorAmountSchema>`. |
| 4 | `packages/billing/src/types/index.ts:149` (consumed by `apps/billing-api/src/modules/customers/customers-export.ts:3`) | `TS2724`: `@876/billing` did not export type `CustomerExportQuery` | Exported `type { CustomerExportQuery }` from `packages/billing/src/types/index.ts` (re-exported by `packages/billing/src/index.ts`). |
| 5 | `apps/billing-api/src/modules/document-templates/document-templates.schemas.ts:170` | `TS2345`: `docField(documentTemplateTypeSchema, ...)` missing `enumDescriptions` | Exported `DOCUMENT_TEMPLATE_TYPE_DESCRIPTIONS` from `packages/core/src/lib/document-templates/schema.ts` and passed it to `docField`. |
| 6 | `apps/billing-api/src/modules/document-templates/document-templates.schemas.ts:195` | `TS2345`: `docField(documentTemplateLayoutKeySchema, ...)` missing `enumDescriptions` | Exported `DOCUMENT_TEMPLATE_LAYOUT_DESCRIPTIONS` from `packages/core/src/lib/document-templates/schema.ts` and passed it to `docField`. |
| 7 | `apps/billing-api/src/modules/documents/schemas/sales-order.ts:128` | `TS2345`: `docField(TaxBehaviorSchema.optional(), ...)` missing `enumDescriptions` | Exported `TAX_BEHAVIOR_ENUM_DESCRIPTIONS` from `apps/billing-api/src/modules/documents/schemas/invoice-preference.ts` and passed it to `docField`. |
| 8 | `apps/billing-api/src/modules/documents/schemas/sales-receipt.ts:155` | `TS2345`: `docField(TaxBehaviorSchema.optional(), ...)` missing `enumDescriptions` | Imported and passed `TAX_BEHAVIOR_ENUM_DESCRIPTIONS` from `./invoice-preference`. |

## 3. Ten Priority Resources Coverage Table

Observed from `pnpm --filter @876/billing-api check:contract-words` after final edits (0 placeholder summaries, 0 anonymous `__schema*` components, 0 opaque passthrough response schemas in priority resources, 0 unmarked priority SDK operations, 0 conflicting SDK markers):

| Resource | Operations | `x-sdk-example` (Compiling + Explicit `not in SDK`) | Fields |
| --- | ---: | ---: | ---: |
| `customers` | `34/34 (100.0%)` | `24/34 (+10 n/a)` — 100.0% covered/classified | `411/411 (100.0%)` |
| `contacts` | `5/5 (100.0%)` | `5/5 (100.0%)` | `47/47 (100.0%)` |
| `items` | `97/97 (100.0%)` | `94/97 (+3 n/a)` — 100.0% covered/classified | `865/865 (100.0%)` |
| `quotes` | `36/36 (100.0%)` | `34/36 (+2 n/a)` — 100.0% covered/classified | `249/249 (100.0%)` |
| `invoices` | `88/88 (100.0%)` | `70/88 (+18 n/a)` — 100.0% covered/classified | `864/864 (100.0%)` |
| `recurring-invoices` | `18/18 (100.0%)` | `18/18 (100.0%)` | `77/77 (100.0%)` |
| `payments` | `50/50 (100.0%)` | `47/50 (+3 n/a)` — 100.0% covered/classified | `545/545 (100.0%)` |
| `credit-notes` | `12/12 (100.0%)` | `9/12 (+3 n/a)` — 100.0% covered/classified | `93/93 (100.0%)` |
| `expenses` | `34/34 (100.0%)` | `31/34 (+3 n/a)` — 100.0% covered/classified | `376/376 (100.0%)` |
| `taxes` | `28/28 (100.0%)` | `28/28 (100.0%)` | `124/124 (100.0%)` |
| **Total (10 priority)** | **402/402 (100.0%)** | **360 compiling + 42 `x-sdk-not-available` = 402/402 (100.0%)** | **3,651/3,651 (100.0%)** |

Overall public contract totals: `744` public operations (`39` internal/admin excluded), `408/744 (54.8%)` documented operations, `363/744 (48.8%)` with compiling `x-sdk-example` (+ `45` marked `x-sdk-not-available`: `42` priority + `3` non-priority `sales-receipts` integration email routes sharing `sendableEmailDocs`), `7,729/12,560 (61.5%)` distinct public fields documented.

### Contract Check Support for Explicit Non-SDK Operations

Added first-class `sdkNotAvailable?: string` (`x-sdk-not-available` OpenAPI vendor extension) across `api-router.ts`, `route-pair.ts`, `catalog.routes.ts`, `compare_contract_structure.ts` (`DOC_ONLY_KEYS`), `contract-words.ts`, and `contract-examples.test.ts`:
- `evaluateContractWordsBaseline` now enforces **zero** priority operations lacking both `x-sdk-example` and `x-sdk-not-available` (`priorityMissingSdkCoverage`), and **zero** operations carrying both extensions simultaneously (`conflictingSdkMarkers`).
- `contract-examples.test.ts` asserts 100% SDK coverage/classification across all 10 priority resources plus two new unit tests verifying rejection of unmarked priority operations and conflicting SDK markers.

### 24 Priority Operations That Gained Compiling `x-sdk-example` Snippets

Contrary to the Step 1 report's assumption about `/public/documents/{token}/*`, all 4 public token routes **do** have real `@876/billing` SDK methods (`billing.documents.publicPdf`, `billing.documents.publicPresentation`, `billing.documents.publicQuoteResponse`), along with 20 tenant/integration document, statement, quote-email, and invoice-email routes. All 24 received real TypeScript `x-sdk-example` snippets compiled and verified by `sdk-examples.test.ts`:

- **`customers` (5)**: `GET /customers/{customerId}/statement/presentation` (`billing.documents.statements.presentation`), `GET /customers/{customerId}/statement/pdf` (`billing.documents.statements.pdf`), `GET /customers/{customerId}/statement-email` (`billing.documentDeliveries.statementEmail.prepare`), `POST /customers/{customerId}/statement-email` (`billing.documentDeliveries.statementEmail.send`), `POST /customers/{customerId}/statement-email/test` (`billing.documentDeliveries.statementEmail.sendTest`).
- **`quotes` (2)**: `GET /integrations/organizations/{organizationId}/quotes/{quoteId}/email` (`billing.quotes.prepareEmail`), `POST /integrations/organizations/{organizationId}/quotes/{quoteId}/email` (`billing.quotes.sendEmail`).
- **`invoices` (17)**:
  - 4 public token routes: `GET /public/documents/{token}/pdf` (`billing.documents.publicPdf`), `GET /public/documents/{token}/presentation` (`billing.documents.publicPresentation`), `POST /public/documents/{token}/accept` (`billing.documents.publicQuoteResponse(token, 'accept', ...)`), `POST /public/documents/{token}/decline` (`billing.documents.publicQuoteResponse(token, 'decline', ...)`).
  - 4 tenant document routes: `POST /documents/draft-seller-address` (`billing.regionalSettings.syncDraftSellerAddress`), `POST /documents/email-preview` (`billing.documentDeliveries.previewEmail`), `POST /documents/pdf/batch` (`billing.documents.pdf.batch`), `POST /documents/{documentType}/{resourceId}/reissue` (`billing.documents.reissue`).
  - 7 integration document routes: `GET /integrations/organizations/{organizationId}/documents/{documentType}/{resourceId}/pdf`, `GET .../presentation`, `POST .../documents/pdf/batch`, `POST .../documents/{documentType}/{resourceId}/reissue`, `POST .../share-links`, `GET .../share-links`, `DELETE .../share-links/{shareLinkId}` (all on `@876/billing/integration` `billing.documents.*`).
  - 2 integration invoice email routes: `GET /integrations/organizations/{organizationId}/invoices/{invoiceId}/email` (`billing.invoices.prepareEmail`), `POST /integrations/organizations/{organizationId}/invoices/{invoiceId}/email` (`billing.invoices.sendEmail`).

## 4. Operations Explicitly Marked Not in the SDK (`x-sdk-not-available`)

Each of the **42** priority operations below was verified against `@876/billing`, `@876/billing/integration`, and `@876/billing/operator` to confirm no SDK client wrapper exists, and is explicitly annotated with `x-sdk-not-available` in the OpenAPI contract.

### `customers` (10)
1. `GET /customers/export.csv` — Not exposed on `@876/billing` (no CSV export helper on `billing.customers`).
2. `POST /customers/{customerId}/link` — Not exposed on `@876/billing` tenant client (available on `@876/billing/integration` as `billing.customers.link`).
3. `POST /customers/{customerId}/unlink` — Not exposed on `@876/billing`.
4. `GET /integrations/organizations/{organizationId}/customers/export.csv` — Not exposed on `@876/billing/integration`.
5. `GET /integrations/organizations/{organizationId}/customers/{customerId}/email-history` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.customerEmailHistory`).
6. `GET /integrations/organizations/{organizationId}/customers/{customerId}/statement/pdf` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documents.statements.pdf`).
7. `GET /integrations/organizations/{organizationId}/customers/{customerId}/statement/presentation` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documents.statements.presentation`).
8. `GET /integrations/organizations/{organizationId}/customers/{customerId}/statement-email` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.statementEmail.prepare`).
9. `POST /integrations/organizations/{organizationId}/customers/{customerId}/statement-email` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.statementEmail.send`).
10. `POST /integrations/organizations/{organizationId}/customers/{customerId}/statement-email/test` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.statementEmail.sendTest`).

### `items` (3)
11. `GET /integrations/organizations/{organizationId}/plans` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.plans.list`).
12. `GET /integrations/organizations/{organizationId}/price-lists/{priceListId}/entries/export.csv` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.priceLists.entries.exportCsv`).
13. `POST /integrations/organizations/{organizationId}/price-lists/{priceListId}/entries/import` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.priceLists.entries.import`).

### `quotes` (2)
14. `POST /integrations/organizations/{organizationId}/quotes/{quoteId}/email/test` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.sendTestEmail('quote', ...)`).
15. `POST /integrations/organizations/{organizationId}/quotes/{quoteId}/mark-sent` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.markSent`).

### `invoices` (18)
16. `GET /integrations/organizations/{organizationId}/documents/{documentType}/{resourceId}/timeline` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.timeline`).
17. `POST /integrations/organizations/{organizationId}/documents/draft-seller-address` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.regionalSettings.syncDraftSellerAddress`).
18. `POST /integrations/organizations/{organizationId}/documents/email-preview` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.previewEmail`).
19. `POST /integrations/organizations/{organizationId}/invoices/bulk/send` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.bulkSend`).
20. `POST /integrations/organizations/{organizationId}/invoices/bulk/mark-sent` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.bulkMarkSent`).
21. `POST /integrations/organizations/{organizationId}/invoices/{invoiceId}/clone` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.invoices.clone`).
22. `POST /integrations/organizations/{organizationId}/invoices/{invoiceId}/email/test` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.sendTestEmail('invoice', ...)`).
23. `POST /integrations/organizations/{organizationId}/invoices/{invoiceId}/make-recurring` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.invoices.makeRecurring`).
24. `POST /integrations/organizations/{organizationId}/invoices/{invoiceId}/mark-sent` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.markSent`).
25. `GET /integrations/organizations/{organizationId}/invoices/{invoiceId}/reminder-email` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.prepareReminderEmail`).
26. `POST /integrations/organizations/{organizationId}/invoices/{invoiceId}/reminder-email` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.sendReminderEmail`).
27. `GET /integrations/organizations/{organizationId}/invoices/{invoiceId}/reminders` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.reminders.forInvoice`).
28. `PUT /integrations/organizations/{organizationId}/invoices/{invoiceId}/reminders/pause-until` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.reminders.pauseUntil`).
29. `POST /integrations/organizations/{organizationId}/invoices/{invoiceId}/reminders/resume` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.reminders.resume`).
30. `POST /integrations/organizations/{organizationId}/invoices/{invoiceId}/reminders/stop` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.reminders.stop`).
31. `GET /integrations/organizations/{organizationId}/reminder-policy` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.reminders.retrievePolicy`).
32. `PUT /integrations/organizations/{organizationId}/reminder-policy` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.reminders.updatePolicy`).
33. `GET /integrations/organizations/{organizationId}/reminder-policy/preview` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.reminders.preview`).

### `payments` (3)
34. `GET /integrations/organizations/{organizationId}/payments/{paymentId}/email` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.prepareEmail('payment-receipt', ...)`).
35. `POST /integrations/organizations/{organizationId}/payments/{paymentId}/email` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.sendEmail('payment-receipt', ...)`).
36. `POST /integrations/organizations/{organizationId}/payments/{paymentId}/email/test` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.sendTestEmail('payment-receipt', ...)`).

### `credit-notes` (3)
37. `GET /integrations/organizations/{organizationId}/credit-notes/{creditNoteId}/email` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.prepareEmail('credit-note', ...)`).
38. `POST /integrations/organizations/{organizationId}/credit-notes/{creditNoteId}/email` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.sendEmail('credit-note', ...)`).
39. `POST /integrations/organizations/{organizationId}/credit-notes/{creditNoteId}/email/test` — Not exposed on `@876/billing/integration` (tenant SDK: `billing.documentDeliveries.sendTestEmail('credit-note', ...)`).

### `expenses` (3)
40. `GET /expenses/{expenseId}/journal` — Not exposed on `@876/billing` (`billing.expenses` does not wrap expense journal retrieval).
41. `POST /expenses/{expenseId}/post` — Not exposed on `@876/billing` (`billing.expenses` does not wrap ledger posting).
42. `POST /expenses/{expenseId}/void` — Not exposed on `@876/billing` (`billing.expenses` does not wrap expense voiding).

*(Note: 3 non-priority `sales-receipts` integration email routes — `GET`/`POST`/`POST .../test` on `/integrations/organizations/{organizationId}/sales-receipts/{salesReceiptId}/email` — also received `x-sdk-not-available` automatically via the shared `sendableEmailDocs` factory, bringing the whole-contract `x-sdk-not-available` count to `45`.)*

## 5. Verification Commands and Real Observed Results

All heavy commands ran sequentially (one at a time) through `eight76 heavy` with `--maxWorkers=1` and `NODE_OPTIONS="--max-old-space-size=6144"` after the final edit (`eight76` reported `Warning: daemon unavailable; running heavy command directly.`).

| Command | Exit Code | Observed Result |
| --- | ---: | --- |
| `eight76 heavy --class check -- env NODE_OPTIONS="--max-old-space-size=6144" pnpm --filter @876/billing-api api:contract:generate` | `0` | Regenerated `apps/billing-api/contracts/v1/openapi.json` from live Zod schemas (`Generated Billing v1 OpenAPI contract from live Zod schemas.`). |
| `eight76 heavy --class check -- env NODE_OPTIONS="--max-old-space-size=6144" pnpm --filter @876/billing-api api:contract:check` | `0` | `Committed operations: 783; live operations: 783`; 0 document metadata, component, operation, status-code, request, or response schema mismatches. |
| `eight76 heavy --class check -- env NODE_OPTIONS="--max-old-space-size=6144" pnpm --filter @876/billing-api check:contract-words` | `0` | `744` public ops (`39` internal excluded); `0` placeholder summaries; `0` anonymous `__schema*`; `0` priority opaque response schemas (`53` non-priority); all 10 priority resources `100.0%` operations (`402/402`), `100.0%` fields (`3,651/3,651`), `100.0%` SDK covered/classified (`360` compiling `x-sdk-example` + `42` `x-sdk-not-available`). |
| `eight76 heavy --class test -- env NODE_OPTIONS="--max-old-space-size=6144 --conditions=react-server" pnpm --filter @876/billing-api exec vitest run src/http/openapi/__tests__/contract-examples.test.ts --maxWorkers=1` | `0` | **5 passed (5)** (`1` test file, `14.18s`). |
| `eight76 heavy --class test -- env NODE_OPTIONS="--max-old-space-size=6144 --conditions=react-server" pnpm --filter @876/billing-api exec vitest run src/http/openapi/__tests__/contract-invariance.test.ts --maxWorkers=1` | `0` | **4 passed (4)** (`1` test file, `18.23s`). |
| `eight76 heavy --class test -- env NODE_OPTIONS="--max-old-space-size=6144 --conditions=react-server" pnpm --filter @876/billing-api exec vitest run src/http/openapi/__tests__/sdk-examples.test.ts --maxWorkers=1` | `0` | **1 passed (1)** (`1` test file, `24.75s` — all `363` `x-sdk-example` snippets compiled cleanly against TypeScript). |
| `eight76 heavy --class test -- env NODE_OPTIONS="--max-old-space-size=6144 --conditions=react-server" pnpm --filter @876/billing-api exec vitest run src/test/openapi-contract.test.ts --maxWorkers=1` | `0` | **4 passed (4)** (`1` test file, `14.24s`). |
| `eight76 heavy --class test -- env NODE_OPTIONS="--max-old-space-size=6144" pnpm --filter @876/invoice-app exec vitest run "src/app/api/items/[[...path]]/route.test.ts" --maxWorkers=1` | `0` | **7 passed (7)** (`1` test file, `2.93s`). |
| `eight76 heavy --class check -- env NODE_OPTIONS="--max-old-space-size=6144" pnpm --filter @876/billing typecheck` | `0` | Clean (`tsc --noEmit`). |
| `eight76 heavy --class check -- env NODE_OPTIONS="--max-old-space-size=6144" pnpm --filter @876/billing-api typecheck` | `0` | Clean (`prisma-generate` + `tsc --noEmit`; all 8 previous TypeScript errors resolved). |
| `eight76 heavy --class check -- env NODE_OPTIONS="--max-old-space-size=6144" pnpm --filter @876/invoice-app typecheck` | `0` | Clean (`next typegen && tsc --noEmit`). |
| `eight76 heavy --class check -- env NODE_OPTIONS="--max-old-space-size=6144" pnpm --filter @876/billing-api boundaries` | `158` | **`158` dependency violations (`158` errors, `0` warnings; `1,716` modules, `6,621` dependencies cruised)** — matches the `158` baseline exactly after fixing the 2 `reporting.routes.ts` -> `catalog*.docs.ts` violations (was `160` before fix). |
| `eight76 heavy --class check -- env NODE_OPTIONS="--max-old-space-size=6144" pnpm boundaries` | `1` | `Checked 9591 files in 41 packages, 152 issues found` (6 below the 158 baseline; 0 issues in any modified file or `@876/billing-api`). |
| `eight76 heavy --class check -- env NODE_OPTIONS="--max-old-space-size=6144" pnpm --filter @876/core typecheck` | `2` | **0 errors** in edited `packages/core/src/lib/document-templates/schema.ts` or `doc-field.ts` (all 10 errors are pre-existing `src/access/*.test.ts` fixtures missing `addons`). |
| Scoped `eslint --max-warnings=0` on all modified files across `@876/billing-api`, `@876/billing`, `@876/core`, `@876/invoice-app` | `0` (34 files) / `1` (`reporting.routes.ts`) | **0 errors** across all 35 modified TS files; `0` warnings on 34 files; 3 pre-existing unused-import warnings (`Request`, `Response`, `validParams`) in untouched lines 1 & 5 of `apps/billing-api/src/modules/reporting/reporting.routes.ts`. |
| `pnpm exec prettier --write` on the 12 modified files with style diffs + `git diff --check` | `0` | All modified files formatted cleanly; `git diff --check` exited `0`. |
| `git apply --check /root/backups/876-invoice-fixes-split.patch` | `0` | Clean — untouched Invoice split patch still applies cleanly on top of the finished working tree. |

---

876 execution report attached via `execution.report` (`agexrpt_af0aa30b8655496683c54b16318ee136`, status `final`, result `completed`) on session `agex_6d73d4c55d6642a2933a01039b22ad0a` / Brief `impbrf_30706103cf8f4dcf8e77c8e7b2314075`.
