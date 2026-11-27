# Invoice Defects Report

Branch: `fix/invoice-survey-defects`
Scope: `apps/billing-api/src`, `packages/billing/src`, and owner-visible fixes in `apps/invoice/src`. No Prisma schema changes, no database connections, no commits/pushes/stashes/resets, no `tsc`.

---

## 1. INV-218 — Refuse voiding unissued credit notes

### Proof before
- Credit posting ownership established:
  - `apps/billing-api/src/modules/documents/repositories/credit-notes/record.ts` only posts `postCreditNoteIssuedJournal`, sets `balanceAmount = totalAmount`, writes the `CREDIT_NOTE_ISSUED` (CREDIT) ledger entry, and calls `recomputeCustomerAr` when `status === 'OPEN'`. `DRAFT` credit notes have `balanceAmount = 0n`, `journalEntryId = null`, and no ledger credit.
  - `apps/billing-api/src/modules/documents/repositories/credit-notes/issue.ts` transitions `DRAFT -> OPEN` and writes the `CREDIT_NOTE_ISSUED` (CREDIT) ledger entry.
  - `apps/billing-api/src/modules/subscriptions/repositories/credits.ts` creates directly as `OPEN` and writes `CREDIT_NOTE_ISSUED` (CREDIT).
  - `approvals.service.ts` moves unissued notes between `DRAFT` and `PENDING_APPROVAL` without posting any ledger entry.
  - Therefore only `OPEN` and `CLOSED` credit notes were ever issued; `DRAFT` and `PENDING_APPROVAL` notes were never issued.
- Failing test before fix:
  - `pnpm --filter @876/billing-api exec vitest run src/modules/documents/repositories/credit-notes/void.test.ts --maxWorkers=1` — **2 failed | 2 passed (4)**. Calling `voidCreditNote` on `DRAFT` (`cn_a_draft`) and `PENDING_APPROVAL` (`cn_a_pending`) returned `{ id: 'cn_a_draft' }` and `{ id: 'cn_a_pending' }` instead of rejecting, mutating them to `VOID` and posting a spurious `CREDIT_NOTE_VOIDED` debit.
  - `pnpm --dir apps/invoice exec vitest run "src/app/(app)/credit-notes/[creditNoteId]/page.test.tsx" --maxWorkers=1` — **1 failed | 2 passed (3)**. `CreditNoteDetailPage` passed `canVoid={true}` for a `DRAFT` credit note.

### Change
- `apps/billing-api/src/modules/documents/repositories/credit-notes/void.ts`: Rejected `DRAFT` and `PENDING_APPROVAL` credit notes with `CreditNoteMutationError('Only an issued credit note can be voided.', 409)` before any accounting-period check or mutation. Voiding of issued (`OPEN` / `CLOSED`) notes is unchanged; no delete endpoint was added.
- `apps/invoice/src/app/(app)/credit-notes/[creditNoteId]/page.tsx`: Excluded `view.status === 'DRAFT'` from `canVoid` (owner-visible action guard).
- Tests added/updated (each verifying a second organization remains unaffected):
  - `apps/billing-api/src/modules/documents/repositories/credit-notes/void.test.ts`
  - `apps/invoice/src/app/(app)/credit-notes/[creditNoteId]/page.test.tsx`

### Proof after
- `pnpm --filter @876/billing-api exec vitest run src/modules/documents/repositories/credit-notes/void.test.ts --maxWorkers=1` — **4 passed (4)** (observed).
- `pnpm --filter @876/billing-api exec vitest run src/modules/documents/__tests__/credit-note-activity.test.ts --maxWorkers=1` — **5 passed (5)** (observed).
- `pnpm --dir apps/invoice exec vitest run "src/app/(app)/credit-notes/[creditNoteId]/page.test.tsx" --maxWorkers=1` — **3 passed (3)** (observed).

### Anything left
- None.

---

## 2. INV-219 — Expand `computeDocumentContentHash` to cover material commercial terms

