# Phase 7, Step B Report — Five Agreed Invoice Rules Tested and True

- **Brief**: `impbrf_5ac7b29aaf43424c805e8d1142250186` (`phase-7-step-b-the-five-agreed-invoice-rules-are-1142250186`)
- **Execution**: `agex_a8402505c77c4401b3a4a5ce25157c42`
- **Repository / Branch**: `/root/projects/876`, branch `feature/invoice-agreed-rules` (based on `main` `0c6764bc2`; no commits, pushes, stashes, resets, or branch switches made)
- **Binding Inputs**: `research/07-owner-answers-round-1.md`, `research/07-owner-questions.md`, `research/07-quotes-invoices-seed.json`, `briefs/00-shared-rules.md`, `briefs/07-quotes-and-invoices.md`, `reports/audit/review-billing-behaviour.md`

---

## Summary of the Five Agreed Rules

### Rule 1 — Voiding a draft or pending-approval credit note is refused

**Agreed rule**: Only an issued credit note (`OPEN` or `CLOSED`) can be voided. Draft (`DRAFT`) and pending-approval (`PENDING_APPROVAL`) credit notes cannot be voided (return HTTP 409; UI hides the Void action).

- **Tests**:
  - Backend table-driven test (JMD 25,000.00 examples + two-org isolation): `apps/billing-api/src/modules/documents/repositories/credit-notes/void.test.ts:153-387` (`it.each` at `:295-348` and `:350-387`)
  - Invoice UI test (hides Void for `DRAFT` and `PENDING_APPROVAL`, keeps Void for `OPEN` in a second org): `apps/invoice/src/app/(app)/credit-notes/[creditNoteId]/page.test.tsx:148-197`
- **First failing output** (run against unmodified code):
  - Backend (`eight76 heavy --class test -- pnpm --filter @876/billing-api exec vitest run src/modules/documents/repositories/credit-notes/void.test.ts --maxWorkers=1`):
    ```text
    FAIL src/modules/documents/repositories/credit-notes/void.test.ts > voidCreditNote > refuses to void unissued JMD 25,000.00 credit note in DRAFT status
    FAIL src/modules/documents/repositories/credit-notes/void.test.ts > voidCreditNote > refuses to void unissued JMD 25,000.00 credit note in PENDING_APPROVAL status
    AssertionError: expected { id: 'cn_a_draft' } to be null (at void.test.ts:328:27)
    AssertionError: expected { id: 'cn_a_pending' } to be null (at void.test.ts:328:27)
    Test Files  1 failed (1) | Tests  2 failed | 5 passed (7)
    ```
  - UI (`eight76 heavy --class test -- pnpm --filter @876/invoice-app exec vitest run "src/app/(app)/credit-notes/[creditNoteId]/page.test.tsx" --maxWorkers=1`):
    ```text
    FAIL src/app/(app)/credit-notes/[creditNoteId]/page.test.tsx > ... > hides Void for unissued DRAFT and PENDING_APPROVAL JMD credit notes while keeping it for issued notes in another org
    AssertionError: expected true to be false (at page.test.tsx:185:37 — canVoid was true for DRAFT)
    Test Files  1 failed (1) | Tests  1 failed | 2 passed (3)
    ```
- **Fix**:
  - `apps/billing-api/src/modules/documents/repositories/credit-notes/void.ts:44-56`: rejects `VOID`, `DRAFT`, and `PENDING_APPROVAL` before `assertOpenAccountingPeriod`, throwing `new CreditNoteMutationError('Only an issued credit note can be voided.', 409)` for `DRAFT` and `PENDING_APPROVAL`.
  - `apps/invoice/src/app/(app)/credit-notes/[creditNoteId]/page.tsx:105-110`: adds `view.status !== 'DRAFT' &&` to `canVoid` (alongside existing `view.status !== 'PENDING_APPROVAL'`, `view.status !== 'VOID'`).
- **Passing output**:
  - `apps/billing-api/src/modules/documents/repositories/credit-notes/void.test.ts`: `Test Files  1 passed (1) | Tests  7 passed (7)`
  - `apps/invoice/src/app/(app)/credit-notes/[creditNoteId]/page.test.tsx`: `Test Files  1 passed (1) | Tests  3 passed (3)`

---

### Rule 2 — Fixed late fee carries a currency and converts to the invoice currency at the active FX rate

