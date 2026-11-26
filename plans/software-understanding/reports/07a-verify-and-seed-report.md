# Phase 7, Step A Report: Invoice Survey Verification & Quotes/Invoices Seed

- **Brief:** `phase-7-step-a-verify-the-invoice-survey-and-dra-8a2d141d6e` (`impbrf_38ce3e9376e34ecaa360b38a2d141d6e`)
- **Code verified:** `/root/projects/876` (read-only), branch `main`, commit `0c6764bc2a6db9272e467479a72445a93eabd164` (`0c6764bc2`)
- **Survey verified:** `plans/software-understanding/research/invoice-understanding-survey.md` (drafted 24 November)
- **Contracts matched:** `sdk/src/types/software.ts`, `sdk/src/types/knowledge.ts`

---

## 1. Verification Counts Summary

| Survey section | Items checked | Confirmed | Already fixed | Wrong | Unsure |
|---|---:|---:|---:|---:|---:|
| Section 5 — Owner questions (Q1–Q24) | 24 | 23 | 0 | 1 | 0 |
| Section 2 — Quotes lifecycle rows | 8 | 8 | 0 | 0 | 0 |
| Section 2 — Invoices lifecycle rows | 9 | 9 | 0 | 0 | 0 |
| Section 3 — Quotes & Invoices rules | 22 | 22 | 0 | 0 | 0 |
| **Total** | **63** | **62** | **0** | **1** | **0** |

**Single `wrong` verdict:** Section 5 **Q7** ("Uncalled expense recovery"). While `onInvoicePaid` and `onInvoiceUnpaid` (`apps/billing-api/src/modules/expenses/expense-billing.service.ts:254-288`) genuinely have zero production callers, the survey's claim that billable expenses "never reach `RECOVERED`" is inaccurate: cash payment allocation/reversal (`apps/billing-api/src/modules/payments/repositories/payments/shared.ts:351-352,400-402`) calls `markExpenseLinesRecoveredTx` / `markExpenseLinesUnrecoveredTx` directly, so **expense lines** DO reach `RECOVERED` on cash payments. The real, narrower-but-still-real defect is two-part: (1) parent `Expense.billingStatus` headers are never recomputed (stay stuck at `INVOICED`), and (2) invoices settled by credit note (`credit-notes/shared.ts:287`), auto-applied credit (`invoices/settlement.ts:55`), or zero-total finalization (`finalize-invoice.ts:165`) never mark even the expense lines `RECOVERED`.

---

## 2. PR #1047 (`0c6764bc2`) Recheck

Rechecked first via `git -C /root/projects/876 show 0c6764bc2` ("fix: save quotes, send invoice emails and archive documents on the deployed services"):

- **Quote saving (`billing_estimates` → `billing_quotes`):** `apps/billing-api/prisma/migrations/20261124010000_quote_accounting_sync_trigger/migration.sql` and `apps/billing-api/src/modules/accounting-providers/accounting-sync.repository.ts:240` repaired the PostgreSQL trigger and sync query referencing the old table name.
- **Invoice emails (service auth):** `apps/api/src/modules/organizations/organizations.controller.ts:37,53` and `apps/api/src/modules/provisioning/provisioning-catalog.ts:129` authorized `BILLING_SERVICE_APP_SLUG = '876-billing-api'` for document-profile and billing-admin lookups.
- **Document archiving (storage auth):** `apps/storage-api/domains/files/authorization.py:115`, `uploads/router.py:43`, and `uploads/routes.py:22,167-168` added `uploader_app_slugs=("876-billing-api",)` with `uploader_source_app_id="876-billing"` for `billing.issuedDocument`.
- **Core app scopes:** `packages/core/src/applications/{billing-api,communications}.ts` added `core.activity.write` and `core.auth.session`.

**Impact on survey claims:** PR #1047 fixed deployment, auth, and DB-trigger plumbing only. None of the 24 survey questions, none of the 5 INV defects, and none of the Section 2/3 Quotes or Invoices business rules changed.

---

## 3. Status of the Five INV Defects Filed on 24 November