### Proof before
- `computeDocumentContentHash` in `apps/billing-api/src/modules/approvals/approvals.service.ts` hashed only `${currency.toUpperCase()}:${totalAmount.toString()}` (truncated to 32 hex chars).
- Failing test before fix:
  - `pnpm --filter @876/billing-api exec vitest run src/modules/approvals/__tests__/approvals.content-hash.test.ts --maxWorkers=1` — **3 failed (3)**.
    1. Mutating `customerId`, line composition/pricing (same total), `issueAt`, `dueAt`, `terms`, `paymentTermId`, header `discountAmount`, or line `discountAmount` after approval all returned `{ allowed: true }` instead of `{ allowed: false, code: 'billing/approval-required', status: 409 }`.
    2. Extending a quote's `expiresAt` after approval returned `{ allowed: true }`.
    3. An existing `APPROVED` request stored with the legacy 32-char `sha256("USD:150000").slice(0, 32)` fingerprint returned `{ allowed: true }` instead of requiring re-approval.

### Change
- `apps/billing-api/src/modules/approvals/approvals.service.ts` & `apps/billing-api/src/modules/approvals/index.ts`:
  - Replaced `computeDocumentContentHash(currency, totalAmount)` with structured `computeDocumentContentHash(input: DocumentContentHashInput)` reusing Billing's canonical JSON hashing (`canonicalizeJson` and `idempotencyHash` from `@/platform/idempotency`).
  - Fingerprint covers `currency`, `totalAmount`, `customerId`, `vendorId`, `issueAt`, `dueAt`, `expiresAt`, `terms`, `paymentTermId`, `discountAmount`, `shippingAmount`, `adjustmentAmount`, and stably ordered normalized `lines` (sorted by `position` ascending when present and canonical line JSON tie-breaker/primary key when absent; decimals normalized so e.g. `'1.0000'` equals `'1'`).
  - Produces a 64-char SHA-256 hex digest over the canonical JSON object, so legacy 32-char `CURRENCY:TOTAL` approvals never match and must be re-approved.
  - Updated `checkDocumentApprovalGate` / `assertDocumentApproved` to accept `ApprovalGateDocumentSnapshot` and fall back to `approvalsRepository.findDocumentSnapshot` when a caller (such as `document-email.service.ts`) does not already have lines loaded.
- `apps/billing-api/src/modules/approvals/approvals.repository.ts`: Expanded `findDocumentSnapshot` for `INVOICE`, `QUOTE`, `CREDIT_NOTE`, and `EXPENSE` to load customer/vendor, dates (`issueAt`, `dueAt`, `expiresAt`, `expenseDate`), `terms`, `paymentTermId`, header amounts/discounts, and ordered lines.
- Updated all approval-gate callers to pass full snapshots:
  - `apps/billing-api/src/modules/documents/repositories/invoice-workflow.ts` (`findInvoiceForFinalize`) and `apps/billing-api/src/modules/documents/workflows/finalize-invoice.ts` (including `paymentTermId: params.paymentTermId ?? invoice.paymentTermId`)
  - `apps/billing-api/src/modules/documents/repositories/quote-workflow.ts` (`findQuoteForLifecycle`) and `apps/billing-api/src/modules/documents/workflows/transition-quote.ts`
  - `apps/billing-api/src/modules/documents/repositories/credit-notes/issue.ts` and `apps/billing-api/src/modules/documents/repositories/credit-notes/create.ts`
  - `apps/billing-api/src/modules/expenses/expense-posting.service.ts`
- Tests added/updated (two-organization isolation verified):
  - `apps/billing-api/src/modules/approvals/__tests__/approvals.content-hash.test.ts`
  - `apps/billing-api/src/modules/approvals/__tests__/approvals.service.test.ts`
  - `apps/billing-api/src/modules/approvals/__tests__/approvals.routes.test.ts`