**Agreed rule**: Fixed late fees are stored in an explicit currency (defaulting to the organization's base currency, e.g. JMD) and default to converting into the overdue invoice's currency using the active exchange rate on `asOf`. Organizations can configure the fixed late-fee currency and toggle foreign-currency conversion off (skipping mismatched invoices instead of charging raw minor units). Missing FX rates also skip safely with a once-per-invoice event while counting the skip on every run.

- **Tests**:
  - Table-driven JMD/USD worked examples (`JMD 5,000.00` on `USD 1,000.00 @ 158 -> USD 31.65`, `JMD 2,500.00` on `USD 100.00 @ 156.5 -> USD 15.97`, missing FX skip, and two-org settings isolation tests): `apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.currency.test.ts:297-625` (`it.each` at `:342-422`, explicit `late-fee-currency` two-org isolation at `:469-530`, `convert-fixed-late-fee: false` two-org isolation + repeat-run skip count at `:532-625`)
  - Regression test updated for new currency/module-state dependencies: `apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.test.ts`
- **First failing output** (run against unmodified code):
  ```text
  FAIL late-fee.currency.test.ts > assesses JMD 5,000.00 fixed fee converted to USD at 158 JMD/USD ...
    expected 500000n to be 3165n (late-fee.currency.test.ts:356:40 — charged USD 5,000.00 instead of USD 31.65)
  FAIL late-fee.currency.test.ts > assesses JMD 2,500.00 fixed fee converted to USD at 156.5 JMD/USD ...
    expected 250000n to be 1597n (late-fee.currency.test.ts:356:40 — charged USD 2,500.00 instead of USD 15.97)
  FAIL late-fee.currency.test.ts > skips a foreign-currency invoice when no exchange rate is available ...
    expected { created: 1, skipped: 0, hasMore: false } to equal { created: 0, skipped: 1, hasMore: false } (late-fee.currency.test.ts:402:20)
  Test Files  1 failed (1) | Tests  3 failed | 1 passed (4)
  ```
- **Fix**:
  - `packages/billing/src/modules.ts:19-34`: added tenant preferences `invoices.late-fee-currency` (string, default `''` -> organization base currency, maxLength 3) and `invoices.convert-fixed-late-fee` (boolean, default `true`).
  - `apps/billing-api/src/modules/module-state/module-state.repository.ts:179-208`, `module-state.service.ts:256-305`, `transaction-preferences.ts:94-126`, `index.ts`: added `resolveLateFeeCurrencySettings` and enabled-currency validation for `late-fee-currency`.
  - `apps/billing-api/src/modules/currencies/exchange-rates.service.ts:38-173` & `index.ts`: added `convertFromBaseMinorUnits` and `convertAmountBetweenCurrencies` (handles same-currency, direct rate, inverse rate, and single-rounding cross-currency via base currency) using unified `roundQuotient(..., roundingMode)`.
  - `apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.ts:50-241`: resolves tenant's `lateFeeCurrencySettings`, base currency, and `roundingMode`; converts fixed late fees at `asOf` when `convertToInvoiceCurrency` is `true`, or skips via `recordLateFeeSkipOnce` (emitting `billing.invoice.late_fee_skipped` once per invoice while returning `false` so `skipped` increments on every run).
- **Passing output**:
  - `late-fee.currency.test.ts`: `6 passed (6)` (part of `Test Files  7 passed (7) | Tests  59 passed (59)`)
  - `late-fee.test.ts`: `5 passed (5)`

---

### Rule 3 — Editing any material commercial term invalidates an approval and forces re-approval

**Agreed rule**: Approval fingerprints cover customer/vendor, currency, exchange rate, issue/due/expiry dates, terms, `paymentTermId`, tax behavior, document discount/shipping/adjustment, quote billing stages, credit-note targets/reason, expense payment account, and every line's item/variant/price/description/quantity/unit price/discount/tax rate/tax breakdown/total. Any material edit to a draft after approval invalidates the approval and returns HTTP 409 `billing/approval-required`.

- **Tests**:
  - Table-driven JMD 120,000.00 invoice edits (10 cases keeping total JMD 120,000.00 unchanged + Org B isolation), JMD 300,000.00 quote edits, legacy 32-char hash rejection, and 4-document-type submit-vs-gate fingerprint parity with runtime `Decimal` and `bigint` types: `apps/billing-api/src/modules/approvals/__tests__/approvals.content-hash.test.ts:385-964` (`it.each` at `:429-555`, legacy hash at `:603-648`, 4-type parity at `:650-963`)
  - Workflow integration tests for `finalizeInvoiceInTransaction` `paymentTermId` override rejection and quote email TOCTOU race (`sendDocumentEmail` -> `transitionQuoteWorkflow` blocking before PDF render or email delivery): `apps/billing-api/src/test/approvals.gate-integration.test.ts:290-476`
- **First failing output** (run against unmodified code, with mocked clock at `ISSUE_AT`):
  ```text
  FAIL approvals.content-hash.test.ts > invalidates an approved JMD 120,000.00 invoice when '<all 10 cases>' and leaves Org B unaffected
  FAIL approvals.content-hash.test.ts > invalidates an approved JMD 300,000.00 quote when expiry date, terms, or billing stages change
  AssertionError: expected { allowed: true } to match object { allowed: false, code: 'billing/approval-required', status: 409 }
    at approvals.content-hash.test.ts:541:29 and :595:7
  Test Files  1 failed (1) | Tests  11 failed (11)
  ```
- **Fix**:
  - `apps/billing-api/src/modules/approvals/approvals.service.ts:42-265,339-407,784,919-1167`: replaced `sha256(currency:total).slice(0, 32)` with canonical JSON SHA-256 fingerprint (`idempotencyHash`) over all material fields, normalizing decimal strings, `bigint`/number timestamps, optional amounts, line ordering, multi-tax ordering, and quote billing stages; `checkDocumentApprovalGate` uses the caller's full snapshot (or reloads persisted snapshot if lines omitted).
  - `apps/billing-api/src/modules/approvals/approvals.repository.ts:62-120,264-565,764-806`: expanded `findDocumentSnapshot` across `INVOICE`, `QUOTE`, `CREDIT_NOTE`, and `EXPENSE` to load all material header, line, tax, and billing-stage fields; scoped `updateRequestTx` by `tenantId` and threw `AppHttpError` 404 (`billing/approval-not-found`) instead of plain `Error` when missing.
  - `apps/billing-api/src/modules/approvals/index.ts:11-16`: exported snapshot types.
  - Callers updated to pass full snapshots to the approval gate:
    - `apps/billing-api/src/modules/documents/repositories/invoice-workflow.ts:19-46` & `workflows/finalize-invoice.ts:252-274`
    - `apps/billing-api/src/modules/documents/repositories/quote-workflow.ts:33-75` & `workflows/transition-quote.ts:115-133`
    - `apps/billing-api/src/modules/documents/repositories/document-email-sources.ts:62-230` & `document-email.service.ts:494-557` (calls `documentEmailSources.quoteTransaction` unconditionally; `deliver` still runs `beforePdfRender -> recordLifecycleSend -> transitionQuoteWorkflow` inside its `Serializable` transaction before PDF render or email delivery)
    - `apps/billing-api/src/modules/documents/repositories/credit-notes/create.ts:114-160` (passes `exchangeRate: null`, no nonexistent `exchangeRateOverride`) & `credit-notes/issue.ts:35-92`
    - `apps/billing-api/src/modules/expenses/expense-posting.service.ts:325-342`
- **Passing output**:
  - `approvals.content-hash.test.ts`: `13 passed (13)`
  - `src/test/approvals.gate-integration.test.ts`: `2 passed (2)`
  - `approvals.service.test.ts`, `approvals.routes.test.ts`, `document-email.service.test.ts`, `invoice-workflows.test.ts`, `transition-quote.test.ts`, `expense-posting.service.test.ts`: all passed.

---

### Rule 4 — Document-level discount cannot exceed net subtotal after line discounts and reduces tax by default (configurable per organization)

**Agreed rule**:
1. Fixed cap (in both modes): `discountAmount <= subtotalAmount - lineDiscountAmount`. Exceeding the remaining net subtotal returns `billing/document-discount-exceeds-subtotal` (422).
2. Timing setting (default `before-tax`, configurable per org to `after-tax`): under `before-tax`, the document discount is allocated proportionally across lines (Largest Remainder / Hamilton method) before computing line taxes; under `after-tax`, line taxes remain unchanged while the net-subtotal cap is still enforced.

> **Accountant confirmation note (required)**: Jamaica General Consumption Tax (GCT) treatment for document-level discounts requires confirmation from a Jamaican accountant before launch. The agreed default (`before-tax`) is implemented and live, and organizations can switch to `after-tax` via `general.document-discount-timing` without a code deploy if accounting guidance differs.

- **Tests**:
  - Core table-driven JMD worked examples (cap rejections: JMD 100k - 40k line - 80k doc; JMD 10k - 6k line - 4.6k doc; JMD 10k - 6k line - 5k doc; pre-tax GCT reduction: JMD 100k - 40k line - 60k doc -> JMD 0 GCT / JMD 0 total; JMD 10k - 2k doc @ 15% GCT -> JMD 1,200 GCT / JMD 9,200 total; multi-line 60% taxable / 40% untaxed): `packages/core/src/lib/money/document-discount-tax.test.ts:8-156`
  - End-to-end `invoices.create` two-organization isolation test (Org A default `before-tax` vs Org B `after-tax`, verifying persisted header AND line `taxAmount` + cap in both modes): `apps/billing-api/src/modules/documents/repositories/invoices/document-discount.test.ts:151-285`
- **First failing output** (run against unmodified code):
  ```text
  FAIL document-discount-tax.test.ts > rejects JMD 80,000.00 doc discount after JMD 40,000.00 line discount on JMD 100,000.00
    expected 'billing/negative-document-total' to be 'billing/document-discount-exceeds-subtotal' (document-discount-tax.test.ts:59:26)
  FAIL document-discount-tax.test.ts > rejects JMD 4,600.00 doc discount after JMD 6,000.00 line discount on JMD 10,000.00 (even with JMD 600.00 GCT)
    expected { totalAmount: 0n, taxAmount: 60000n, ... } to be null (document-discount-tax.test.ts:58:25)
  FAIL document-discount-tax.test.ts > rejects JMD 5,000.00 doc discount after JMD 6,000.00 line discount on JMD 10,000.00
    expected 'billing/negative-document-total' to be 'billing/document-discount-exceeds-subtotal' (document-discount-tax.test.ts:59:26)
  FAIL document-discount-tax.test.ts > JMD 60,000.00 doc discount on JMD 60,000.00 net subtotal @ 15% GCT
    expected taxAmount 900000n to be 0n (document-discount-tax.test.ts:130:38)
  FAIL document-discount-tax.test.ts > JMD 2,000.00 doc discount on JMD 10,000.00 @ 15% GCT
    expected taxAmount 150000n to be 120000n (document-discount-tax.test.ts:130:38)
  FAIL document-discount-tax.test.ts > multi-line JMD 10,000.00 doc discount across 60% taxable / 40% untaxed
    expected taxAmount 900000n to be 810000n (document-discount-tax.test.ts:130:38)
  Test Files  1 failed (1) | Tests  6 failed (6)
  ```
- **Fix**:
  - `packages/core/src/lib/money/document-totals.ts:393-604`: added `DocumentDiscountTiming`, `allocateDocumentDiscount`, net-subtotal cap check (`discountAmount > subtotalAmount - lineDiscountAmount`), and `before-tax` proportional allocation + line/multi-tax recomputation (preserving manual tax overrides when no rate/taxes are supplied). Verified journal accounting identity (`sales-posting.ts:329-375`) balances DEBIT = CREDIT to the cent in both modes.
  - `packages/billing/src/modules.ts:276-285` & `apps/billing-api/src/modules/module-state/{module-state.repository.ts,transaction-preferences.ts,index.ts}`: added `general.document-discount-timing` (`'before-tax' | 'after-tax'`, default `'before-tax'`) and `resolveDocumentDiscountTiming`.
  - `apps/billing-api/src/modules/commercial-lines/resolve.ts:293-310`: attaches `taxRate`/`taxes` onto `lineAmounts` for rate-driven lines (leaving manual tax overrides untouched).
  - `apps/billing-api/src/modules/documents/repositories/documents/lines.ts:34-68`: added `applyDocumentTotalsToPrepared` so recomputed `taxAmount`, `totalAmount`, and multi-tax `lineTaxes` persist onto lines and headers (fixing stale pre-discount `taxAmount` persistence in `invoices/create.ts`, `invoices/update.ts`, and `workflows/create-sales-receipt.ts`).
  - Wired `resolveDocumentDiscountTiming` into `invoices/create.ts:546-695`, `invoices/update.ts:191-261`, `recurring-invoices.repository.ts:111-145`, `workflows/create-sales-receipt.ts:396-445`, and `packages/invoice/src/react/document/document-line-items-editor.tsx:254-530`.
- **Passing output**:
  - `packages/core`: `document-totals.test.ts` + `document-discount-tax.test.ts`: `Test Files  2 passed (2) | Tests  107 passed (107)`
  - `apps/billing-api/src/modules/documents/repositories/invoices/document-discount.test.ts`: `Test Files  1 passed (1) | Tests  3 passed (3)`
  - `packages/invoice`: `document-line-items-editor.test.tsx` + `document-line-payload.test.ts`: `Test Files  2 passed (2) | Tests  85 passed (85)`

---

### Rule 5 — One rounding mode everywhere (half-up by default, configurable per organization)

**Agreed rule**: All monetary rounding across documents, percentage discounts, tax, late fees, subscriptions, and FX conversion uses one shared `roundQuotient` helper defaulting to `half-up` (`0.5` rounds away from zero), with a per-organization setting supporting `half-up` (default), `half-even`, and `truncate`.

*(Note: On `main`, `resolvePercentageDiscount` in `packages/core/src/lib/money/document-totals.ts` truncated toward zero while `billing-engine`, `late-fee.ts`, and `subscriptions` hardcoded half-up. All modules now share `roundQuotient(..., roundingMode)` with default `'half-up'`.)*

- **Tests**:
  - Cross-module JMD worked examples (`10% of JMD 100.05 -> 10.01`, `10% of JMD 100.15 -> 10.02`, `12.5% of JMD 101.01 -> 12.63`, `33.33% of JMD 0.03 -> 0.01`), explicit `half-up` / `half-even` / `truncate` parity across all modules, and two-organization isolation (`resolveRoundingMode` + end-to-end `assessLateFees` with Org A `half-even` -> `JMD 10.00` vs Org B default `half-up` -> `JMD 10.01`): originally created at `apps/billing-api/src/modules/billing-engine/__tests__/rounding-consistency.test.ts` for the failing run, then moved to `apps/billing-api/src/test/rounding-consistency.test.ts:108-334` to comply with `depcruise` `module-boundary` rules for cross-module tests.
  - Updated `packages/core/src/lib/money/document-totals.test.ts` for default half-up plus explicit `'truncate'` and `'half-even'`.
- **First failing output** (run against unmodified code):
  ```text
  FAIL src/modules/billing-engine/__tests__/rounding-consistency.test.ts (4 failed)
    10% of JMD 100.05: expected 1000n to be 1001n (at :56:62 — resolvePercentageDiscount truncated)
    10% of JMD 100.15: expected 1001n to be 1002n (at :56:62)
    12.5% of JMD 101.01: expected 1262n to be 1263n (at :56:62)
    33.33% of JMD 0.03: expected 0n to be 1n (at :56:62)
  Test Files  1 failed (1) | Tests  4 failed (4)
  ```
- **Fix**:
  - `packages/core/src/lib/money/document-totals.ts:45-315`: added `RoundingMode`, `DEFAULT_ROUNDING_MODE = 'half-up'`, and `roundQuotient`; updated `calculateLineSubtotal`, `resolvePercentageDiscount` (fixed truncation bug), `calculateTax`, `calculateLineTaxes`, and `calculateDocumentTotals` to accept `roundingMode = 'half-up'`.
  - `packages/billing/src/modules.ts:287-297` & `apps/billing-api/src/modules/module-state/{module-state.repository.ts,transaction-preferences.ts,index.ts}`: added `general.rounding-mode` (`'half-up' | 'half-even' | 'truncate'`, default `'half-up'`) and `resolveRoundingMode`.
  - Unified all calculation modules on `roundQuotient(..., roundingMode)`: `billing-engine/calculations.ts`, `currencies/exchange-rates.service.ts`, `documents/repositories/invoice-preferences/late-fee.ts`, `documents/repositories/credit-notes/{shared.ts,create.ts}`, `commercial-lines/resolve.ts`, `documents/repositories/{documents/lines.ts,invoices/create.ts,invoices/update.ts,quotes/create.ts,recurring-invoices.repository.ts}`, `documents/workflows/create-sales-receipt.ts`, `subscriptions/repositories/{calculations.ts,renewal-pricing.ts,amounts.ts,preview.ts,bill.ts}`, and `packages/invoice/src/react/document/document-line-items-editor.tsx`.
- **Passing output**:
  - `apps/billing-api/src/test/rounding-consistency.test.ts`: `11 passed (11)` (part of `Test Files  7 passed (7) | Tests  59 passed (59)`)
  - `apps/billing-api/src/modules/billing-engine/__tests__/python-financial-parity.test.ts`: passed unchanged.

---

## Property-Based Tests (`fast-check`)

- Confirmed no property-testing library (`fast-check`, `jsverify`, etc.) was installed in the workspace.
- Added `fast-check` as a `devDependency` of `apps/billing-api` via `pnpm --filter @876/billing-api add -D fast-check` (updated `apps/billing-api/package.json` and `pnpm-lock.yaml`).
- Test suite: `apps/billing-api/src/test/document-totals.property.test.ts:64-380` (6 properties, 1,650 randomized runs total):
  1. `allocateDocumentDiscount` conservation (`sum(alloc) === totalDiscount`), bounds (`0 <= alloc[i] <= lineNet[i]`), and zero-weight line invariant (300 runs).
  2. `calculateDocumentTotals` non-negative total invariant, net-subtotal discount cap in both `before-tax` and `after-tax` timings, line-to-header rollup sums, and journal `DEBIT === CREDIT` identity matching `sales-posting.ts` (300 runs).
  3. `before-tax` tax `<=` `after-tax` tax for all non-negative rates, and full 100% net-subtotal discount yielding zero tax and zero total under `before-tax` (250 runs).
  4. Negative adjustment boundary: exact `-base.totalAmount` accepted with `totalAmount === 0n`; any amount below zero rejected with `billing/negative-document-total` (200 runs).
  5. Cross-module rounding agreement across `resolvePercentageDiscount`, `calculateLineSubtotal`, `calculateTax`, `billing-engine` (`calculateDiscount`, `calculateLateFee`, `adjustRenewalAmount`), `late-fee` (`calculateLateFee`), and `subscriptions` (`calculateDiscount`, `calculateTax`, `adjustRenewalAmount`) across all three rounding modes (`half-up`, `half-even`, `truncate`) (300 runs).
  6. `roundQuotient` sign symmetry (`round(-n, d, m) === -round(n, d, m)`) and monotonicity (`truncate <= half-even <= half-up`, spread `<= 1n`) (300 runs).
- **Result**: `6 passed (6)`, **0 counterexamples found**.

---

## Settings Architecture & Two-Organization Isolation

All three settings fit the existing tenant-scoped `ModulePreference` system (`billing_module_preferences` table + `packages/billing/src/modules.ts` catalog + `/api/v1/modules/:moduleKey/preferences`), requiring **no Prisma schema changes** and **no v1 OpenAPI contract changes**:

| Rule | Module | Key | Type | Default | Validation / Enforcement | Two-Org Isolation Proof |
| ---- | ------ | --- | ---- | ------- | ------------------------ | ----------------------- |
| 2 | `invoices` | `late-fee-currency` | `string` (max 3) | `''` (tenant base currency) | Validated as enabled 3-letter tenant currency in `module-state.service.ts:256-305` | `late-fee.currency.test.ts:469-530` |
| 2 | `invoices` | `convert-fixed-late-fee` | `boolean` | `true` | Controls FX conversion vs skip in `late-fee.ts:195-235` | `late-fee.currency.test.ts:532-625` |
| 4 | `general` | `document-discount-timing` | `enum` (`before-tax` \| `after-tax`) | `'before-tax'` | Enforced in `calculateDocumentTotals` via `resolveDocumentDiscountTiming` | `document-discount.test.ts:158-221` |
| 5 | `general` | `rounding-mode` | `enum` (`half-up` \| `half-even` \| `truncate`) | `'half-up'` | Enforced across all monetary calculators via `resolveRoundingMode` | `src/test/rounding-consistency.test.ts:267-334` |

`packages/billing/src/settings-catalog.test.ts` updated and passing (`13 passed (13)`).

---

## Parked Patch Audit (`/root/backups/876-billing-parked-2026-11-26.patch`) & Review Notes

### What Was Taken (and Fixed per `reports/audit/review-billing-behaviour.md`)
- **INV-218 (Credit-note void guard)**: Took the repository guard (`void.ts`) and UI `canVoid` fix (`apps/invoice/src/app/(app)/credit-notes/[creditNoteId]/page.tsx`). Fixed review note #7 TS narrowing in `void.test.ts`.
- **INV-219 (Approval content hash & callers)**: Took the canonical fingerprint (`approvals.service.ts`), expanded `findDocumentSnapshot` (`approvals.repository.ts`), tenant-scoped `updateRule` / `updateRequestTx`, and full-snapshot gate calls in `invoice-workflow.ts`, `finalize-invoice.ts`, `quote-workflow.ts`, `transition-quote.ts`, `document-email-sources.ts`, `document-email.service.ts`, `credit-notes/create.ts`, `credit-notes/issue.ts`, and `expense-posting.service.ts`, applying **every** review note fix:
  - **Review note #1**: Removed the `typeof documentEmailSources.quoteTransaction === 'function'` fallback in `document-email.service.ts`; called `quoteTransaction` directly and updated test mocks.
  - **Review note #2**: Verified `deliver()` invokes `beforePdfRender -> recordLifecycleSend -> transitionQuoteWorkflow('send')` atomically inside a `Serializable` transaction before PDF rendering or email delivery, and added an integration race test (`src/test/approvals.gate-integration.test.ts:388-476`).
  - **Review note #3**: **Left out** `contentMatchesCurrent` on `approvals.schemas.ts` / `approvals.serializers.ts` and the N+1 `findDocumentSnapshot` loop in `approvalsService.listRequests` / `retrieveRequest`.
  - **Review note #4**: Added 4-document-type submit-vs-gate fingerprint parity test with runtime `Decimal` and `bigint` values (`approvals.content-hash.test.ts:650-963`) plus `finalizeInvoiceInTransaction` `paymentTermId` override test (`src/test/approvals.gate-integration.test.ts:299-386`).
  - **Review note #5**: In `late-fee.ts`, skipped foreign-currency invoices always return `false` so `skipped` increments on every run while `billing.invoice.late_fee_skipped` is emitted only once per invoice (`late-fee.currency.test.ts:588-612`).
  - **Review note #6**: `approvalsRepository.updateRequestTx` throws `AppHttpError` 404 (`billing/approval-not-found`) instead of plain `Error` (500).
  - **Review note #7**: In `credit-notes/create.ts`, passed `exchangeRate: null` instead of nonexistent `params.exchangeRateOverride` (eliminating TS2339).

### What Was Intentionally Left Behind
- All OpenAPI / v1 contract manifest / schema description / route changes (Phase 9 scope — `api:contract:check` remains at 0 mismatches).
- All INV-220 / INV-221 / INV-222 changes (`onInvoicePaid` hook in `finalize-invoice.ts`, expense billing status transitions, credit-note/expense unrelated fixes).
- `approvals.schemas.ts` / `approvals.serializers.ts` `contentMatchesCurrent` field (avoided contract drift and N+1 query).
- Any Prisma schema migrations (none needed because `ModulePreference` cleanly covers Rules 2, 4, and 5).

---

## INV Issues to File (No MCP Writes Performed)

1. **Draft / pending-approval credit-note deletion (`DELETE /api/v1/credit-notes/:id` + UI action)**: Rule 1 blocks voiding unissued credit notes; deleting a draft credit note requires a new API endpoint, repository method, SDK method, and Invoice UI button, which modifies the frozen v1 OpenAPI contract and belongs in its own tracked INV issue (or Phase 9 contract batch).
2. **Invoice Settings UI controls for Rules 2, 4, and 5**: Backend module preferences (`invoices.late-fee-currency`, `invoices.convert-fixed-late-fee`, `general.document-discount-timing`, `general.rounding-mode`) are validated, exposed through `/api/v1/modules/:moduleKey/preferences`, and enforced in Billing. File an INV issue to expose controls for these four preferences in `apps/invoice` Settings (and decide whether `late-fee-currency` / `convert-fixed-late-fee` should also be mirrored in `PUT /api/v1/invoice-preferences` in a future contract revision).
3. **Accountant sign-off on Jamaica GCT for document-level discounts (Rule 4)**: Confirm with a Jamaican accountant whether `before-tax` (current default) or `after-tax` is required for standard Jamaica GCT invoicing; toggle default only if advised.
4. **Pre-existing repo health issues observed (not introduced by this branch)**:
   - `packages/core`: 10 pre-existing TypeScript errors in `src/access/*.test.ts` (missing required `addons` field on `AccessContext` fixtures).
   - `apps/billing-api`: 158 pre-existing `depcruise` (`boundaries`) violations on `main` (this branch introduced 0 new violations).

---

## Verification Matrix

| Check | Command | Result | Status |
| ----- | ------- | ------ | ------ |
| Core money & Rule 4/5 tests | `eight76 heavy --class test -- pnpm --filter @876/core exec vitest run src/lib/money/document-totals.test.ts src/lib/money/document-discount-tax.test.ts --maxWorkers=1` | `Test Files  2 passed (2) \| Tests  107 passed (107)` | Observed |
| Settings catalog test | `eight76 heavy --class test -- pnpm --filter @876/billing exec vitest run src/settings-catalog.test.ts --maxWorkers=1` | `Test Files  1 passed (1) \| Tests  13 passed (13)` | Observed |
| Invoice line-item editor tests | `eight76 heavy --class test -- pnpm --filter @876/invoice exec vitest run src/react/document/document-line-items-editor.test.tsx src/react/document/document-line-payload.test.ts --maxWorkers=1` | `Test Files  2 passed (2) \| Tests  85 passed (85)` | Observed |
| Invoice app Rule 1 UI test | `eight76 heavy --class test -- pnpm --filter @876/invoice-app exec vitest run "src/app/(app)/credit-notes/[creditNoteId]/page.test.tsx" --maxWorkers=1` | `Test Files  1 passed (1) \| Tests  3 passed (3)` | Observed |
| Billing API regression suite (19 passing files from 23-file run) | `eight76 heavy --class test -- pnpm --filter @876/billing-api exec vitest run <23 test files> --maxWorkers=1` | 19/23 files (`void.test.ts`, `late-fee.test.ts`, `approvals.service.test.ts`, `approvals.routes.test.ts`, `python-financial-parity.test.ts`, `module-state.routes.test.ts`, `document-email.service.test.ts`, `invoice-workflows.test.ts`, `transition-quote.test.ts`, `expense-posting.service.test.ts`, `create-quote.test.ts`, `create-sales-receipt.test.ts`, `recurring-invoices.repository.test.ts`, `billing-project-links.test.ts`, `credit-note-activity.test.ts`, `bill.test.ts`, etc.) passed (`435 passed`) | Observed |
| Billing API fixed + moved Rules 2–5 & property tests (7 files) | `eight76 heavy --class check --key 07b-verify -- pnpm --filter @876/billing-api exec vitest run src/modules/approvals/__tests__/approvals.content-hash.test.ts src/modules/documents/repositories/invoice-preferences/late-fee.currency.test.ts src/modules/documents/repositories/invoices/document-discount.test.ts src/modules/documents/repositories/invoices/update.test.ts src/test/document-totals.property.test.ts src/test/rounding-consistency.test.ts src/test/approvals.gate-integration.test.ts --maxWorkers=1` | `Test Files  7 passed (7) \| Tests  59 passed (59)` | Observed |
| Billing API email & gate re-check after lint cleanup | `eight76 heavy --class check --key 07b-bapi-tsc -- pnpm --filter @876/billing-api exec vitest run src/modules/documents/document-email.service.test.ts src/test/approvals.gate-integration.test.ts --maxWorkers=1` | `Test Files  2 passed (2) \| Tests  85 passed (85)` | Observed |
| Billing API `document-discount.test.ts` re-check after TS narrowing fix | `eight76 heavy --class check --key 07b-bapi-tsc-final -- pnpm --filter @876/billing-api exec vitest run src/modules/documents/repositories/invoices/document-discount.test.ts --maxWorkers=1` | `Test Files  1 passed (1) \| Tests  3 passed (3)` | Observed |
| Frozen OpenAPI & manifest contract check | `eight76 heavy --class check --key 07b-checks -- env NODE_ENV=test API_876_SECRET_KEY=contract-check-secret pnpm --filter @876/billing-api api:contract:check` | `Frozen operations: 729; Express operations: 783` — **0 mismatches** across metadata, schemas, operations, status codes, requests, and responses | Observed |
| Typecheck `@876/billing-api` | `eight76 heavy --class check --key 07b-bapi-tsc-final -- env NODE_OPTIONS=--max-old-space-size=6144 pnpm --filter @876/billing-api typecheck` | Exit 0 (`tsc --noEmit` — **0 errors**) | Observed |
| Typecheck `@876/billing` | `eight76 heavy --class check --key 07b-lint -- pnpm --filter @876/billing typecheck` | Exit 0 (**0 errors**) | Observed |
| Typecheck `@876/invoice` | `eight76 heavy --class check --key 07b-lint -- pnpm --filter @876/invoice typecheck` | Exit 0 (**0 errors**) | Observed |
| Typecheck `@876/core` | `eight76 heavy --class check --key 07b-checks -- pnpm --filter @876/core typecheck` | Exit 2 — 10 pre-existing errors in unrelated `src/access/*.test.ts`; **0 errors** in `src/lib/money/` | Observed |
| ESLint on changed files only (all 5 packages) | `eight76 heavy --class check --key 07b-lint -- ... eslint <changed files>` + re-run on `document-email.service.ts` & `document-discount.test.ts` | Exit 0 across all 5 packages (**0 errors**; 0 warnings in new code; 2 pre-existing unused-var warnings on untouched functions in `exchange-rates.service.ts:176` and `quotes/create.ts:143`) | Observed |
| Module boundaries (`depcruise`) | `eight76 heavy --class check --key 07b-lint -- pnpm --filter @876/billing-api boundaries` | 158 pre-existing violations on `main`; **0 new violations** from changed/added files (down from 165 after moving 3 cross-module test suites to `src/test/`) | Observed |
| 876 Projects `docs.check` (dry run) | `projects_workflow(name: "docs.check", dryRun: true, input: { paths: <63 changed paths> })` | `docs.check: previewed` (dry run; no MCP writes performed per brief) | Observed |
| Local DB integration suites (`postgres`) | — | Not run — no local Postgres instance listening on `127.0.0.1:5432` and no Prisma schema changes were needed | Not run |
