# Quotes and Invoices — Owner Questions

Every open question verified against the Invoice codebase on `main` (commit `0c6764bc2`), ranked riskiest first: money and ledger integrity, then tax, then customer-visible behavior, then workflow, editing, permissions, and settings cleanup.

Per D12 (five questions a day), the 24 questions are grouped into five rounds so the product owner can decide one round at a time. **Round 1** holds the five highest-risk money and tax questions.

---

## Round 1

### 1. Voiding a draft credit note creates fake customer debt

- **What happens today:** Voiding a credit note that is still in Draft or Pending Approval is allowed and writes a reversal charge to the customer's ledger, even though the credit note was never issued.
- **Recommended answer:** Block voiding Draft and Pending Approval credit notes (allow deleting drafts instead), and only write a reversal entry when voiding an actually issued credit note.
- **Worked example (JMD):** A customer owes JMD 0.00 and staff creates a Draft credit note for JMD 25,000.00. If staff voids that draft, the system posts a JMD 25,000.00 charge and raises the customer's balance to JMD 25,000.00 out of thin air; instead, voiding a draft should be refused and the balance must stay JMD 0.00.

> *Code reference:* `apps/billing-api/src/modules/documents/repositories/credit-notes/void.ts:48-104` (only rejects `VOID` and refunded credit notes; unconditionally writes `CREDIT_NOTE_VOIDED` `DEBIT` ledger entry at `:90-102` and calls `recomputeCustomerAr` at `:104`).

---

### 2. Fixed late fees charge the raw number in whatever currency the invoice uses