### Proof after
- `pnpm --filter @876/billing-api exec vitest run src/modules/approvals/__tests__/approvals.content-hash.test.ts --maxWorkers=1` — **3 passed (3)** (observed).
- `pnpm --filter @876/billing-api exec vitest run src/modules/approvals/__tests__/approvals.service.test.ts --maxWorkers=1` — **11 passed (11)** (observed).
- `pnpm --filter @876/billing-api exec vitest run src/modules/approvals/__tests__/approvals.routes.test.ts --maxWorkers=1` — **5 passed (5)** (observed).
- `pnpm --filter @876/billing-api exec vitest run src/modules/documents/workflows/invoice-workflows.test.ts --maxWorkers=1` — **30 passed (30)** (observed).
- `pnpm --filter @876/billing-api exec vitest run src/modules/documents/workflows/transition-quote.test.ts --maxWorkers=1` — **10 passed (10)** (observed).
- `pnpm --filter @876/billing-api exec vitest run src/modules/expenses/__tests__/expense-posting.service.test.ts --maxWorkers=1` — **40 passed (40)** (observed).

### Anything left
- Note: `apps/invoice/src/app/(app)/_components/document-approval-bar.tsx` still displays a local optimistic "Approved" badge based on `documentCurrency` and `documentTotalAmount` because the serialized `ApprovalRequest` API contract does not expose `documentContentHash` or a server-computed stale flag; the Billing API approval gate enforces the full content hash authoritatively on finalize/send/issue/post.

---

## 3. INV-220 — Restrict fixed late fees to the organization's base currency and record skip reasons

### Proof before
- `assessLateFees` in `apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.ts` applied `preference.lateFeeAmount` verbatim to overdue invoices in any currency without checking the organization's base currency.
- Failing test before fix:
  - `pnpm --filter @876/billing-api exec vitest run src/modules/documents/repositories/invoice-preferences/late-fee.currency.test.ts --maxWorkers=1` — **1 failed | 1 passed (2)**. For Org A (base currency `JMD`, `FIXED` fee `500n`), `assessLateFees` returned `{ created: 2, skipped: 0, hasMore: false }`, creating a 500-minor-unit USD late-fee invoice on the overdue USD invoice instead of skipping it and recording the reason.

### Change
- `apps/billing-api/src/modules/currencies/index.ts`: Exported `findBaseCurrency` from the currencies module public API.
- `apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.ts`:
  - When `preference.lateFeeCalculationType === 'FIXED'`, resolves the tenant's base currency via `findBaseCurrency(tenantId)`.
  - Inside the per-invoice transaction, skips any invoice whose currency does not match `baseCurrency`, recording:
    1. A durable `billing.invoice.late_fee_skipped` billing activity event (`recordBillingEvent`) with `reason: 'currency_mismatch'`, `invoiceCurrency`, `baseCurrency`, `invoiceId`, `number`, and `calculationType`.
    2. A structured info log via `getLogger('documents').info(...)`.
    3. A `skippedReasons` entry on the run summary (`LateFeeRun.skippedReasons`) when skips occur.
  - `PERCENTAGE` late fees are completely unchanged and continue to assess all currencies.
  - No Prisma schema changes were made.
- `apps/billing-api/src/modules/documents/schemas/invoice-preference.ts`, `packages/billing/src/types/invoice.ts`, `packages/billing/src/types/invoice.schema.ts`, `packages/billing/src/types/index.ts`: Added `LateFeeSkipReason`, `LateFeeSkipRecord`, `LateFeeSkipRecordSchema`, and optional `skippedReasons` on `LateFeeRun` / `LateFeeRunSchema`.
- `apps/invoice/src/app/(app)/settings/preferences/_components/preferences-panels.tsx`: Owner-visible notice showing which overdue invoices were skipped due to fixed-fee currency mismatch after running on-demand assessment.
- Tests added/updated (two-organization isolation verified):
  - `apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.currency.test.ts`
  - `apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.test.ts`
  - `packages/billing/src/types/invoice.schema.test.ts`
  - `apps/invoice/src/app/(app)/settings/preferences/_components/preferences-panels.test.tsx`