| # | Defect | Survey ref | Status at `0c6764bc2` | Code evidence (`file:line`) |
|---|---|---|---|---|
| 1 | Draft credit-note void writes fake `DEBIT` AR ledger entry | S5 Q1 | **Still reproduces (confirmed)** | `apps/billing-api/src/modules/documents/repositories/credit-notes/void.ts:48-104` only rejects `VOID` and `refunds.length > 0`; never rejects `DRAFT`/`PENDING_APPROVAL`; unconditionally posts `CREDIT_NOTE_VOIDED` `DEBIT` (`:90-102`) and calls `recomputeCustomerAr` (`:104`). |
| 2 | Approval fingerprint hashes only `currency:totalAmount` | S5 Q2 | **Still reproduces (confirmed)** | `apps/billing-api/src/modules/approvals/approvals.service.ts:40-48` (`computeDocumentContentHash`), `:151-161` (`checkDocumentApprovalGate`), `:666-674` (`approve` returns doc to `DRAFT`). |
| 3 | Fixed late-fee amount lacks currency and applies raw minor units | S5 Q3 | **Still reproduces (confirmed)** | `apps/billing-api/prisma/schema/invoice-preference.prisma:14` (`lateFeeAmount BigInt?`, no currency column); `apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.ts:39-40,97,147,157-160`. |
| 4 | Uncalled expense recovery (`onInvoicePaid` / `onInvoiceUnpaid`) | S5 Q7 | **Partially reproduces (refined; survey claim marked `wrong` on "never reach `RECOVERED`")** | `apps/billing-api/src/modules/expenses/expense-billing.service.ts:254-288` indeed have zero production callers. Cash payments DO mark **lines** `RECOVERED` via `apps/billing-api/src/modules/payments/repositories/payments/shared.ts:351-352,400-402`, but parent `Expense.billingStatus` stays `INVOICED`, and credit-note (`credit-notes/shared.ts:287`), auto-credit (`invoices/settlement.ts:55`), and zero-total (`finalize-invoice.ts:165`) settlements never mark even the lines `RECOVERED`. |
| 5 | Quote-editing setting `allow-editing-accepted` is dead | S5 Q6 | **Still reproduces (confirmed)** | Setting declared at `packages/billing/src/modules.ts:82-87` and checked at `apps/billing-api/src/modules/documents/repositories/quotes/update.ts:72-75`, but `documentsService.updateQuote` (`apps/billing-api/src/modules/documents/documents.service.ts:100-112,442-443`) calls `assertQuoteDraftMutable` first and rejects all non-`DRAFT` quotes (`409 billing/quote-invalid-state`); UI (`apps/invoice/src/app/(app)/quotes/[quoteId]/edit/page.tsx:30-31`) also redirects away when `status !== 'DRAFT'`. |

---

## 4. Detailed Verification Results

### 4A. Survey Section 5 — All 24 Owner Questions