- **What happens today:** A fixed late fee is stored as a bare number with no currency, so the system adds that exact number directly to every overdue invoice whether it is in JMD, USD, or another currency.
- **Recommended answer:** Store the currency alongside the fixed late fee (defaulting to the organization's base currency) and either convert it to the invoice's currency at the current exchange rate or configure fixed late fees per currency.
- **Worked example (JMD):** An organization sets a fixed late fee of 5,000 intending JMD 5,000.00. On an overdue JMD 100,000.00 invoice, the customer is charged JMD 5,000.00; on an overdue USD 1,000.00 invoice (about JMD 158,000.00), the system charges USD 5,000.00 (about JMD 790,000.00) — five times the invoice total.

> *Code reference:* `apps/billing-api/prisma/schema/invoice-preference.prisma:14` (`lateFeeAmount BigInt?`, no currency column); `apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.ts:39-40,97,147,157-160`.

---

### 3. Approved quotes and invoices can be altered in Draft without re-approval

- **What happens today:** Approval returns a quote or invoice to Draft and only remembers its currency and grand total, so someone can change the customer, line descriptions, dates, or payment terms before issuing without triggering a fresh approval.
- **Recommended answer:** Lock approved drafts against silent edits, or fingerprint the full commercial content (customer, line items, quantities, unit prices, discounts, taxes, dates, and terms) so any change invalidates the approval and requires re-submission.
- **Worked example (JMD):** A manager approves a JMD 120,000.00 invoice billed to Acme Ltd for 10 hours of advisory work due in 30 days. Back in Draft, staff switches the customer to Beta Co, changes the description to "Cash rebate", and pushes the due date out to 180 days while keeping the total JMD 120,000.00; today it finalizes without re-approval, whereas it should force a new approval.

> *Code reference:* `apps/billing-api/src/modules/approvals/approvals.service.ts:40-48` (`computeDocumentContentHash` hashes only `currency:totalAmount`), `:151-161` (`checkDocumentApprovalGate`), `:666-674` (`approve` returns document to `DRAFT`).

---

### 4. Document-level discounts never reduce tax and can exceed the subtotal after line discounts

- **What happens today:** Line discounts lower the taxable amount, but document-level discounts never reduce tax and are checked against the pre-discount line total rather than the amount remaining after line discounts.
- **Recommended answer:** Cap document-level discounts at the net subtotal remaining after line discounts (so the total can never be pushed below JMD 0.00), and decide explicitly whether document discounts apply before tax (proportionally reducing taxable bases, recommended for Jamaica GCT compliance) or strictly after tax with a clear label.
- **Worked example (JMD):** An invoice has one line of JMD 100,000.00 with a JMD 40,000.00 line discount (net subtotal JMD 60,000.00) and 15% GCT of JMD 9,000.00. Adding a JMD 60,000.00 document discount leaves JMD 0.00 of goods but still charges JMD 9,000.00 in GCT; adding a JMD 80,000.00 document discount passes the discount check against the original JMD 100,000.00 and pushes the total negative to −JMD 11,000.00.

> *Code reference:* `packages/core/src/lib/money/document-totals.ts:328-361` (`calculateDocumentTotals`); `apps/billing-api/src/modules/commercial-lines/resolve.ts:228,274-280`.

---

### 5. Percentage discounts, recurring charges, and percentage late fees round differently

- **What happens today:** Invoice and quote lines round half-cent results upward, recurring billing rounds half-cents to the nearest even cent, and percentage late fees always drop fractional cents downward.
- **Recommended answer:** Standardize on one rounding rule across all billing calculations (half-up is standard for commercial invoicing and GCT in Jamaica) and document it as a single platform rule.
- **Worked example (JMD):** Taking 10% of JMD 100.05 (exactly JMD 10.005) produces JMD 10.01 on a quote or invoice line, but JMD 10.00 in recurring billing and percentage late fees; taking 10% of JMD 100.15 (JMD 10.015) produces JMD 10.02 on invoices and recurring bills, but JMD 10.01 on a percentage late fee.

> *Code reference:* `packages/core/src/lib/money/document-totals.ts:220-226,261-267` (half-up); `apps/billing-api/src/modules/billing-engine/calculations.ts:25-29,60-67` (half-even); `apps/billing-api/src/modules/documents/repositories/invoice-preferences/late-fee.ts:45` (floor/truncate).

---

## Round 2

### 6. Cloning an invoice drops multi-tax lines and can fail when manual tax overrides are off

- **What happens today:** Cloning an invoice copies only a single tax ID per line, so lines with compound or multiple taxes lose their taxes, and cloning an item whose tax differs from the catalog default fails when manual tax overrides are turned off.
- **Recommended answer:** Preserve full line-level tax structures (including multi-tax lines) on clone, and treat cloned taxes either as re-resolved from current catalog rules or explicitly permitted with a clear notice when rates have changed.
- **Worked example (JMD):** An original invoice has a JMD 50,000.00 hotel line carrying both 10% GCT (JMD 5,000.00) and a JMD 1,500.00 accommodation tax (total JMD 56,500.00). Cloning it drops the multi-tax structure so the copy totals JMD 50,000.00 with JMD 0.00 tax — or rejects the clone altogether when manual tax overrides are disabled.

> *Code reference:* `apps/billing-api/src/modules/documents/repositories/invoices/clone.ts:21-24,39-49` (copies only single `taxRateId` when `lineTaxes.length === 1`, passes `null` otherwise); `apps/billing-api/src/modules/commercial-lines/resolve.ts:232-238`.

---

### 7. Canceling a quote leaves its customer share link active

- **What happens today:** Canceling a quote updates its status to Canceled without revoking its public share link, and the quote screen still treats canceled quotes as shareable.
- **Recommended answer:** Automatically revoke any active public share link when a quote is canceled (or show an explicit "Quote canceled" notice with no live offer) and remove the Share action for canceled quotes.
- **Worked example (JMD):** Staff emails a share link for a JMD 250,000.00 proposal, notices a pricing error, and cancels the quote. The next morning the customer clicks the link and still views the JMD 250,000.00 proposal as active instead of seeing that it was withdrawn.

> *Code reference:* `apps/billing-api/src/modules/documents/workflows/transition-quote.ts:178-185` (cancels quote without revoking share links); `apps/invoice/src/app/(app)/quotes/[quoteId]/_components/quote-actions.tsx:85-90` (`shareable` remains `true` on `CANCELED`).

---

### 8. Document numbers burn on draft creation and roll over the year in UTC instead of Jamaica time

- **What happens today:** Quotes and invoices claim their permanent sequence number as soon as a draft is created (so deleting a draft leaves a permanent gap), and year-based prefixes roll over at midnight UTC (7:00 PM in Jamaica).
- **Recommended answer:** Expand date tokens using the organization's configured timezone (Jamaica time), and decide whether to keep draft-time numbering (acceptable for internal tracking) or assign formal invoice numbers only on finalization to preserve gap-free audit sequences.
- **Worked example (JMD):** At 8:00 PM Jamaica time on 31 December (1:00 AM UTC on 1 January), staff creates a JMD 45,000.00 draft invoice and deletes it two minutes later. The number `INV-2027-0001` is stamped with the wrong year and permanently burned, leaving a gap before `INV-2027-0002`.

> *Code reference:* `apps/billing-api/src/modules/documents/document-numbers.repository.ts:16-22,44-74` (`new Date().getUTCFullYear()` / UTC tokens); `apps/billing-api/src/modules/documents/repositories/quotes/create.ts:102`; `apps/billing-api/src/modules/documents/repositories/invoices/create.ts:291,644`.

---

### 9. The global "+" quick-create menu checks the wrong permissions for Sales Receipts and Expenses

- **What happens today:** The quick-create menu checks the Create Invoices permission to show "+ Sales Receipt" and the View Expenses permission to show "+ Expense", rather than each feature's own create permission.
- **Recommended answer:** Gate "+ Sales Receipt" on the Create Sales Receipts permission and "+ Expense" on the Create Expenses permission so users only see actions they are authorized to save.
- **Worked example (JMD):** A cashier who is allowed to record a JMD 12,000.00 Sales Receipt (but not create customer Invoices) never sees "+ Sales Receipt" in the quick-create menu, while a reviewer who can only view a JMD 8,500.00 Expense sees "+ Expense" and hits a permission error when trying to save.

> *Code reference:* `apps/invoice/src/components/shell/global-add-actions.ts:57-71` (Sales Receipt checks `invoices.create`; Expense checks `expenses.view`).

---

### 10. The "Allow editing accepted quotes" setting has no effect

- **What happens today:** Turning on "Allow editing accepted quotes" in Settings changes nothing because the system rejects edits to every quote that is not in Draft, and the edit screen redirects away for any non-Draft quote.
- **Recommended answer:** Either wire the setting end-to-end (allowing limited non-financial or full edits on accepted quotes before conversion, with a clear audit trail) or remove the setting from Settings so admins are not misled.
- **Worked example (JMD):** An admin enables "Allow editing accepted quotes" so staff can add a delivery contact to an accepted JMD 180,000.00 quote, but opening Edit immediately redirects back and saving fails with an invalid-state error.

> *Code reference:* `packages/billing/src/modules.ts:82-87` (setting declaration); `apps/billing-api/src/modules/documents/documents.service.ts:100-112,442-443` (`assertQuoteDraftMutable` rejects all non-`DRAFT` before repository check at `repositories/quotes/update.ts:72-75`); `apps/invoice/src/app/(app)/quotes/[quoteId]/edit/page.tsx:30-31`.

---

## Round 3

### 11. Paid billable expenses stay "Invoiced" on the expense list, and credit-settled invoices never recover expenses

- **What happens today:** When an invoice containing billable expenses is paid in cash, the individual expense lines mark Recovered but the parent expense record stays stuck at "Invoiced"; when the invoice is settled by credit note, auto-applied credit, or a JMD 0.00 total, not even the expense lines mark Recovered.
- **Recommended answer:** Call the full expense recovery handler whenever any invoice becomes Paid (whether via cash payment, credit note, auto-applied credit, or JMD 0.00 finalization) and whenever a Paid invoice reverts to unpaid, recomputing both line statuses and the parent expense status together.
- **Worked example (JMD):** A team bills a JMD 35,000.00 reimbursable courier expense on an invoice. When the client pays JMD 35,000.00 by bank transfer, the Expenses list still shows the expense as "Invoiced" instead of "Recovered"; if the client settles it with a JMD 35,000.00 credit note instead, neither the expense line nor the expense record ever reaches "Recovered".

> *Code reference:* `apps/billing-api/src/modules/expenses/expense-billing.service.ts:254-288` (`onInvoicePaid`/`onInvoiceUnpaid` have zero production callers); `apps/billing-api/src/modules/payments/repositories/payments/shared.ts:351-352,400-402` (calls only line-level `markExpenseLinesRecoveredTx`/`markExpenseLinesUnrecoveredTx` without header recompute); credit-note/auto-credit/zero-total settlement paths at `credit-notes/shared.ts:287`, `invoices/settlement.ts:55`, `finalize-invoice.ts:165` omit expense recovery entirely.

---

### 12. Deleting a draft invoice (or voiding an invoice) leaves the parent expense showing "Invoiced"

- **What happens today:** Deleting a draft invoice or voiding an issued invoice unlinks the attached billable expense lines so they can be re-billed, but never recalculates the parent expense's overall status, leaving it displaying "Invoiced".
- **Recommended answer:** Recompute the parent expense's billing status inside the same transaction whenever its invoice link is cleared on draft deletion or invoice voiding so it cleanly returns to "Billable" (or "Partially Invoiced" if other lines remain billed).
- **Worked example (JMD):** Staff adds a JMD 20,000.00 billable supply expense to a draft invoice and then deletes the draft (or voids the invoice). The parent expense continues to show "Invoiced" on the Expenses list instead of returning to "Billable" for the next billing run.

> *Code reference:* `apps/billing-api/src/modules/documents/repositories/invoices/delete.ts:70-79` (`clearExpenseLinksForInvoiceTx` without header recompute); `apps/billing-api/src/modules/expenses/expense-billing.repository.ts:344-359` (same omission for `onInvoiceVoided`).

---

### 13. Draft quotes can be marked Accepted without ever being sent

- **What happens today:** Staff can move a quote directly from Draft to Accepted without first sending it or marking it Sent.
- **Recommended answer:** Decide whether direct Draft-to-Accepted is an intentional shortcut for phone or walk-in approvals; if kept, record who accepted it and when (or require passing through Sent for standard customer quotes).
- **Worked example (JMD):** A salesperson creates a JMD 300,000.00 draft quote, never emails or shares it with the client, and immediately marks it Accepted to convert it into an invoice, leaving no record of when the quote was actually presented to the customer.

> *Code reference:* `apps/billing-api/src/modules/documents/quote-lifecycle.ts:61-64` (`DRAFT -> ACCEPTED` allowed); `apps/billing-api/src/modules/documents/workflows/transition-quote.ts:111-133`; `apps/billing-api/src/modules/documents/documents.service.ts:529-536` (share links only allowed on `SENT`).

---

### 14. "Allow editing sent invoices" still locks finalized-unsent (Open) and Overdue invoices

- **What happens today:** Enabling "Allow editing sent invoices" unlocks non-line metadata edits only while an invoice is in Sent status; finalized invoices that were never emailed (Open) and unpaid Overdue invoices remain locked, and the backend allows more fields than the edit form exposes.
- **Recommended answer:** Apply the setting consistently across all unpaid collectible states (Open, Sent, and Overdue) for the same agreed list of safe non-financial fields (such as notes, purchase order number, and due date), keeping the form and backend rules identical.
- **Worked example (JMD):** An admin enables "Allow editing sent invoices" so staff can add a customer's purchase order number to an unpaid JMD 75,000.00 invoice. It works on a Sent invoice, but is blocked if the invoice was finalized without emailing (Open) or slipped one day past its due date (Overdue).

> *Code reference:* `apps/billing-api/src/modules/documents/repositories/invoices/update.ts:56-59` (only unlocks `status === 'SENT'`, accepts `orderNumber`, `subject`, `billingProjectId`, `customFields` beyond UI list); `apps/invoice/src/app/(app)/invoices/[invoiceId]/_lib/invoice-editability.ts:1-33` (`RESTRICTED_INVOICE_EDIT_FIELDS`).

---

### 15. Draft quote line items cannot be edited after creation

- **What happens today:** Once a draft quote is saved, users can edit header notes or dates, but cannot change its line items, quantities, prices, discounts, or taxes — they must delete and recreate the quote.
- **Recommended answer:** Support full line-item editing on Draft quotes (recalculating totals and clearing any stale approval) so staff can refine proposals without burning quote numbers.
- **Worked example (JMD):** Staff saves a draft quote for 2 consulting days at JMD 40,000.00 each (JMD 80,000.00) and the client asks for 3 days (JMD 120,000.00) before it is sent. Today staff cannot update the line and must delete the draft and start over.

> *Code reference:* `apps/billing-api/src/modules/documents/schemas/quote.ts:114-123` (`updateQuoteSchema` omits `lines` and monetary totals); `apps/billing-api/src/modules/documents/repositories/quotes/update.ts:21-101`.

---

## Round 4

### 16. Draft invoices cannot edit document discount, shipping, adjustment, or tax-inclusive mode

- **What happens today:** Editing a draft invoice allows changing lines, customer, and dates, but ignores or disallows changes to the document-level discount, shipping charge, adjustment, and tax-inclusive toggle.
- **Recommended answer:** Allow editing every commercial field on a Draft invoice (including document discount, shipping, adjustment, and tax-inclusive mode) and recalculate totals on save.
- **Worked example (JMD):** Staff saves a JMD 90,000.00 draft invoice and then realizes they left out JMD 4,500.00 in courier shipping and a JMD 5,000.00 trade discount. They cannot add those fields on the existing draft and must delete and recreate the invoice, burning an invoice number.

> *Code reference:* `apps/billing-api/src/modules/documents/schemas/invoice.ts:106-118` (`updateInvoiceSchema` omits `discountType`, `discountValue`, `shippingAmount`, `adjustmentAmount`, `taxInclusive`); `apps/billing-api/src/modules/documents/repositories/invoices/update.ts:72-111,200-205`.

---

### 17. Unpaid Overdue invoices can be voided in the system, but Void is hidden on screen

- **What happens today:** The system allows voiding an Overdue invoice with no payments or credit notes applied, but the invoice screen hides the Void button once an invoice becomes Overdue.
- **Recommended answer:** Show the Void action on unpaid Overdue invoices (matching the backend rule) with a confirmation dialog explaining that voiding reverses receivables, or explicitly restrict Overdue cancellations to credit notes or write-offs in both UI and backend.
- **Worked example (JMD):** A client cancels a JMD 65,000.00 order one day after the invoice due date while JMD 0.00 has been paid. Staff opens the invoice to void it, sees no Void button because the badge says Overdue, and has to raise an unnecessary credit note or write-off instead.

> *Code reference:* `apps/billing-api/src/modules/documents/workflows/void-invoice.ts:71-80` (allows `OPEN`, `SENT`, `OVERDUE` with zero paid/credited); `apps/invoice/src/app/(app)/invoices/[invoiceId]/_components/invoice-actions.tsx:185-186` (shows Void only for `OPEN` or `SENT`).

---

### 18. Lowering a numbering sequence only checks collision on the immediate next number

- **What happens today:** When an admin changes the next document number to a lower value, the system only checks whether that single next number already exists and does not check the numbers right after it.
- **Recommended answer:** Warn or block setting the next number below the highest issued number in the current prefix/year bucket (or automatically skip occupied numbers when issuing) so staff do not hit surprise failures on the following invoice.
- **Worked example (JMD):** Invoices `INV-0001` through `INV-0010` exist (totaling JMD 500,000.00), except `INV-0005` was deleted. An admin resets the counter to `0005`; the next JMD 25,000.00 invoice saves as `INV-0005`, and the invoice after that fails because `INV-0006` is already taken.

> *Code reference:* `apps/billing-api/src/modules/documents/document-sequences.repository.ts:131-138` (checks only the single candidate formatted at `nextNumber`).

---

### 19. Finalizing a JMD 0.00 invoice records "Open" instead of "Paid" in its activity history

- **What happens today:** Finalizing a JMD 0.00 invoice correctly sets the invoice status to Paid, but the activity log entry records that the status moved to "Open".
- **Recommended answer:** Record the actual resulting status ("Paid") in the finalization activity entry whenever a zero-total invoice settles immediately on finalization.
- **Worked example (JMD):** Staff creates a JMD 15,000.00 promotional service invoice with a 100% discount (JMD 0.00 total) and finalizes it. The invoice badge shows Paid, but an auditor reading the activity history sees "Status changed from Draft to Open" with no subsequent payment event.

> *Code reference:* `apps/billing-api/src/modules/documents/workflows/finalize-invoice.ts:125,211-216` (sets `status = 'PAID'` for zero total, but writes activity payload with `after: 'OPEN'`).

---

### 20. Past-due quotes do not automatically become Expired

- **What happens today:** Quotes with an expiry date in the past stay in Sent status indefinitely until a user manually marks them Expired.
- **Recommended answer:** Add a daily scheduled sweep (in the organization's timezone) that transitions Sent quotes past their expiry date to Expired, while still allowing an authorized user to extend the expiry date or clone a fresh quote if the customer comes back later.
- **Worked example (JMD):** Staff sends a JMD 140,000.00 quote valid for 14 days. Thirty days later, the Quotes list still shows it as an active "Sent" quote instead of "Expired", inflating the open sales pipeline.

> *Code reference:* `apps/billing-api/src/modules/documents/quote-lifecycle.ts:28-50` (manual `expire` transition only); `apps/billing-api/src/modules/billing-engine/billing-engine.repository.ts:208-245` (scheduled sweeps cover overdue invoices/recurring, no quote expiry sweep).

---

## Round 5

### 21. The Approvals sidebar menu requires Invoice View access, hiding the inbox from quote-only or expense-only approvers

- **What happens today:** The Approvals navigation item is only shown to users who have permission to view Invoices, even though Approvals also handles Quotes and Expenses.
- **Recommended answer:** Show the Approvals navigation item to any user who has permission to view or approve Quotes, Invoices, or Expenses (or a dedicated Approvals permission).
- **Worked example (JMD):** A project manager who approves JMD 500,000.00 Quotes and team Expenses — but is intentionally restricted from viewing company Invoices — logs in and cannot see Approvals in the sidebar at all.

> *Code reference:* `packages/billing/src/navigation.ts:470-476` (Approvals nav item requires `invoices.view`).

---

### 22. Recurring invoice and sales receipt exports share the Invoices export permission

- **What happens today:** Exporting Recurring Invoices or Sales Receipts checks the Invoices export permission rather than permissions for Recurring Invoices or Sales Receipts.
- **Recommended answer:** Give Recurring Invoices and Sales Receipts their own export permissions (defaulting them on for existing roles that hold Invoice Export so nothing breaks) so organizations can separate cash-counter reporting from accounts receivable exports.
- **Worked example (JMD):** An accountant wants a front-desk clerk to export JMD 450,000.00 of daily Sales Receipts without exporting open customer Invoices, but revoking Invoice Export blocks Sales Receipt exports too.

> *Code reference:* `apps/invoice/src/lib/api/resource-manifest.ts:485-486,543-544` (both `recurring-invoices` and `sales-receipts` export permissions map to `invoices.export`).

---

### 23. Timezone and fiscal year start live in four separate settings places

- **What happens today:** Timezone and fiscal year start are stored independently in Regional Preferences, Accounting Settings, Billing/Invoice settings, and Time Tracking, so different screens can disagree on what day or fiscal year an invoice belongs to.
- **Recommended answer:** Make organization-level Regional Preferences the single source of truth for timezone and fiscal year start across Billing, Accounting, and Time Tracking (with read-only links from the other settings pages).
- **Worked example (JMD):** A Jamaican business configures its fiscal year to start on 1 April and its timezone to Jamaica time in Regional Preferences, while Accounting still defaults to 1 January UTC — causing JMD 1,200,000.00 of late-March invoices to land in different financial years on different reports.

> *Code reference:* `packages/billing/src/modules.ts:267-282`; `apps/billing-api/prisma/schema/regional-preference.prisma:6-8`; `apps/billing-api/prisma/schema/accounting-settings.prisma:14`; `apps/time-api/prisma/schema/time.prisma:78`.

---

### 24. An unused "CRM" switch appears in Settings with no screens behind it

- **What happens today:** Organizations can toggle a "CRM" module on or off in Settings, but there are no CRM pages, navigation items, or features anywhere in the Invoice application.
- **Recommended answer:** Hide or remove the CRM toggle from Settings until a real CRM module ships, so admins do not enable a dead switch expecting sales pipeline features.
- **Worked example (JMD):** An admin turns on "CRM" in Settings hoping to track JMD 800,000.00 of open quotes through sales stages, refreshes the app, and sees no CRM menu or pages anywhere.

> *Code reference:* `packages/billing/src/modules.ts:293-301` (declares `crm` module toggle); `packages/invoice/src/modules.ts:4-9`; `apps/invoice/src/app/(app)/settings/modules/page.tsx:40-74` (renders toggle, while `apps/invoice/src/app` has no `/crm` route).