### Proof after
- `pnpm --filter @876/billing-api exec vitest run src/modules/documents/repositories/invoice-preferences/late-fee.currency.test.ts --maxWorkers=1` — **2 passed (2)** (observed).
- `pnpm --filter @876/billing-api exec vitest run src/modules/documents/repositories/invoice-preferences/late-fee.test.ts --maxWorkers=1` — **5 passed (5)** (observed).
- `pnpm --filter @876/billing-api exec vitest run src/modules/documents/__tests__/documents.service.test.ts --maxWorkers=1` — **4 passed (4)** (observed).
- `pnpm --filter @876/billing exec vitest run src/types/invoice.schema.test.ts --maxWorkers=1` — **5 passed (5)** (observed).
- `pnpm --dir apps/invoice exec vitest run "src/app/(app)/settings/preferences/_components/preferences-panels.test.tsx" --maxWorkers=1` — **4 passed (4)** (observed).

### Anything left
- None. (Supporting per-currency fixed late fees in the future would require a schema change, which was explicitly out of scope.)

---

## 4. INV-221 — Call `onInvoicePaid` and `onInvoiceUnpaid` inside the transaction everywhere an invoice enters or leaves `PAID`

### Proof before
- Audit of every invoice status mutation across `apps/billing-api/src/modules/`:
  - `payments/repositories/payments/shared.ts` called `markExpenseLinesRecoveredTx` / `markExpenseLinesUnrecoveredTx` directly instead of `onInvoicePaid` / `onInvoiceUnpaid`, leaving parent `Expense.billingStatus` stale (`INVOICED` instead of `RECOVERED` on payment, and stuck on `RECOVERED` on payment cancellation/replacement reversal).
  - `documents/repositories/credit-notes/shared.ts` (`applyCreditNoteAllocations` and `reverseCreditNoteAllocations`, called by credit note apply and credit note void) never called `onInvoicePaid` or `onInvoiceUnpaid`.
  - `documents/repositories/invoices/settlement.ts` (`updateSettledInvoice` inside `settleWithAvailableCredits`, used by `apply-invoice-credits`, `finalize-invoice` auto-apply credits, and subscription billing/charges) never called `onInvoicePaid`.
  - `documents/workflows/finalize-invoice.ts` (`applyInvoiceFinalizeEffects` for `$0` invoices entering `PAID`) never called `onInvoicePaid`.
  - Verified refunds (`payments/repositories/refunds/create.ts`, `shared.ts`, `refund-sales-receipt.ts`), `payment-intents`, and `payment-providers` only operate on unapplied payment credit, unapplied credit-note balances, or sales receipts and never transition an invoice into or out of `PAID`; `void-invoice.ts` blocks `PAID` invoices (409) and calls `onInvoiceVoided` for unsettled invoices.
- Failing test before fix:
  - `pnpm --filter @876/billing-api exec vitest run src/modules/expenses/__tests__/expense-billing.invoice-paid-hooks.test.ts --maxWorkers=1` — **4 failed (4)**.
    - Payment allocation left parent `exp_a.billingStatus === 'INVOICED'` instead of `'RECOVERED'`.
    - Credit note application, `settleWithAvailableCredits`, and `$0` invoice finalization left both `expl_a` and `exp_a` at `'INVOICED'`.