| Q# | Topic | Verdict | Evidence / Notes (`0c6764bc2`) |
|---|---|---|---|
| Q1 | Draft credit-note void creates AR debit | **confirmed** | `apps/billing-api/src/modules/documents/repositories/credit-notes/void.ts:48-104` |
| Q2 | Approval fingerprint checks only currency + total | **confirmed** | `apps/billing-api/src/modules/approvals/approvals.service.ts:40-48,151-161,666-674` |
| Q3 | Fixed late fee has no currency and applies raw minor units | **confirmed** | `apps/billing-api/prisma/schema/invoice-preference.prisma:14`; `apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.ts:39-40,97,147,157-160` |
| Q4 | Global `+` quick-create checks wrong permissions | **confirmed** | `apps/invoice/src/components/shell/global-add-actions.ts:57-71` (Sales Receipt checks `invoices.create`; Expense checks `expenses.view`) |
| Q5 | Document discount ignores tax and compares against gross subtotal | **confirmed** | `packages/core/src/lib/money/document-totals.ts:328-361`; `apps/billing-api/src/modules/commercial-lines/resolve.ts:228,274-280` |
| Q6 | `allow-editing-accepted` quote setting has no effect | **confirmed** | `packages/billing/src/modules.ts:82-87`; `apps/billing-api/src/modules/documents/documents.service.ts:100-112,442-443`; `repositories/quotes/update.ts:72-75`; `apps/invoice/src/app/(app)/quotes/[quoteId]/edit/page.tsx:30-31` |
| Q7 | Uncalled `onInvoicePaid` / `onInvoiceUnpaid` | **wrong** | `onInvoicePaid`/`onInvoiceUnpaid` (`expense-billing.service.ts:254-288`) truly have zero callers, **but** cash payments call `markExpenseLinesRecoveredTx`/`markExpenseLinesUnrecoveredTx` directly (`payments/repositories/payments/shared.ts:351-352,400-402`), so lines DO reach `RECOVERED` on cash payments. Defect remains for parent `Expense.billingStatus` headers and for credit-note/auto-credit/zero-total settlements. |
| Q8 | Deleting draft invoice strands parent expense status | **confirmed** | `apps/billing-api/src/modules/documents/repositories/invoices/delete.ts:70-79`. **Bonus finding:** `onInvoiceVoided` → `clearExpenseLinksForInvoiceTx` (`apps/billing-api/src/modules/expenses/expense-billing.repository.ts:344-359`) has the exact same parent-header recompute omission. |
| Q9 | Draft quote lines cannot be edited | **confirmed** | `apps/billing-api/src/modules/documents/schemas/quote.ts:114-123`; `repositories/quotes/update.ts:21-101` |
| Q10 | Draft invoice edits omit doc discount, shipping, adjustment, taxInclusive | **confirmed** | `apps/billing-api/src/modules/documents/schemas/invoice.ts:106-118`; `repositories/invoices/update.ts:72-111,200-205` |
| Q11 | Draft quotes can be accepted directly without sending | **confirmed** | `apps/billing-api/src/modules/documents/quote-lifecycle.ts:61-64`; `workflows/transition-quote.ts:111-133`; `documents.service.ts:529-536` restricts share links to `SENT` |
| Q12 | `allow-editing-sent` unlocks only `SENT`, not `OPEN`/`OVERDUE` | **confirmed** | `apps/billing-api/src/modules/documents/repositories/invoices/update.ts:56-59`; `apps/invoice/src/app/(app)/invoices/[invoiceId]/_lib/invoice-editability.ts:1-33`. **Bonus finding:** API allows `orderNumber`, `subject`, `billingProjectId`, `customFields` on `SENT`, wider than UI `RESTRICTED_INVOICE_EDIT_FIELDS`. |
| Q13 | Cloning an invoice drops multi-tax lines and can fail without tax override | **confirmed** | `apps/billing-api/src/modules/documents/repositories/invoices/clone.ts:21-24,39-49`; `commercial-lines/resolve.ts:232-238` |
| Q14 | Overdue unpaid invoices voidable in API, hidden in UI | **confirmed** | `apps/billing-api/src/modules/documents/workflows/void-invoice.ts:71-80`; `apps/invoice/src/app/(app)/invoices/[invoiceId]/_components/invoice-actions.tsx:185-186` |
| Q15 | Canceling a quote leaves share link active | **confirmed** | `apps/billing-api/src/modules/documents/workflows/transition-quote.ts:178-185`. **Bonus finding:** UI `apps/invoice/src/app/(app)/quotes/[quoteId]/_components/quote-actions.tsx:85-90` also keeps `shareable = true` when status is `CANCELED`. |
| Q16 | Document numbers burn on draft and expand year in UTC | **confirmed** | `apps/billing-api/src/modules/documents/document-numbers.repository.ts:16-22,44-74`; `repositories/quotes/create.ts:102`; `repositories/invoices/create.ts:291,644` |
| Q17 | Lowering sequence checks only immediate next number | **confirmed** | `apps/billing-api/src/modules/documents/document-sequences.repository.ts:131-138` |
| Q18 | Three different percentage rounding modes | **confirmed** | `packages/core/src/lib/money/document-totals.ts:220-226,261-267` (half-up); `apps/billing-api/src/modules/billing-engine/calculations.ts:25-29,60-67` (half-even); `apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.ts:45` (floor) |
| Q19 | Zero-total finalized invoice logs `after: 'OPEN'` | **confirmed** | `apps/billing-api/src/modules/documents/workflows/finalize-invoice.ts:125,211-216` |
| Q20 | No automatic quote expiry sweep | **confirmed** | `apps/billing-api/src/modules/documents/quote-lifecycle.ts:28-50`; `apps/billing-api/src/modules/billing-engine/billing-engine.repository.ts:208-245` |
| Q21 | Approvals sidebar requires `invoices.view` | **confirmed** | `packages/billing/src/navigation.ts:470-476` |
| Q22 | Recurring invoices & sales receipts reuse `invoices.export` | **confirmed** | `apps/invoice/src/lib/api/resource-manifest.ts:485-486,543-544` |
| Q23 | Timezone and fiscal year live in four settings locations | **confirmed** | `packages/billing/src/modules.ts:267-282`; `apps/billing-api/prisma/schema/regional-preference.prisma:6-8`; `accounting-settings.prisma:14`; `apps/time-api/prisma/schema/time.prisma:78` |
| Q24 | Unused `crm` toggle in Settings with no screens | **confirmed** | `packages/billing/src/modules.ts:293-301`; `packages/invoice/src/modules.ts:4-9`; `apps/invoice/src/app/(app)/settings/modules/page.tsx:40-74` (no `/crm` route in `apps/invoice/src/app`) |

