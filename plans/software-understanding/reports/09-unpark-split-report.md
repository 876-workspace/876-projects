# Phase 9, Step 1: Unpark and Split Parked Billing Work — Execution Report

- **Brief**: `phase-9-step-1-unpark-the-parked-billing-work-an-d60530e8d4` (`impbrf_62bd60d9b9e1497283fa0ad60530e8d4`)
- **Repository / Branch**: `/root/projects/876` on `feature/contract-words` at `e89dc3fd1` (no commits, pushes, branch switches, stashes, or resets)
- **Source backups**: `/root/backups/876-billing-parked-2026-11-26.patch` (181 files, including 1 rename `packages/billing/src/types/doc-field.ts` → `packages/core/src/lib/doc-field.ts`) and `/root/backups/876-billing-parked-untracked.tgz` (8 new files) — **189 logical files / 190 working-tree entries**
- **Split outputs**:
  - Working tree (`/root/projects/876`): **contract words only** (`130` `git status` entries: `126` pure `contract` entries + `4` `mixed` files with Invoice hunks removed)
  - Separate Invoice patch: `/root/backups/876-invoice-fixes-split.patch` (`61` files: `50` modified + `7` new pure `invoice` files + `4` `mixed` files' Invoice hunks, `4,852 insertions(+)`, `229 deletions(-)`, `226,024` bytes)
  - Moved `plans/` files: **3 files** (note: the brief mentioned two from the patch; there was also a third under `plans/` inside the untracked tarball) moved verbatim to `/root/projects/876-projects/plans/software-understanding/references/parked/plans/software-understanding/...`

## Summary

| Class | Working-tree entries | Notes |
| --- | ---: | --- |
| `contract` | 126 | 119 tracked (`M`/`D`) + 7 new (`packages/core/src/lib/doc-field.ts` rename target + 6 from tgz). Kept in `/root/projects/876`. |
| `invoice` | 57 | 50 tracked (`M`) + 7 new (6 from patch + `document-approval-bar.test.tsx` from tgz). Written to `/root/backups/876-invoice-fixes-split.patch` and removed from working tree. |
| `mixed` | 4 | Contract hunks kept in `/root/projects/876`; Invoice hunks written to `/root/backups/876-invoice-fixes-split.patch`. |
| `moved -> 876-projects` | 3 | `plans/software-understanding/{briefs/invoice-defects.md,reports/invoice-defects-report.md,reports/fix-09-invoice-report.md}` moved to `references/parked/`. |
| **Total** | **190** | Equals `181` patch files + `8` tgz files + `1` rename pair (`D` + `??` for `doc-field.ts`). |

## 1. Mixed Files — Hunk-by-Hunk Split

1. **`packages/billing/src/types/index.ts`**
   - `contract` (kept): Hunk 1 (lines 59–66) — remove obsolete `docField`, `docSchema`, `readSchemaMeta` and option type re-exports from deleted `./doc-field`.
   - `invoice` (split out): Hunk 2 (lines 166–167) — export types `LateFeeSkipReason`, `LateFeeSkipRecord`; Hunk 3 (line 198) — export `LateFeeSkipRecordSchema` (INV-220).
2. **`packages/billing/src/types/invoice.schema.ts`**
   - `contract` (kept): Hunk 1 (`@876/core/doc-field` import); Hunk 2 (`LATE_FEE_TYPE_ENUM_DESCRIPTIONS.FIXED` & `INVOICE_STATUS_ENUM_DESCRIPTIONS.PENDING_APPROVAL`); Hunk 3 (`InvoicePreferenceSchema.allowEditingSentInvoices`); Hunk 4 (`InvoicePreferenceSchema.lateFeeCalculationType` & `lateFeeAmount`); Hunk 6 (`LateFeeRunSchema.skipped` description); Hunk 8 (`InvoiceDetailLineSchema.totalAmount`); Hunks 9–10 (`InvoiceDetailSchema.status` adding already-live `PENDING_APPROVAL` enum member & description); Hunk 11 (`InvoiceDetailSchema.billingReason`); Hunk 12 (`InvoiceDetailSchema.subtotalAmount` & `discountAmount`).
   - `invoice` (split out): Hunk 5 (35 lines) — `LateFeeSkipRecordSchema`; Hunk 7 (13 lines) — `LateFeeRunSchema.skippedReasons` field (INV-220).
3. **`apps/billing-api/src/modules/documents/schemas/invoice-preference.ts`**
   - `contract` (kept): Hunk 1 (`@876/core/doc-field` import); Hunks 2–4 (`LATE_FEE_TYPE_ENUM_DESCRIPTIONS`, `LateFeeCalculationTypeSchema`, `InvoicePreferenceUpdateSchema` description updates).
   - `invoice` (split out): Hunk 5 (9 lines) — `LateFeeSkipRecord` interface and `LateFeeRun.skippedReasons?: LateFeeSkipRecord[]` (INV-220).
4. **`apps/billing-api/contracts/v1/openapi.json`**
   - `contract` (kept): Regenerated live OpenAPI contract for all Phase 9 contract words, expanded catalog/document response schemas, 42 de-carved routes, named `JsonValue`/`ReportFilterNode`/`ChartAccountTreeNode`, and restored `CustomerImportRequestSchema` `z.object`.
   - `invoice` (split out): 14 hunks (`+120` lines, exact diff between regenerated contract-only `openapi.json` and full parked `openapi.json`):
     - Hunks 1–12 (`+48` lines, lines 16161–17804): `contentMatchesCurrent` property and `required` entry on inline `ApprovalRequest` responses across the 6 approval endpoints (INV-219).
     - Hunk 13 (`+18` lines, line 211055): `LateFeeRun.properties.skippedReasons` referencing `#/components/schemas/LateFeeSkipRecord` (INV-220).
     - Hunk 14 (`+54` lines, line 211066): `#/components/schemas/LateFeeSkipRecord` component definition (INV-220).

> **Note on pure-wording hunks referencing INV-218 / INV-220 behavior**: Per the brief rule (*"anything that changes what the code does, not what it says"*), pure description strings in `packages/billing/src/types/invoice.schema.ts` (`FIXED`, `lateFeeAmount`, `LateFeeRun.skipped`), `apps/billing-api/src/modules/documents/schemas/invoice-preference.ts` (`FIXED`, `lateFeeAmount`), and `apps/billing-api/src/modules/documents/credit-notes.docs.ts` (409 `when` sentence) stayed with `contract`. They describe the intended INV-218/INV-220 behavior that lands when `/root/backups/876-invoice-fixes-split.patch` is applied; if Phase 9 merges before INV-218/INV-220, review whether those 4 descriptions should wait or note the upcoming behavior.

## 2. Complete File Classification Table (All 190 Entries)

| # | Path | Source | Status | Class | Notes |
| ---: | --- | --- | --- | --- | --- |
| 1 | `apps/billing-api/contracts/v1/contract-words-baseline.json` | parked patch | `M` | `contract` | Phase 9 shrink-only contract-words baseline (added `opaqueResponseSchemas`, shrank undocumented ops/fields). |
| 2 | `apps/billing-api/contracts/v1/openapi.json` | parked patch | `M` | `mixed` | Contract: full Phase 9 regenerated OpenAPI snapshot; Invoice: 14 hunks (+120 lines) adding `ApprovalRequest.contentMatchesCurrent` (INV-219) and `LateFeeRun.skippedReasons` + `LateFeeSkipRecord` (INV-220). |
| 3 | `apps/billing-api/package.json` | parked patch | `M` | `contract` | Phase 9 contract checks, frozen-contract script/shim removal, invariance scripts & OpenAPI contract tests. |
| 4 | `apps/billing-api/scripts/check_contract_words.ts` | parked patch | `M` | `contract` | Phase 9 contract checks, frozen-contract script/shim removal, invariance scripts & OpenAPI contract tests. |
| 5 | `apps/billing-api/scripts/check_express_contract.ts` | parked patch | `M` | `contract` | Phase 9 contract checks, frozen-contract script/shim removal, invariance scripts & OpenAPI contract tests. |
| 6 | `apps/billing-api/scripts/compare_contract_structure.ts` | untracked tgz | `NEW` | `contract` | Phase 9 contract checks, frozen-contract script/shim removal, invariance scripts & OpenAPI contract tests. |
| 7 | `apps/billing-api/scripts/compare_object_strictness.ts` | untracked tgz | `NEW` | `contract` | Phase 9 contract checks, frozen-contract script/shim removal, invariance scripts & OpenAPI contract tests. |
| 8 | `apps/billing-api/scripts/generate_v1_contract_manifest.ts` | parked patch | `D` | `contract` | Phase 9 contract checks, frozen-contract script/shim removal, invariance scripts & OpenAPI contract tests. |
| 9 | `apps/billing-api/src/http/envelope.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 10 | `apps/billing-api/src/http/openapi/__tests__/contract-examples.test.ts` | parked patch | `M` | `contract` | Phase 9 contract checks, frozen-contract script/shim removal, invariance scripts & OpenAPI contract tests. |
| 11 | `apps/billing-api/src/http/openapi/__tests__/contract-invariance.test.ts` | untracked tgz | `NEW` | `contract` | Phase 9 contract checks, frozen-contract script/shim removal, invariance scripts & OpenAPI contract tests. |
| 12 | `apps/billing-api/src/http/openapi/contract-words.ts` | parked patch | `M` | `contract` | Phase 9 contract checks, frozen-contract script/shim removal, invariance scripts & OpenAPI contract tests. |
| 13 | `apps/billing-api/src/http/route-pair.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 14 | `apps/billing-api/src/modules/accounting/accounts/chart-accounts.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 15 | `apps/billing-api/src/modules/accounting/ledger/ledger.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 16 | `apps/billing-api/src/modules/activity/activity.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 17 | `apps/billing-api/src/modules/approvals/__tests__/approvals.content-hash.test.ts` | parked patch | `NEW` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 18 | `apps/billing-api/src/modules/approvals/__tests__/approvals.routes.test.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 19 | `apps/billing-api/src/modules/approvals/__tests__/approvals.service.test.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 20 | `apps/billing-api/src/modules/approvals/approvals.repository.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 21 | `apps/billing-api/src/modules/approvals/approvals.schemas.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 22 | `apps/billing-api/src/modules/approvals/approvals.serializers.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 23 | `apps/billing-api/src/modules/approvals/approvals.service.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 24 | `apps/billing-api/src/modules/approvals/index.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 25 | `apps/billing-api/src/modules/catalog/catalog-resources.schemas.ts` | untracked tgz | `NEW` | `contract` | Phase 9 full OpenAPI response schemas replacing opaque `.passthrough()` stubs. |
| 26 | `apps/billing-api/src/modules/catalog/catalog.docs.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 27 | `apps/billing-api/src/modules/catalog/catalog.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 28 | `apps/billing-api/src/modules/catalog/catalog.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 29 | `apps/billing-api/src/modules/catalog/schemas/addon.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 30 | `apps/billing-api/src/modules/catalog/schemas/currency.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 31 | `apps/billing-api/src/modules/catalog/schemas/integration-stock.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 32 | `apps/billing-api/src/modules/catalog/schemas/item-preference.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 33 | `apps/billing-api/src/modules/catalog/schemas/item.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 34 | `apps/billing-api/src/modules/catalog/schemas/plan.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 35 | `apps/billing-api/src/modules/catalog/schemas/price-list.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 36 | `apps/billing-api/src/modules/catalog/schemas/price.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 37 | `apps/billing-api/src/modules/catalog/schemas/product.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 38 | `apps/billing-api/src/modules/currencies/exchange-rates.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 39 | `apps/billing-api/src/modules/currencies/index.ts` | parked patch | `M` | `invoice` | INV-220 / Scope 4a: restrict `FIXED` late fees to base currency, deduplicated skip events, `skippedReasons`, UI notice. |
| 40 | `apps/billing-api/src/modules/customers/customers.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 41 | `apps/billing-api/src/modules/document-deliveries/document-deliveries.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 42 | `apps/billing-api/src/modules/document-deliveries/document-timeline.service.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 43 | `apps/billing-api/src/modules/document-rendering/document-rendering.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 44 | `apps/billing-api/src/modules/document-rendering/document-rendering.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 45 | `apps/billing-api/src/modules/document-rendering/document-share-links.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 46 | `apps/billing-api/src/modules/document-templates/document-templates.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 47 | `apps/billing-api/src/modules/documents/__tests__/credit-note-activity.test.ts` | parked patch | `M` | `invoice` | INV-221 / Scope 4e: call `onInvoicePaid`/`onInvoiceUnpaid` in all `PAID` transitions and remove bypassing repository exports. |
| 48 | `apps/billing-api/src/modules/documents/__tests__/documents.service.updateQuote.test.ts` | parked patch | `NEW` | `invoice` | INV-222 / Scope 4d (+ INV-219 prop cleanup on quote detail page): honor `allow-editing-accepted` and lock quotes converted to Sales Order or Sales Receipt. |
| 49 | `apps/billing-api/src/modules/documents/credit-notes.docs.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 50 | `apps/billing-api/src/modules/documents/document-email.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 51 | `apps/billing-api/src/modules/documents/document-email.service.test.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 52 | `apps/billing-api/src/modules/documents/document-email.service.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 53 | `apps/billing-api/src/modules/documents/documents.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 54 | `apps/billing-api/src/modules/documents/documents.service.ts` | parked patch | `M` | `invoice` | INV-222 / Scope 4d (+ INV-219 prop cleanup on quote detail page): honor `allow-editing-accepted` and lock quotes converted to Sales Order or Sales Receipt. |
| 55 | `apps/billing-api/src/modules/documents/quote-lifecycle.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 56 | `apps/billing-api/src/modules/documents/recurring-invoices.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 57 | `apps/billing-api/src/modules/documents/repositories/credit-notes/create.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 58 | `apps/billing-api/src/modules/documents/repositories/credit-notes/issue.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 59 | `apps/billing-api/src/modules/documents/repositories/credit-notes/shared.ts` | parked patch | `M` | `invoice` | INV-221 / Scope 4e: call `onInvoicePaid`/`onInvoiceUnpaid` in all `PAID` transitions and remove bypassing repository exports. |
| 60 | `apps/billing-api/src/modules/documents/repositories/credit-notes/void.test.ts` | parked patch | `NEW` | `invoice` | INV-218 (+ INV-219 prop cleanup on detail page): refuse voiding unissued `DRAFT`/`PENDING_APPROVAL` credit notes. |
| 61 | `apps/billing-api/src/modules/documents/repositories/credit-notes/void.ts` | parked patch | `M` | `invoice` | INV-218 (+ INV-219 prop cleanup on detail page): refuse voiding unissued `DRAFT`/`PENDING_APPROVAL` credit notes. |
| 62 | `apps/billing-api/src/modules/documents/repositories/document-email-sources.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 63 | `apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.currency.test.ts` | parked patch | `NEW` | `invoice` | INV-220 / Scope 4a: restrict `FIXED` late fees to base currency, deduplicated skip events, `skippedReasons`, UI notice. |
| 64 | `apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.test.ts` | parked patch | `M` | `invoice` | INV-220 / Scope 4a: restrict `FIXED` late fees to base currency, deduplicated skip events, `skippedReasons`, UI notice. |
| 65 | `apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.ts` | parked patch | `M` | `invoice` | INV-220 / Scope 4a: restrict `FIXED` late fees to base currency, deduplicated skip events, `skippedReasons`, UI notice. |
| 66 | `apps/billing-api/src/modules/documents/repositories/invoice-send-schedule.repository.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 67 | `apps/billing-api/src/modules/documents/repositories/invoice-workflow.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 68 | `apps/billing-api/src/modules/documents/repositories/invoices/settlement.ts` | parked patch | `M` | `invoice` | INV-221 / Scope 4e: call `onInvoicePaid`/`onInvoiceUnpaid` in all `PAID` transitions and remove bypassing repository exports. |
| 69 | `apps/billing-api/src/modules/documents/repositories/quote-workflow.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 70 | `apps/billing-api/src/modules/documents/repositories/quotes/mutation.test.ts` | parked patch | `M` | `invoice` | INV-222 / Scope 4d (+ INV-219 prop cleanup on quote detail page): honor `allow-editing-accepted` and lock quotes converted to Sales Order or Sales Receipt. |
| 71 | `apps/billing-api/src/modules/documents/repositories/quotes/retrieve.ts` | parked patch | `M` | `invoice` | INV-222 / Scope 4d (+ INV-219 prop cleanup on quote detail page): honor `allow-editing-accepted` and lock quotes converted to Sales Order or Sales Receipt. |
| 72 | `apps/billing-api/src/modules/documents/repositories/quotes/update.ts` | parked patch | `M` | `invoice` | INV-222 / Scope 4d (+ INV-219 prop cleanup on quote detail page): honor `allow-editing-accepted` and lock quotes converted to Sales Order or Sales Receipt. |
| 73 | `apps/billing-api/src/modules/documents/sales-orders.serializers.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 74 | `apps/billing-api/src/modules/documents/sales-receipts.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 75 | `apps/billing-api/src/modules/documents/schemas/credit-note.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 76 | `apps/billing-api/src/modules/documents/schemas/currency.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 77 | `apps/billing-api/src/modules/documents/schemas/document-line.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 78 | `apps/billing-api/src/modules/documents/schemas/document-list.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 79 | `apps/billing-api/src/modules/documents/schemas/document-responses.ts` | untracked tgz | `NEW` | `contract` | Phase 9 full OpenAPI response schemas replacing opaque `.passthrough()` stubs. |
| 80 | `apps/billing-api/src/modules/documents/schemas/email.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 81 | `apps/billing-api/src/modules/documents/schemas/invoice-preference.ts` | parked patch | `M` | `mixed` | Contract: `@876/core/doc-field` import + schema description fixes (Hunks 1–4); Invoice: `LateFeeSkipRecord` interface & `LateFeeRun.skippedReasons` (Hunk 5, INV-220). |
| 82 | `apps/billing-api/src/modules/documents/schemas/invoice.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 83 | `apps/billing-api/src/modules/documents/schemas/quote-preference.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 84 | `apps/billing-api/src/modules/documents/schemas/quote.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 85 | `apps/billing-api/src/modules/documents/schemas/recurring-invoice.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 86 | `apps/billing-api/src/modules/documents/schemas/sales-order.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 87 | `apps/billing-api/src/modules/documents/schemas/sales-receipt.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 88 | `apps/billing-api/src/modules/documents/workflows/finalize-invoice.ts` | parked patch | `M` | `invoice` | INV-221 + INV-219: call `onInvoicePaid` on $0 finalization and pass full approval snapshot. |
| 89 | `apps/billing-api/src/modules/documents/workflows/invoice-workflows.test.ts` | parked patch | `M` | `invoice` | INV-221 / Scope 4e: call `onInvoicePaid`/`onInvoiceUnpaid` in all `PAID` transitions and remove bypassing repository exports. |
| 90 | `apps/billing-api/src/modules/documents/workflows/transition-quote.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 91 | `apps/billing-api/src/modules/expenses/__tests__/expense-billing.invoice-paid-hooks.test.ts` | parked patch | `NEW` | `invoice` | INV-221 / Scope 4e: call `onInvoicePaid`/`onInvoiceUnpaid` in all `PAID` transitions and remove bypassing repository exports. |
| 92 | `apps/billing-api/src/modules/expenses/expense-categories.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 93 | `apps/billing-api/src/modules/expenses/expense-categories.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 94 | `apps/billing-api/src/modules/expenses/expense-posting.service.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 95 | `apps/billing-api/src/modules/expenses/expenses.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 96 | `apps/billing-api/src/modules/expenses/expenses.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 97 | `apps/billing-api/src/modules/expenses/index.ts` | parked patch | `M` | `invoice` | INV-221 / Scope 4e: call `onInvoicePaid`/`onInvoiceUnpaid` in all `PAID` transitions and remove bypassing repository exports. |
| 98 | `apps/billing-api/src/modules/list-query.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 99 | `apps/billing-api/src/modules/mileage/mileage.docs.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 100 | `apps/billing-api/src/modules/mileage/mileage.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 101 | `apps/billing-api/src/modules/mileage/mileage.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 102 | `apps/billing-api/src/modules/payment-intents/payment-intents.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 103 | `apps/billing-api/src/modules/payment-intents/schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 104 | `apps/billing-api/src/modules/payment-methods/payment-methods.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 105 | `apps/billing-api/src/modules/payment-methods/schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 106 | `apps/billing-api/src/modules/payment-providers/payment-providers.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 107 | `apps/billing-api/src/modules/payments/__tests__/payment-allocation-activity.test.ts` | parked patch | `M` | `invoice` | INV-221 / Scope 4e: call `onInvoicePaid`/`onInvoiceUnpaid` in all `PAID` transitions and remove bypassing repository exports. |
| 108 | `apps/billing-api/src/modules/payments/payments.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 109 | `apps/billing-api/src/modules/payments/repositories/payments/shared.ts` | parked patch | `M` | `invoice` | INV-221 / Scope 4e: call `onInvoicePaid`/`onInvoiceUnpaid` in all `PAID` transitions and remove bypassing repository exports. |
| 110 | `apps/billing-api/src/modules/payments/schemas/currency.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 111 | `apps/billing-api/src/modules/payments/schemas/payment.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 112 | `apps/billing-api/src/modules/payments/schemas/refund.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 113 | `apps/billing-api/src/modules/regional-settings/regional-settings.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 114 | `apps/billing-api/src/modules/regional-settings/regional-settings.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 115 | `apps/billing-api/src/modules/reminders/reminders.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 116 | `apps/billing-api/src/modules/reminders/reminders.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 117 | `apps/billing-api/src/modules/reporting/reporting.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 118 | `apps/billing-api/src/modules/tax/tax-structures.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 119 | `apps/billing-api/src/modules/tax/tax.routes.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 120 | `apps/billing-api/src/modules/tax/tax.schemas.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 121 | `apps/billing-api/src/test/openapi-contract.test.ts` | parked patch | `M` | `contract` | Phase 9 contract checks, frozen-contract script/shim removal, invariance scripts & OpenAPI contract tests. |
| 122 | `apps/billing-api/src/test/openapi-contract.ts` | parked patch | `M` | `contract` | Phase 9 contract checks, frozen-contract script/shim removal, invariance scripts & OpenAPI contract tests. |
| 123 | `apps/invoice/src/app/(app)/_components/document-approval-bar.test.tsx` | untracked tgz | `NEW` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 124 | `apps/invoice/src/app/(app)/_components/document-approval-bar.tsx` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 125 | `apps/invoice/src/app/(app)/credit-notes/[creditNoteId]/page.test.tsx` | parked patch | `M` | `invoice` | INV-218 (+ INV-219 prop cleanup on detail page): refuse voiding unissued `DRAFT`/`PENDING_APPROVAL` credit notes. |
| 126 | `apps/invoice/src/app/(app)/credit-notes/[creditNoteId]/page.tsx` | parked patch | `M` | `invoice` | INV-218 (+ INV-219 prop cleanup on detail page): refuse voiding unissued `DRAFT`/`PENDING_APPROVAL` credit notes. |
| 127 | `apps/invoice/src/app/(app)/expenses/[expenseId]/page.tsx` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 128 | `apps/invoice/src/app/(app)/invoices/[invoiceId]/page.tsx` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 129 | `apps/invoice/src/app/(app)/quotes/[quoteId]/_components/quote-actions.test.tsx` | parked patch | `M` | `invoice` | INV-222 / Scope 4d (+ INV-219 prop cleanup on quote detail page): honor `allow-editing-accepted` and lock quotes converted to Sales Order or Sales Receipt. |
| 130 | `apps/invoice/src/app/(app)/quotes/[quoteId]/_components/quote-actions.tsx` | parked patch | `M` | `invoice` | INV-222 / Scope 4d (+ INV-219 prop cleanup on quote detail page): honor `allow-editing-accepted` and lock quotes converted to Sales Order or Sales Receipt. |
| 131 | `apps/invoice/src/app/(app)/quotes/[quoteId]/_components/quote-edit-form.test.tsx` | parked patch | `M` | `invoice` | INV-222 / Scope 4d (+ INV-219 prop cleanup on quote detail page): honor `allow-editing-accepted` and lock quotes converted to Sales Order or Sales Receipt. |
| 132 | `apps/invoice/src/app/(app)/quotes/[quoteId]/_components/quote-edit-form.tsx` | parked patch | `M` | `invoice` | INV-222 / Scope 4d (+ INV-219 prop cleanup on quote detail page): honor `allow-editing-accepted` and lock quotes converted to Sales Order or Sales Receipt. |
| 133 | `apps/invoice/src/app/(app)/quotes/[quoteId]/edit/page.test.tsx` | parked patch | `NEW` | `invoice` | INV-222 / Scope 4d (+ INV-219 prop cleanup on quote detail page): honor `allow-editing-accepted` and lock quotes converted to Sales Order or Sales Receipt. |
| 134 | `apps/invoice/src/app/(app)/quotes/[quoteId]/edit/page.tsx` | parked patch | `M` | `invoice` | INV-222 / Scope 4d (+ INV-219 prop cleanup on quote detail page): honor `allow-editing-accepted` and lock quotes converted to Sales Order or Sales Receipt. |
| 135 | `apps/invoice/src/app/(app)/quotes/[quoteId]/page.tsx` | parked patch | `M` | `invoice` | INV-222 / Scope 4d (+ INV-219 prop cleanup on quote detail page): honor `allow-editing-accepted` and lock quotes converted to Sales Order or Sales Receipt. |
| 136 | `apps/invoice/src/app/(app)/settings/preferences/_components/preferences-panels.test.tsx` | parked patch | `M` | `invoice` | INV-220 / Scope 4a: restrict `FIXED` late fees to base currency, deduplicated skip events, `skippedReasons`, UI notice. |
| 137 | `apps/invoice/src/app/(app)/settings/preferences/_components/preferences-panels.tsx` | parked patch | `M` | `invoice` | INV-220 / Scope 4a: restrict `FIXED` late fees to base currency, deduplicated skip events, `skippedReasons`, UI notice. |
| 138 | `apps/invoice/src/app/api/customers/[[...path]]/route.test.ts` | parked patch | `M` | `contract` | Phase 9 frozen-contract test migration (`v1-contract.generated.ts` -> `contracts/v1/openapi.json`). |
| 139 | `apps/invoice/src/app/api/item-variants/[[...path]]/route.test.ts` | parked patch | `M` | `contract` | Phase 9 frozen-contract test migration (`v1-contract.generated.ts` -> `contracts/v1/openapi.json`). |
| 140 | `apps/invoice/src/app/api/items/[[...path]]/route.test.ts` | parked patch | `M` | `contract` | Phase 9 frozen-contract test migration (`v1-contract.generated.ts` -> `contracts/v1/openapi.json`). |
| 141 | `apps/invoice/src/lib/api/billing-contract.test.ts` | parked patch | `M` | `contract` | Phase 9 frozen-contract test migration (`v1-contract.generated.ts` -> `contracts/v1/openapi.json`). |
| 142 | `apps/invoice/src/test/billing-snapshot.ts` | untracked tgz | `NEW` | `contract` | Phase 9 frozen-contract test migration (`v1-contract.generated.ts` -> `contracts/v1/openapi.json`). |
| 143 | `packages/billing/src/customer-import.ts` | parked patch | `M` | `contract` | Phase 9 `@876/core/doc-field` import, minor-unit wording fix, and `z.strictObject` -> `z.object` invariance restoration. |
| 144 | `packages/billing/src/index.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 145 | `packages/billing/src/integration/types/customer.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 146 | `packages/billing/src/integration/types/payment.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 147 | `packages/billing/src/integration/types/quote.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 148 | `packages/billing/src/integration/types/refund.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 149 | `packages/billing/src/price-list-entry-import.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 150 | `packages/billing/src/types/__tests__/doc-field.test.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 151 | `packages/billing/src/types/approvals.schema.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 152 | `packages/billing/src/types/approvals.ts` | parked patch | `M` | `invoice` | INV-219 / Scope 4b–4c: expanded approval content hash, tenant-scoped updates, `contentMatchesCurrent`, transactional quote-email approval check. |
| 153 | `packages/billing/src/types/bank-account.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 154 | `packages/billing/src/types/bank-transaction.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 155 | `packages/billing/src/types/common.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 156 | `packages/billing/src/types/credit-note.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 157 | `packages/billing/src/types/customer-address.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 158 | `packages/billing/src/types/customer.schema.ts` | parked patch | `M` | `contract` | Phase 9 `@876/core/doc-field` import, minor-unit wording fix, and `z.strictObject` -> `z.object` invariance restoration. |
| 159 | `packages/billing/src/types/doc-field.ts` | parked patch | `D` | `contract` | Phase 9 `docField` consolidation to `@876/core/doc-field` and named schema refs (`JsonValue`, `ReportFilterNode`). |
| 160 | `packages/billing/src/types/document-template.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 161 | `packages/billing/src/types/exchange-rate.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 162 | `packages/billing/src/types/index.ts` | parked patch | `M` | `mixed` | Contract: remove obsolete `./doc-field` re-exports (Hunk 1); Invoice: export `LateFeeSkipReason`, `LateFeeSkipRecord`, `LateFeeSkipRecordSchema` (Hunks 2–3, INV-220). |
| 163 | `packages/billing/src/types/invoice.schema.test.ts` | parked patch | `M` | `invoice` | INV-220 / Scope 4a: restrict `FIXED` late fees to base currency, deduplicated skip events, `skippedReasons`, UI notice. |
| 164 | `packages/billing/src/types/invoice.schema.ts` | parked patch | `M` | `mixed` | Contract: `@876/core/doc-field` import, `PENDING_APPROVAL` status enum, description fixes (Hunks 1–4, 6, 8–12); Invoice: `LateFeeSkipRecordSchema` & `LateFeeRunSchema.skippedReasons` (Hunks 5, 7, INV-220). |
| 165 | `packages/billing/src/types/invoice.ts` | parked patch | `M` | `invoice` | INV-220 / Scope 4a: restrict `FIXED` late fees to base currency, deduplicated skip events, `skippedReasons`, UI notice. |
| 166 | `packages/billing/src/types/payment-intent.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 167 | `packages/billing/src/types/payment-method.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 168 | `packages/billing/src/types/payment-mode.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 169 | `packages/billing/src/types/payment-provider.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 170 | `packages/billing/src/types/payment.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 171 | `packages/billing/src/types/quote-preference.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 172 | `packages/billing/src/types/recurring-invoice.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 173 | `packages/billing/src/types/refund.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 174 | `packages/billing/src/types/sales-order.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 175 | `packages/billing/src/types/sales-receipt.schema.ts` | parked patch | `M` | `contract` | Phase 9 OpenAPI descriptions, examples, `docField` import migration, and/or operation metadata. |
| 176 | `packages/core/package.json` | parked patch | `M` | `contract` | Phase 9 `docField` consolidation to `@876/core/doc-field` and named schema refs (`JsonValue`, `ReportFilterNode`). |
| 177 | `packages/core/src/lib/doc-field.ts` | parked patch | `NEW` | `contract` | Phase 9 `docField` consolidation to `@876/core/doc-field` and named schema refs (`JsonValue`, `ReportFilterNode`). |
| 178 | `packages/core/src/lib/document-templates/schema.ts` | parked patch | `M` | `contract` | Phase 9 `docField` consolidation to `@876/core/doc-field` and named schema refs (`JsonValue`, `ReportFilterNode`). |
| 179 | `packages/core/src/reports/query.ts` | parked patch | `M` | `contract` | Phase 9 `docField` consolidation to `@876/core/doc-field` and named schema refs (`JsonValue`, `ReportFilterNode`). |
| 180 | `packages/invoice/src/react/panels/invoice-preferences-panel.tsx` | parked patch | `M` | `invoice` | INV-220 / Scope 4a: restrict `FIXED` late fees to base currency, deduplicated skip events, `skippedReasons`, UI notice. |
| 181 | `packages/projects-hosted/src/providers/billing/admin/billing-jobs.test.ts` | parked patch | `M` | `contract` | Phase 9 frozen-contract wire-name sync (`staleUnpublishedEvents`, `addon_association_batch`, `price_resolution`). |
| 182 | `packages/projects-hosted/src/providers/billing/admin/resources/billing-jobs.ts` | parked patch | `M` | `contract` | Phase 9 frozen-contract wire-name sync (`staleUnpublishedEvents`, `addon_association_batch`, `price_resolution`). |
| 183 | `packages/projects-hosted/src/providers/billing/client.test.ts` | parked patch | `M` | `contract` | Phase 9 frozen-contract wire-name sync (`staleUnpublishedEvents`, `addon_association_batch`, `price_resolution`). |
| 184 | `packages/projects-hosted/src/providers/billing/index.ts` | parked patch | `M` | `contract` | Phase 9 frozen-contract wire-name sync (`staleUnpublishedEvents`, `addon_association_batch`, `price_resolution`). |
| 185 | `packages/projects-hosted/src/providers/billing/operator.ts` | parked patch | `M` | `contract` | Phase 9 frozen-contract wire-name sync (`staleUnpublishedEvents`, `addon_association_batch`, `price_resolution`). |
| 186 | `packages/projects-hosted/src/providers/billing/resources/catalog.ts` | parked patch | `M` | `contract` | Phase 9 frozen-contract wire-name sync (`staleUnpublishedEvents`, `addon_association_batch`, `price_resolution`). |
| 187 | `scripts/check-any-budget.test.mjs` | parked patch | `M` | `contract` | Phase 9 frozen-contract reference cleanup (`v1-contract.generated.ts` -> `client.generated.ts`). |
| 188 | `plans/software-understanding/briefs/invoice-defects.md` | parked patch | `NEW` | `moved -> 876-projects` | Moved to `/root/projects/876-projects/plans/software-understanding/references/parked/plans/software-understanding/briefs/invoice-defects.md`. |
| 189 | `plans/software-understanding/reports/invoice-defects-report.md` | parked patch | `NEW` | `moved -> 876-projects` | Moved to `/root/projects/876-projects/plans/software-understanding/references/parked/plans/software-understanding/reports/invoice-defects-report.md`. |
| 190 | `plans/software-understanding/reports/fix-09-invoice-report.md` | untracked tgz | `NEW` | `moved -> 876-projects` | Moved to `/root/projects/876-projects/plans/software-understanding/references/parked/plans/software-understanding/reports/fix-09-invoice-report.md`. |

## 3. Check That the Two Parts Equal the Full Parked Work

1. After applying `/root/backups/876-billing-parked-2026-11-26.patch` and extracting `/root/backups/876-billing-parked-untracked.tgz` (and moving the 3 `plans/` files out to `/root/projects/876-projects/plans/software-understanding/references/parked/`), a full SHA-256 + `git status --porcelain` manifest was captured for all **187** entries in `/root/projects/876`.
2. After splitting to the contract-only tree (**130** `git status` entries) and writing `/root/backups/876-invoice-fixes-split.patch` (`git diff --no-index --no-prefix` covering **61** files: 50 modified + 7 new pure `invoice` files + 4 `mixed` files):
   - `git apply --check /root/backups/876-invoice-fixes-split.patch` and `git apply /root/backups/876-invoice-fixes-split.patch` applied cleanly on top of the contract-only tree with exit code `0`.
   - Comparing every entry's `git status` code and file SHA-256 against the captured full parked manifest matched **187/187 entries byte-for-byte** (zero missing, zero extra, zero hash mismatches).
   - `git apply -R --check /root/backups/876-invoice-fixes-split.patch` and `git apply -R /root/backups/876-invoice-fixes-split.patch` cleanly undid the Invoice patch with exit code `0`, restoring the exact contract-only tree (**130/130 entries byte-for-byte SHA-256 identical**).
   - All **3** moved `plans/` files exist verbatim under `/root/projects/876-projects/plans/software-understanding/references/parked/` and are absent from `/root/projects/876`:
     - `plans/software-understanding/briefs/invoice-defects.md` (`2,202` bytes)
     - `plans/software-understanding/reports/invoice-defects-report.md` (`21,515` bytes)
     - `plans/software-understanding/reports/fix-09-invoice-report.md` (`40,022` bytes)
   - `git diff --check` on the contract-only working tree exited `0` (clean).

## 4. Verification Commands and Observed Results

All heavy commands ran sequentially (one at a time) through `eight76 heavy` on the contract-only working tree with `--maxWorkers=1` (`eight76` reported `Warning: daemon unavailable; running heavy command directly.`).

| Command | Exit Code | Observed Result |
| --- | ---: | --- |
| `eight76 heavy --class check -- env NODE_OPTIONS="--max-old-space-size=6144" pnpm --filter @876/billing-api api:contract:generate` | `0` | Regenerated `apps/billing-api/contracts/v1/openapi.json` from live contract-only Zod schemas; exact diff vs parked snapshot was 14 hunks (`+120` lines, strictly `contentMatchesCurrent` + `LateFeeSkipRecord`/`skippedReasons`). |
| `git diff --check` | `0` | Clean (no whitespace errors or conflict markers). |
| `eight76 heavy --class check -- env NODE_OPTIONS="--max-old-space-size=6144" pnpm --filter @876/billing-api api:contract:check` | `0` | `Committed operations: 783; live operations: 783`; 0 metadata, component, operation, status, request, or response mismatches; all 10 priority Invoice resources at `100.0%` ops and `100.0%` fields. |
| `eight76 heavy --class check -- env NODE_OPTIONS="--max-old-space-size=6144" pnpm --filter @876/billing-api check:contract-words` | `0` | `744` public ops (`39` internal excluded), `0` placeholder summaries, `0` anonymous `__schema*` components, `53` non-priority opaque passthrough schemas (`0` in priority Invoice resources), `7,729/12,560` (`61.5%`) distinct fields documented, `408/744` (`54.8%`) ops documented, `339/744` (`45.6%`) ops with `x-sdk-example`. |
| `eight76 heavy --class test -- env NODE_OPTIONS="--max-old-space-size=6144 --conditions=react-server" pnpm --filter @876/billing-api exec vitest run src/http/openapi/__tests__/contract-examples.test.ts --maxWorkers=1` | `0` | **5 passed (5)** (`1` test file, `14.88s`). |
| `eight76 heavy --class test -- env NODE_OPTIONS="--max-old-space-size=6144 --conditions=react-server" pnpm --filter @876/billing-api exec vitest run src/http/openapi/__tests__/contract-invariance.test.ts --maxWorkers=1` | `0` | **4 passed (4)** (`1` test file, `17.12s`). |
| `eight76 heavy --class test -- env NODE_OPTIONS="--max-old-space-size=6144 --conditions=react-server" pnpm --filter @876/billing-api exec vitest run src/http/openapi/__tests__/sdk-examples.test.ts --maxWorkers=1` | `0` | **1 passed (1)** (`1` test file, `29.06s`). |
| `eight76 heavy --class test -- env NODE_OPTIONS="--max-old-space-size=6144 --conditions=react-server" pnpm --filter @876/billing-api exec vitest run src/test/openapi-contract.test.ts --maxWorkers=1` | `0` | **4 passed (4)** (`1` test file, `15.76s`). |
| `eight76 heavy --class check -- env NODE_OPTIONS="--max-old-space-size=6144" pnpm --filter @876/billing typecheck` | `0` | Clean (`tsc --noEmit`). |
| `eight76 heavy --class check -- env NODE_OPTIONS="--max-old-space-size=6144" pnpm --filter @876/billing-api typecheck` | `2` | **Failed: 8 TypeScript errors in 6 files — 0 caused by removing Invoice fixes** (all 6 files are untouched by `/root/backups/876-invoice-fixes-split.patch`: 4 errors already existed on `HEAD` `e89dc3fd1`, and 4 were introduced in the parked Phase 9 work on the 3.8 GB machine where `billing-api` typecheck was not run). Left unedited here to preserve exact equivalence with the parked state. |

### Details of the 8 `@876/billing-api` TypeScript Errors (None Caused by the Split)

| # | File & Line | Error | Origin |
| ---: | --- | --- | --- |
| 1 | `apps/billing-api/scripts/compare_contract_structure.ts:338` | `TS5097`: `import('../src/application.ts')` ends with `.ts` without `allowImportingTsExtensions`. | Parked Phase 9 (`untracked tgz`) |
| 2 | `apps/billing-api/scripts/compare_contract_structure.ts:339` | `TS5097`: `import('../src/http/openapi/registry.ts')` ends with `.ts` without `allowImportingTsExtensions`. | Parked Phase 9 (`untracked tgz`) |
| 3 | `apps/billing-api/src/modules/catalog/schemas/currency.ts:20` | `TS2314`: Generic type `DocFieldOptions` requires 1 type argument (`docMinorAmount(options: DocFieldOptions)`). | Pre-existing on `e89dc3fd1` |
| 4 | `apps/billing-api/src/modules/customers/customers-export.ts:3` | `TS2724`: `'@876/billing'` has no exported member `CustomerExportQuery` (only `CustomerExportQuerySchema`). | Pre-existing on `e89dc3fd1` |
| 5 | `apps/billing-api/src/modules/document-templates/document-templates.schemas.ts:170` | `TS2345`: `docField(documentTemplateTypeSchema, { description, example })` missing required `enumDescriptions`. | Parked Phase 9 (`parked patch`) |
| 6 | `apps/billing-api/src/modules/document-templates/document-templates.schemas.ts:195` | `TS2345`: `docField(documentTemplateLayoutKeySchema, { description, example })` missing required `enumDescriptions`. | Parked Phase 9 (`parked patch`) |
| 7 | `apps/billing-api/src/modules/documents/schemas/sales-order.ts:128` | `TS2345`: `docField(TaxBehaviorSchema.optional(), ...)` missing required `enumDescriptions`. | Pre-existing on `e89dc3fd1` |
| 8 | `apps/billing-api/src/modules/documents/schemas/sales-receipt.ts:155` | `TS2345`: `docField(TaxBehaviorSchema.optional(), ...)` missing required `enumDescriptions`. | Pre-existing on `e89dc3fd1` |

## 5. What Phase 9 Still Needs for the Ten Priority Invoice Resources

Current coverage on the contract-only tree (`check:contract-words`, all 10 priority resources at **100.0% Operations** and **100.0% Fields**, `0` placeholder summaries, `0` anonymous `__schema*` components, `0` priority opaque passthrough stubs):

| Resource | Operations | `x-sdk-example` | Fields | Remaining gaps |
| --- | ---: | ---: | ---: | --- |
| `customers` | 34/34 (100.0%) | 19/34 (55.9%) | 411/411 (100.0%) | 15 ops missing `x-sdk-example` (CSV export, link/unlink, statement PDF/presentation/email, integration mirrors); `customers-export.ts` `CustomerExportQuery` TS error. |
| `contacts` | 5/5 (100.0%) | 5/5 (100.0%) | 47/47 (100.0%) | Complete. |
| `items` | 97/97 (100.0%) | 94/97 (96.9%) | 865/865 (100.0%) | 3 integration ops missing `x-sdk-example` (`GET .../plans`, `GET .../price-lists/{id}/entries/export.csv`, `POST .../price-lists/{id}/entries/import`); `catalog/schemas/currency.ts:20` TS error. |
| `quotes` | 36/36 (100.0%) | 32/36 (88.9%) | 249/249 (100.0%) | 4 integration quote-email/mark-sent ops missing `x-sdk-example`. |
| `invoices` | 88/88 (100.0%) | 53/88 (60.2%) | 864/864 (100.0%) | 35 ops missing `x-sdk-example` (integration mirrors for invoice email/reminders/bulk/clone/make-recurring, `/documents/*` rendering/share-links/reissue/email-preview/draft-seller-address, and 4 `/public/documents/{token}/*` routes). |
| `recurring-invoices` | 18/18 (100.0%) | 18/18 (100.0%) | 77/77 (100.0%) | Complete. |
| `payments` | 50/50 (100.0%) | 47/50 (94.0%) | 545/545 (100.0%) | 3 integration payment-email ops missing `x-sdk-example`. |
| `credit-notes` | 12/12 (100.0%) | 9/12 (75.0%) | 93/93 (100.0%) | 3 integration credit-note-email ops missing `x-sdk-example`; review 409 wording in `credit-notes.docs.ts` if Phase 9 merges before INV-218. |
| `expenses` | 34/34 (100.0%) | 31/34 (91.2%) | 376/376 (100.0%) | 3 ops missing `x-sdk-example` (`GET /expenses/{id}/journal`, `POST /expenses/{id}/post`, `POST /expenses/{id}/void`). |
| `taxes` | 28/28 (100.0%) | 28/28 (100.0%) | 124/124 (100.0%) | Complete. |
| **Total (10 priority)** | **402/402 (100.0%)** | **336/402 (83.6%)** | **3,651/3,651 (100.0%)** | **66 priority ops lack `x-sdk-example`** (4 public token routes have no tenant SDK method; 62 tenant/integration ops can either gain `x-sdk-example` or be explicitly marked non-SDK where no SDK method exists). |

Concrete follow-up items before Phase 9 can close cleanly:
1. **Fix the 8 `@876/billing-api` TypeScript errors** listed in §4 above so `pnpm --filter @876/billing-api typecheck` exits `0` (and run `apps/invoice`, `@876/core`, and `@876/projects-hosted` checks/typechecks as part of the Phase 9 finishing step).
2. **Close or explicitly classify the remaining 66 priority `x-sdk-example` gaps**: add compiling `x-sdk-example` snippets for tenant/integration operations that have SDK methods (notably `expenses` journal/post/void, `customers` export/link/unlink/statement routes, `documents` reissue/pdf/batch/email-preview/draft-seller-address, and integration mirrors), and confirm policy for the 4 public token endpoints (`/public/documents/{token}/*`) that do not use the tenant SDK.
3. **Verify wording alignment if Phase 9 merges before INV-218/INV-220**: `packages/billing/src/types/invoice.schema.ts` (`FIXED`, `lateFeeAmount`, `LateFeeRun.skipped`), `apps/billing-api/src/modules/documents/schemas/invoice-preference.ts` (`FIXED`, `lateFeeAmount`), and `apps/billing-api/src/modules/documents/credit-notes.docs.ts` already document INV-218/INV-220 behavior; keep in sync with whichever PR lands first.
4. **Verify generated SDK JSDoc / consumer handoff for Phase 10**: `packages/billing/src/types/*.schema.ts` and `apps/billing-api/contracts/v1/openapi.json` carry single-source descriptions, examples, `x-enum-descriptions`, and `x-secondary`; Phase 10's docs/SDK reference pipeline can consume `openapi.json` directly once the 8 TS errors above are fixed and committed.

---

876 execution report attached via `execution.report` (status `final`, result `completed`) on session `agex_74a562953b584286a9b58e8e134ee9fc` / Brief `impbrf_62bd60d9b9e1497283fa0ad60530e8d4`.