### Change
- `apps/billing-api/src/modules/payments/repositories/payments/shared.ts`: Replaced `markExpenseLinesRecoveredTx` / `markExpenseLinesUnrecoveredTx` with `onInvoicePaid(tenantId, invoice.id, tx)` in `applyPaymentAllocations` (used by payment create, apply, and update) and `onInvoiceUnpaid(tenantId, allocation.invoiceId, tx)` in `reversePaymentAllocations` (used by payment delete/cancel and update reversal).
- `apps/billing-api/src/modules/documents/repositories/credit-notes/shared.ts`: Called `onInvoicePaid(tenantId, invoice.id, tx)` when `applyCreditNoteAllocations` transitions an invoice to `PAID`, and `onInvoiceUnpaid(tenantId, allocation.invoiceId, tx)` when `reverseCreditNoteAllocations` (credit note void) restores an invoice out of `PAID`.
- `apps/billing-api/src/modules/documents/repositories/invoices/settlement.ts`: Called `onInvoicePaid(invoice.tenantId, invoice.id, tx)` in `updateSettledInvoice` when `settleWithAvailableCredits` settles an invoice to `PAID`.
- `apps/billing-api/src/modules/documents/workflows/finalize-invoice.ts`: Called `onInvoicePaid(tenantId, invoice.id, tx)` in `applyInvoiceFinalizeEffects` when a zero-total invoice finalizes directly to `PAID`.
- Tests added/updated (two-organization isolation & idempotency verified):
  - `apps/billing-api/src/modules/expenses/__tests__/expense-billing.invoice-paid-hooks.test.ts`
  - `apps/billing-api/src/modules/payments/__tests__/payment-allocation-activity.test.ts` (hoisted static import to prevent cold-transform timeout and added `onInvoicePaid` call assertion)
  - `apps/billing-api/src/modules/documents/__tests__/credit-note-activity.test.ts`
  - `apps/billing-api/src/modules/documents/workflows/invoice-workflows.test.ts`

### Proof after
- `pnpm --filter @876/billing-api exec vitest run src/modules/expenses/__tests__/expense-billing.invoice-paid-hooks.test.ts --maxWorkers=1` — **4 passed (4)** (observed).
- `pnpm --filter @876/billing-api exec vitest run src/modules/payments/__tests__/payment-allocation-activity.test.ts --maxWorkers=1` — **3 passed (3)** (observed).
- `pnpm --filter @876/billing-api exec vitest run src/modules/expenses/__tests__/expense-billing.service.test.ts --maxWorkers=1` — **50 passed (50)** (observed).
- `pnpm --filter @876/billing-api exec vitest run src/modules/documents/workflows/invoice-workflows.test.ts --maxWorkers=1` — **30 passed (30)** (observed).
- `pnpm --filter @876/billing-api exec vitest run src/modules/documents/__tests__/credit-note-activity.test.ts --maxWorkers=1` — **5 passed (5)** (observed).

### Anything left
- None.

---

## 5. INV-222 — Honor `allow-editing-accepted` in `documentsService.updateQuote` for the fields `quotes/update.ts` allows

### Proof before
- `documentsService.updateQuote` in `apps/billing-api/src/modules/documents/documents.service.ts` called `assertQuoteDraftMutable(tenantId, id)` before `quotes.update(...)`, unconditionally throwing `billing/quote-invalid-state` (409) for any non-`DRAFT` quote so `quotes/update.ts`'s `allow-editing-accepted` branch was unreachable.
- Owner-visible UI in `apps/invoice`: `/quotes/[quoteId]/edit/page.tsx` redirected every non-`DRAFT` quote back to `/quotes/[quoteId]`, and `/quotes/[quoteId]/page.tsx` + `QuoteActions` never offered an Edit link for accepted quotes even when `allow-editing-accepted` was enabled.
- Failing tests before fix:
  - `pnpm --filter @876/billing-api exec vitest run src/modules/documents/__tests__/documents.service.updateQuote.test.ts --maxWorkers=1` — **1 failed | 2 passed (3)**. Calling `documentsService.updateQuote` on an unconverted `ACCEPTED` quote with `allow-editing-accepted: true` threw `AppHttpError` (`billing/quote-invalid-state`) from `assertQuoteDraftMutable` (`documents.service.ts:110`).
  - `pnpm --dir apps/invoice exec vitest run "src/app/(app)/quotes/[quoteId]/edit/page.test.tsx" --maxWorkers=1` — **1 failed (1)**. `EditQuotePage` threw `NEXT_REDIRECT:/quotes/quo_1` for an `ACCEPTED` quote even with `allow-editing-accepted: true`.