### 4B. Survey Section 2 — Quotes (8 rows) & Invoices (9 rows)

#### Quotes (8/8 confirmed)

| Row | Transition / Lifecycle claim | Verdict | Code evidence (`file:line`) |
|---|---|---|---|
| S2-Q1 | `DRAFT` → `PENDING_APPROVAL` (submit) / `PENDING_APPROVAL` → `DRAFT` (approve/reject/recall) | **confirmed** | `apps/billing-api/src/modules/approvals/approvals.service.ts:435-938` (note: survey did not mention `recall` at `:846`, included in seed lifecycle) |
| S2-Q2 | `DRAFT` → `SENT` (send or mark sent, approval gate checked) | **confirmed** | `apps/billing-api/src/modules/documents/quote-lifecycle.ts:20-76`; `workflows/transition-quote.ts:61-109` |
| S2-Q3 | `DRAFT` or `SENT` → `ACCEPTED` | **confirmed** | `quote-lifecycle.ts:61-64`; `workflows/transition-quote.ts:111-133` |
| S2-Q4 | `SENT` → `DECLINED` | **confirmed** | `quote-lifecycle.ts:63`; `workflows/transition-quote.ts:135-155` |
| S2-Q5 | `SENT` → `EXPIRED` (manual only) | **confirmed** | `quote-lifecycle.ts:63`; `workflows/transition-quote.ts:157-176` |
| S2-Q6 | `DRAFT` / `SENT` / `ACCEPTED` → `CANCELED` (does not revoke share link) | **confirmed** | `quote-lifecycle.ts:61-65`; `workflows/transition-quote.ts:178-185` |
| S2-Q7 | `ACCEPTED` → `CONVERTED` (full or final staged conversion) | **confirmed** | `apps/billing-api/src/modules/documents/repositories/quotes/conversion.ts:1-145`; `repositories/quotes/billing-stages.ts:1-198` |
| S2-Q8 | Delete `DRAFT` quote only (`assertQuoteDraftMutable` / repo guard) | **confirmed** | `apps/billing-api/src/modules/documents/documents.service.ts:100-112,463-482`; `repositories/quotes/delete.ts:12-63` |

#### Invoices (9/9 confirmed)