### Change
- `apps/billing-api/src/modules/documents/documents.service.ts`:
  - Added `assertQuoteEditable(tenantId, quoteId)` used by `updateQuote` (while keeping `assertQuoteDraftMutable` unchanged for `deleteQuote`).
  - `assertQuoteEditable` preserves exact `DRAFT` expiry checks and default rejection of `ACCEPTED` quotes when `allow-editing-accepted` is `false`, and permits unconverted `ACCEPTED` quotes (checking both `convertedInvoice === null` and no billed `billingStages`) when `resolveTransactionPreferences(tenantId, 'quotes')['allow-editing-accepted']` is `true`, delegating exact field enforcement (`notes`, `terms`, `expiresAt`, `billingProjectId`, `customFields` allowed; changed `issueAt`, `exchangeRateOverride`, `billingStages` rejected) to `quotes/update.ts`.
  - Preserved specific 409 error messages from `quotes/update.ts` in `unwrap()` under `billing/quote-invalid-state`.
- Owner-visible UI in `apps/invoice/src`:
  - `apps/invoice/src/app/(app)/quotes/[quoteId]/page.tsx` and `_components/quote-actions.tsx`: Load `billing.modules.preferences.retrieve('quotes')` and show the Edit link on unconverted `ACCEPTED` quotes only when `allow-editing-accepted` is enabled.
  - `apps/invoice/src/app/(app)/quotes/[quoteId]/edit/page.tsx` and `_components/quote-edit-form.tsx`: Allow unconverted `ACCEPTED` quotes when `allow-editing-accepted` is enabled, passing `acceptedOnly={true}` so the form disables `issueAt`, hides `ExchangeRateField` and `QuoteBillingStageEditor`, and submits only accepted-editable fields (`expiresAt`, `notes`, `terms`, custom fields). Default `DRAFT` behaviour is unchanged.
- Tests added/updated (two-organization isolation verified):
  - `apps/billing-api/src/modules/documents/__tests__/documents.service.updateQuote.test.ts`
  - `apps/invoice/src/app/(app)/quotes/[quoteId]/edit/page.test.tsx`
  - `apps/invoice/src/app/(app)/quotes/[quoteId]/_components/quote-edit-form.test.tsx`
  - `apps/invoice/src/app/(app)/quotes/[quoteId]/_components/quote-actions.test.tsx`

### Proof after
- `pnpm --filter @876/billing-api exec vitest run src/modules/documents/__tests__/documents.service.updateQuote.test.ts --maxWorkers=1` — **3 passed (3)** (observed).
- `pnpm --filter @876/billing-api exec vitest run src/modules/documents/repositories/quotes/mutation.test.ts --maxWorkers=1` — **6 passed (6)** (observed).
- `pnpm --filter @876/billing-api exec vitest run src/modules/documents/__tests__/documents.service.transitionQuote.test.ts --maxWorkers=1` — **25 passed (25)** (observed).
- `pnpm --dir apps/invoice exec vitest run "src/app/(app)/quotes/[quoteId]/edit/page.test.tsx" --maxWorkers=1` — **1 passed (1)** (observed).
- `pnpm --dir apps/invoice exec vitest run "src/app/(app)/quotes/[quoteId]/_components/quote-edit-form.test.tsx" --maxWorkers=1` — **3 passed (3)** (observed).
- `pnpm --dir apps/invoice exec vitest run "src/app/(app)/quotes/[quoteId]/_components/quote-actions.test.tsx" --maxWorkers=1` — **7 passed (7)** (observed).

### Anything left
- None.

---

## Cross-cutting Checks
- `eslint` on all 40 modified/created files across `@876/billing-api`, `@876/billing`, and `apps/invoice` — **passed (0 errors, 0 warnings)** (observed).
- `pnpm --filter @876/billing-api api:contract:check` — **passed (783/783 operations, 0 mismatches)** (observed).
- `tsc` — **not run** (explicitly prohibited by brief on 3 GB machine).
- Database integration tests — **not run** (explicitly prohibited by brief: never connect to a database).