| Row | Transition / Lifecycle claim | Verdict | Code evidence (`file:line`) |
|---|---|---|---|
| S2-I1 | `DRAFT` ↔ `PENDING_APPROVAL` (submit, approve, reject, recall) | **confirmed** | `apps/billing-api/src/modules/approvals/approvals.service.ts:435-938` |
| S2-I2 | `DRAFT` → `OPEN` (or `PAID` if total 0 / auto-credit settles full balance) via finalize | **confirmed** | `apps/billing-api/src/modules/documents/workflows/finalize-invoice.ts:68-300`; `repositories/invoices/settlement.ts:42-55` |
| S2-I3 | `DRAFT` / `OPEN` → `SENT` via send (auto-finalizes `DRAFT`, enforces approval gate) | **confirmed** | `apps/billing-api/src/modules/documents/workflows/send-invoice.ts:21-82`; `repositories/invoice-workflow.ts:119-136` |
| S2-I4 | `OPEN` / `SENT` / `PARTIALLY_PAID` → `OVERDUE` (scheduled sweep when past dueDate) | **confirmed** | `apps/billing-api/src/modules/documents/repositories/invoices/mark-overdue.ts:7-30`; `apps/billing-api/src/modules/platform/invoice-lifecycle.ts:3-47` |
| S2-I5 | Payments / credit notes transition collectible invoices to `PARTIALLY_PAID` / `PAID` and reverse back on delete/unapply | **confirmed** | `apps/billing-api/src/modules/payments/repositories/payments/shared.ts:326-404`; `repositories/credit-notes/shared.ts:274-331` |
| S2-I6 | `OPEN` / `SENT` / `OVERDUE` (unpaid & uncredited) → `VOID` | **confirmed** | `apps/billing-api/src/modules/documents/workflows/void-invoice.ts:30-147`; UI excludes `OVERDUE` at `invoice-actions.tsx:185-186` |
| S2-I7 | Collectible unpaid/partially-paid → `WRITTEN_OFF` (posts write-off ledger entry) | **confirmed** | `apps/billing-api/src/modules/documents/workflows/write-off-invoice.ts:28-130` |
| S2-I8 | Terminal states (`VOID`, `WRITTEN_OFF`) cannot transition further; `PAID` reverts only via payment/credit reversal | **confirmed** | `workflows/void-invoice.ts:71-80`; `workflows/write-off-invoice.ts:55-68`; `payments/shared.ts:386-404` |
| S2-I9 | Delete `DRAFT` invoice only (unlinks expense lines without header recompute) | **confirmed** | `apps/billing-api/src/modules/documents/repositories/invoices/delete.ts:12-96` |

### 4C. Survey Section 3 — All 22 Quotes & Invoices Rules

All **22/22** rule behaviors are **confirmed**, and all **17** test paths referenced across Section 3 exist on disk at `0c6764bc2`.

| Row | Rule area | Verdict | Code evidence (`file:line`) & test note |
|---|---|---|---|
| S3-01 | Line amount, line discount, document discount, subtotal, total math | **confirmed** | `packages/core/src/lib/money/document-totals.ts:220-361` |
| S3-02 | Commercial line resolution, catalog item & tax defaults | **confirmed** | `apps/billing-api/src/modules/commercial-lines/resolve.ts:1-290` |
| S3-03 | Discount mode setting (`NONE`, `LINE_ITEM`, `TRANSACTION`, `BOTH`) | **confirmed** | `apps/billing-api/src/modules/documents/discount-mode.ts:1-65` |
| S3-04 | Tax calculation (exclusive vs inclusive, compound/multi-tax, tax overrides) | **confirmed** | `packages/core/src/lib/money/document-totals.ts:240-340`; `apps/billing-api/src/modules/tax-structures/tax-structures.service.ts` |
| S3-05 | Rounding rules across document totals, billing engine, late fees | **confirmed** | `document-totals.ts:220-226,261-267`; `billing-engine/calculations.ts:25-29,60-67`; `invoice-preferences/late-fee.ts:45` |
| S3-06 | Currencies & minor units (organization base currency, ISO precision) | **confirmed** | `apps/billing-api/src/modules/currencies/currencies.repository.ts` |
| S3-07 | Exchange rates (snapshot on document, base-currency totals) | **confirmed** | `apps/billing-api/src/modules/exchange-rates/exchange-rates.{service,repository}.ts` |
| S3-08 | Document numbering & sequence tokens (draft allocation, UTC year) | **confirmed** | `apps/billing-api/src/modules/documents/document-numbers.repository.ts:16-74` |
| S3-09 | Sequence editing & single-number collision check | **confirmed** | `apps/billing-api/src/modules/documents/document-sequences.repository.ts:131-138` |
| S3-10 | Quote creation & defaults | **confirmed** | `apps/billing-api/src/modules/documents/repositories/quotes/create.ts:1-165` |
| S3-11 | Quote editing (no lines; `allow-editing-accepted` dead) | **confirmed** | `documents.service.ts:100-112,442-443`; `schemas/quote.ts:114-123`; `repositories/quotes/update.ts:21-101` |
| S3-12 | Quote conversion (full & staged billing milestones) | **confirmed** | `repositories/quotes/conversion.ts:1-145`; `repositories/quotes/billing-stages.ts:1-198` |
| S3-13 | Invoice creation & defaults (due date terms, AR initial state) | **confirmed** | `apps/billing-api/src/modules/documents/repositories/invoices/create.ts:1-660` |
| S3-14 | Invoice editing (`DRAFT` missing doc discount/shipping/adjustment/taxInclusive; `allow-editing-sent` on `SENT` only) | **confirmed** | `schemas/invoice.ts:106-118`; `repositories/invoices/update.ts:56-205`; `invoice-editability.ts:1-33` |
| S3-15 | Invoice cloning (drops multi-tax, tax-override interaction) | **confirmed** | `repositories/invoices/clone.ts:21-49`; `commercial-lines/resolve.ts:232-238` |
| S3-16 | Invoice finalization (approval gate, AR debit, auto-credit, zero-total `PAID` + `after:'OPEN'` audit log) | **confirmed** | `workflows/finalize-invoice.ts:68-300`; `repositories/invoices/settlement.ts:42-55` |
| S3-17 | Sending & email delivery (auto-finalize draft, org profile, attachments) | **confirmed** | `workflows/send-invoice.ts:21-82`; `document-email.service.ts`; `document-delivery-actions.ts` |
| S3-18 | PDF generation & issued document archiving | **confirmed** | `apps/billing-api/src/modules/documents/document-pdf.service.ts` |
| S3-19 | Voiding invoices (unsettled `OPEN`/`SENT`/`OVERDUE`, ledger reversal, expense unlink) | **confirmed** | `workflows/void-invoice.ts:30-147`; `invoice-actions.tsx:185-186` |
| S3-20 | Writing off invoices (collectible balance reversal) | **confirmed** | `workflows/write-off-invoice.ts:28-130` |
| S3-21 | Deleting draft quotes & draft invoices | **confirmed** | `repositories/quotes/delete.ts:12-63`; `repositories/invoices/delete.ts:12-96`. **Test-column correction:** the survey marked deleting as having no direct unit test, whereas `deleteQuote` IS unit-tested at `apps/billing-api/src/modules/documents/repositories/quotes/mutation.test.ts:35,87-114` (`deleteInvoice` still has no dedicated repo unit test). |
| S3-22 | Late fees & overdue marking (grace period, percent vs fixed minor-unit bug) | **confirmed** | `repositories/invoice-preferences/late-fee.ts:39-160`; `repositories/invoices/mark-overdue.ts:7-30` |

---

## 5. Files Written

All files written strictly inside `/root/projects/876-projects` (zero edits in `/root/projects/876`, zero MCP book writes, zero Git commits/changes):

1. **`plans/software-understanding/research/07-quotes-invoices-seed.json`**
   - **Entities (34):** 2 module entities (`quotes`, `invoices`), 2 lifecycle entities (`quote-lifecycle`, `invoice-lifecycle`), and 30 `setting` entities (with `parentEntityId` pointing to `quotes` or `invoices` matching `software.book.ts:186-212`).
   - **Relations (73):** module containment (`contains`) and setting configuration (`configures`) links, all validated against `softwareCatalogRelationInputSchema`.
   - **Settings (30):** full setting definitions validated against `softwareSettingInputSchema` (types, defaults, allowed values, owning services, storage locations, permissions, effect on existing records).
   - **Lifecycles (2):** `quote-lifecycle` (8 states, 14 allowed + 14 disallowed transitions) and `invoice-lifecycle` (10 states, 35 allowed + 14 disallowed transitions), validated against `lifecycleDefinitionInputSchema` with unique `(from, to, trigger)` tuples.
   - **Statements (55):** 35 on `invoices`, 20 on `quotes` — `observed`: 33 `matches`, 20 `differs`, 2 `absent`; `risk`: 8 `critical`, 32 `high`, 12 `medium`, 3 `low`; **0 `agreed`** (every statement has `intent: "undecided"` per D02); every statement carries `observedCommit: "0c6764bc2a6db9272e467479a72445a93eabd164"` and `file:line` in `observedText`; every defect (`differs`) and open question has both `question` and `recommendedAnswer`.
   - **Examples (40):** 100% coverage of all 40 `high` and `critical` statements (`given`, `when`, `then`, structured `input`/`expected`), every amount in **JMD**, validated against `softwareExampleInputSchema`.
   - **Code bindings (60):** `bindingsByEntity` validated against `softwareBindingInputSchema`.
2. **`plans/software-understanding/research/07-owner-questions.md`**
   - All **24** open questions ranked riskiest first (money/ledger → tax → customer-visible → workflow/editing → permissions/settings), grouped into five daily rounds (`## Round 1` through `## Round 5`, per D12).
   - Written in plain product-owner language with zero file paths or code identifiers in question prose; each question has a one-line "What happens today", "Recommended answer", worked JMD example, and a separate `*Code reference:*` footnote line.
3. **`plans/software-understanding/reports/07a-verify-and-seed-report.md`** (this report).

---

## 6. What Could Not Be Verified

1. **Live INV issue IDs in 876 Projects:** Attempting to read the `INV` project's existing issues via `projects_read(resource: "issue", action: "list", filter: { project: "INV" })` returned `You may not list issue: The delegated credential cannot perform this operation.` As a result, `issueId` is set to `null` on `observed: "differs"` statements in `07-quotes-invoices-seed.json`, and `loaderNotes` documents that Phase 7's loader must resolve or create the matching INV issue IDs before POSTing (since `apps/api/src/modules/software/knowledge.statements.ts:238-239` requires `issueId` when `observed === 'differs'`).
2. **Live runtime / database / HTTP execution:** Per step A instructions ("read only", "run no heavy commands; this is reading"), verification was strictly static source inspection at commit `0c6764bc2`; no tests, builds, migrations, or API calls were executed against `/root/projects/876`.

---

## 7. Verification Checks

- **Seed JSON Zod & invariant check:**
  - Command: `pnpm exec tsx -e '<validate entities, relations, settings, lifecycles, statements, examples, bindings against sdk/src/types/software.ts and sdk/src/types/knowledge.ts>'`
  - Result: **Passed (exit 0, `errorCount: 0`)** — **observed**.
  - Verified: 34 entities, 73 relations, 30 settings, 2 lifecycles (49 allowed + 28 disallowed transitions, all unique `(from, to, trigger)` tuples), 55 statements (all `intent: "undecided"`, all `observedCommit: "0c6764bc2a6db9272e467479a72445a93eabd164"`, all `observedText` containing `file:line`), 40/40 `high` and `critical` statements backed by JMD examples, 60 code bindings.
- **Owner questions format & hygiene check:**
  - Command: `pnpm exec tsx -e '<check 24 questions, Round 1 count = 5, JMD presence, zero file paths or code symbols outside footnote lines>'`
  - Result: **Passed (exit 0)** — `totalQuestions: 24`, `hasRound1: true`, `round1Count: 5`, `pathHits: []`, `backtickHits: []`, `missingParts: []` — **observed**.
- **Repository hygiene (`git status`):**
  - Command: `git -C /root/projects/876 status --short && git -C /root/projects/876-projects status --short`
  - Result: **Passed (exit 0)** — `/root/projects/876` completely clean; `/root/projects/876-projects` adds only the three expected files alongside pre-existing workspace changes — **observed**.
- **Tests / builds in `/root/projects/876`:** **not run** (prohibited by read-only and no-heavy-commands rules).

---

## 8. 876 Report Summary

- **Changed:** Added `plans/software-understanding/research/07-quotes-invoices-seed.json`, `plans/software-understanding/research/07-owner-questions.md`, and `plans/software-understanding/reports/07a-verify-and-seed-report.md`.
- **Checks:** Zod schema & cross-reference validation against `sdk/src/types/{software,knowledge}.ts` — passed (`0` errors, observed); `git status` on both repositories — observed; `/root/projects/876` builds/tests — not run (read-only scope).
- **Left:** Phase 7 loader step (resolve/link live `INV` issue IDs for `observed: "differs"` statements and load the seed data into 876 Projects via MCP/API); owner review of Round 1–5 questions in `07-owner-questions.md`.
