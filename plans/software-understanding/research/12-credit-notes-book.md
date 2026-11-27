# Credit Notes Module Book: How Credit Notes Work, End to End

> **Repository verified:** `/root/wt/876-read` (`876` monorepo, branch `origin/main`)
> **Commit hash:** `4f60c98b528964f21e725076292ac4552f61dae4` (`4f60c98b5`)
> **Verified on:** 27 November 2026
> **Machine-readable seed:** `plans/software-understanding/research/12-credit-notes-seed.json`
> **Glossary baseline:** `plans/software-understanding/seed/876/GLOSSARY.md`, `apps/invoice/GLOSSARY.md`, `packages/billing/GLOSSARY.md` (not yet copied into `/root/wt/876-read`)

> **Executive truth for the owner:** The **Billing API backend** (`apps/billing-api`) has a solid financial core for credit notes: issuing, double-entry journal posting, Accounts Receivable (AR) tracking, applying credit to open invoices, FIFO auto-apply, cash refunds, approval thresholds, PDF/email delivery, tax summary reporting, and voiding (including the fix for **INV-218**, already merged on `origin/main` in `c4ea4fd8b`). However, **the Invoice app UI (`apps/invoice`) is NOT wired end to end**: submitting the "New Credit Note" form currently fails 100% of the time with HTTP 422 due to a schema mismatch in `POST /api/credit-notes`, there is no way to save a Draft (breaking approvals in the UI), no way to edit or delete a Draft anywhere, no UI to refund a credit note (`canRefund={false}`), and no button on an invoice to create a credit note against it. Everything below separates **what should be true (proposed rules)** from **what the code actually does today**, backed by `file:line` evidence.

---

## 1. What a Credit Note Is For (and When a Business Issues One)

A **Credit Note** is a formal sales document that reduces what a customer owes — or creates reusable customer credit on their account — **without editing or erasing an already-issued Invoice or Sales Receipt** (`apps/billing-api/prisma/schema/credit-note.prisma:1-4`).

A business issues a Credit Note when:
- A customer **returns damaged or unwanted goods** after an invoice or sales receipt was issued.
- The business **overcharged** a customer (wrong quantity, wrong unit price, missed discount, or wrong tax rate) on an invoice that has already been sent or paid.
- The business grants a **post-sale allowance or SLA credit** to be offset against the customer's next invoice.
- A **prepaid subscription is paused or downgraded**, returning unused prepaid time as account credit (`apps/billing-api/src/modules/subscriptions/repositories/credits.ts:14-15`).
- A **paid Sales Receipt is refunded**, where Billing creates a Credit Note and a cash Refund together so revenue, tax, and cash all stay balanced (`apps/billing-api/src/modules/documents/workflows/refund-sales-receipt.ts:35-38`).

### Everyday Example (JMD)

Suppose Kingston Supply Ltd sends Blue Mountain Coffee an invoice (`INV-000042`) for **JMD 57,500.00** (10 cases of cups at JMD 5,000.00 = JMD 50,000.00 + 15% GCT of JMD 7,500.00). On delivery, 2 cases are crushed and returned.

Instead of editing `INV-000042` after it has been issued:
1. Kingston Supply issues Credit Note `CN-000001` for **JMD 11,500.00** (JMD 10,000.00 + JMD 1,500.00 GCT). That immediately reduces Kingston Supply's sales revenue by JMD 10,000.00, reduces GCT payable by JMD 1,500.00, and gives Blue Mountain Coffee **JMD 11,500.00** of **unused credit**.
2. Kingston Supply then **applies** `CN-000001` to `INV-000042`. Now Blue Mountain Coffee only owes **JMD 46,000.00** on `INV-000042`, and `CN-000001` moves from **Open** to **Closed** (`balanceAmount = 0`).
3. If Blue Mountain Coffee had already paid `INV-000042` in full, Kingston Supply could either leave the **JMD 11,500.00** as **Open** credit to settle the next invoice, or record a **Refund** of JMD 11,500.00 to pay cash back.

**How it differs from similar actions:**
- **Voiding an Invoice** cancels an *unpaid* invoice completely before any money or credit touches it. A **Credit Note** handles partial adjustments, returns, or already-paid invoices while preserving an audit trail.
- A **Credit Note** reduces revenue/receivables without moving cash. A **Refund** moves cash back out to the customer (drawing down either an unapplied Payment or an Open Credit Note).

---

## 2. The Life of a Credit Note

`CreditNoteStatus` has exactly **five statuses** (`apps/billing-api/prisma/schema/enums.prisma:236-244`):

| Status | Meaning in plain English | Usable credit (`balanceAmount`) | Affects customer balance / GL? | Terminal? |
|---|---|---|---|---|
| **`DRAFT`** | Saved work-in-progress with an assigned number (`CN-000001`), not yet issued to the customer. | `0` (`record.ts:84`) | **No** — no ledger entry, no journal entry, no issued PDF snapshot (`record.ts:38-68,114-130`). | No |
| **`PENDING_APPROVAL`** | Submitted by staff and waiting for one or more approvers to sign off before issuance. | `0` | **No** — still unissued (`approvals.service.ts:831-863`). | No |
| **`OPEN`** | Issued and posted. Has remaining credit (`balanceAmount > 0`) that can be applied to open invoices or refunded. | `> 0` (starts at `totalAmount`) | **Yes** — Sales & Tax debited, AR credited; Customer `unusedCredits` increased (`issue.ts:105-152`, `record.ts:50-130`). | No |
| **`CLOSED`** | Issued credit note whose balance has reached `0` because all of it was applied to invoices, refunded, or both. | `0` | **Yes** — original issuance remains posted; applications reduced invoice balances and/or refunds paid out cash (`apply.ts:72-80`, `refunds/shared.ts:123-131`). | No (still voidable if zero refunds) |
| **`VOID`** | Permanently cancelled issued credit note. Every invoice application, GL journal entry, AR credit, and share link has been reversed. | `0` (`void.ts:91`) | **Net zero** — original credit is offset by a `CREDIT_NOTE_VOIDED` debit ledger entry and a reversing journal entry (`void.ts:78-112`). | **Yes** |

```mermaid
stateDiagram-v2
    [*] --> DRAFT : Create (saveAsDraft = true)
    [*] --> OPEN : Create (default) / Subscription / Sales Receipt Refund
    DRAFT --> PENDING_APPROVAL : Submit for approval
    PENDING_APPROVAL --> DRAFT : Approve (final) / Reject / Recall
    DRAFT --> OPEN : Issue (passes approval gate)
    OPEN --> OPEN : Partial apply to invoice OR partial refund
    OPEN --> CLOSED : Full apply to invoice OR full refund (balance = 0)
    OPEN --> VOID : Void (no refunds, open periods)
    CLOSED --> VOID : Void (no refunds, open periods)
    VOID --> [*]
```

### Every State Transition, Who May Do It, and What It Changes

| Move | Trigger & Code | Who may do it | Customer AR (`Customer`) | Customer Ledger (`CustomerLedgerEntry`) | General Ledger (`JournalEntry`) | Invoice / Refund / Links |
|---|---|---|---|---|---|---|
| `[*] → DRAFT` | `POST /api/v1/credit-notes` with `saveAsDraft: true` (`repositories/credit-notes/create.ts:114-167`, `record.ts:31-132`) | Billing: `credit-notes:write` *(not exposed in Invoice UI)* | Unchanged (`balanceAmount = 0`) | None | None | Burns sequence number; checks open accounting period on `issueAt` (`record.ts:37`); logs `billing.credit_note.created` (`create.ts:174-179`). |
| `[*] → OPEN` | `POST /api/v1/credit-notes` (`saveAsDraft` false/omitted) (`create.ts:120-180`, `record.ts:31-132`) | Billing: `credit-notes:write` / Invoice: `credit-notes.create` *(broken in UI today)* | `unusedCredits += totalAmount` (`customers-ar.repository.ts:34-46`) | `CREDIT_NOTE_ISSUED` (`CREDIT`, `totalAmount`) (`record.ts:115-127`) | **DR** Default Sales Income (`total - tax`) + **DR** Sales Tax Payable (`tax`) / **CR** Accounts Receivable (`total`) (`sales-posting.ts:491-542,910-961`) | Checks approval gate (`create.ts:120-147`); captures FX snapshot; triggers `documentIssued` PDF archive (`documents.service.ts:627-633`); logs `billing.credit_note.created` *(not `.issued`)*. |
| `DRAFT → PENDING_APPROVAL` | `POST /api/v1/approvals/submit` (`approvals.service.ts:746-886`) | Billing: `sales:write` (signed-in user) / Invoice: `credit-notes.edit` | Unchanged | None | None | Stores SHA-256 content hash of customer, currency, dates, terms, links, reason, lines, and total (`approvals.service.ts:225-300`); logs `billing.approval.submitted`. |
| `PENDING_APPROVAL → DRAFT` (Approve) | `POST /api/v1/approvals/:id/approve` (`approvals.service.ts:888-1035`) | Billing & Invoice: `invoices:approve` (cannot be preparer or submitter; must match rule approver users/roles if set) | Unchanged | None | None | Final required approval marks `ApprovalRequest` `APPROVED` and returns credit note to `DRAFT` — **does not auto-issue** (`approvals.service.ts:973-1007`). |
| `PENDING_APPROVAL → DRAFT` (Reject / Recall) | `POST /api/v1/approvals/:id/reject` or `/recall` (`approvals.service.ts:1037-1261`) | Reject: `invoices:approve` (self-rejection allowed); Recall: submitter or `sales:write` | Unchanged | None | None | Marks request `REJECTED` or `CANCELED` and returns credit note to `DRAFT`. |
| `DRAFT → OPEN` | `POST /api/v1/credit-notes/:id/issue` (`repositories/credit-notes/issue.ts:26-183`) | Billing: `credit-notes:write` / Invoice: `credit-notes.edit` | `unusedCredits += totalAmount` (`issue.ts:152`) | `CREDIT_NOTE_ISSUED` (`CREDIT`, `totalAmount`) (`issue.ts:138-150`) | **DR** Default Sales Income + **DR** Sales Tax Payable / **CR** Accounts Receivable (`issue.ts:105-120`) | Enforces approval gate (`issue.ts:70-94`) and open period (`:97`); captures FX snapshot (`:98-104`); sets `balanceAmount = totalAmount`; logs `billing.credit_note.issued`; triggers `documentIssued` PDF archive (`documents.service.ts:642-646`). |
| `OPEN → OPEN` or `CLOSED` (Apply) | `POST /api/v1/credit-notes/:id/apply` (`apply.ts:24-105`, `shared.ts:149-318`) OR `POST /api/v1/invoices/:id/apply-credits` (`apply-invoice-credits.ts:25-107`, `settlement.ts:66-196`) OR invoice finalize with `autoApplyCredits: true` (`finalize-invoice.ts:193-208`) | Manual apply: `credit-notes:write` (`credit-notes.edit`); From invoice: `sales:write` (`invoices.edit`) | `outstandingReceivable -= applied`; `unusedCredits -= applied` (`customers-ar.repository.ts:21-48`) | **None** (credit was already posted on issue) | **None** (AR was already credited on issue) | Creates `CreditNoteAllocation` row(s); decrements `Invoice.amountDue`, increments `Invoice.amountCredited`, recalculates `Invoice.status` (`PARTIALLY_PAID`, `OVERDUE`, or `PAID`); closes credit note when `balanceAmount = 0`. *(Does NOT mark billable expenses `RECOVERED`.)* |
| `OPEN → OPEN` or `CLOSED` (Refund) | `POST /api/v1/refunds` with `creditNoteId` (`refunds/create.ts:80-123`, `refunds/shared.ts:44-189`) OR `refundSalesReceiptWorkflow` (`workflows/refund-sales-receipt.ts:173-192`) | Billing: `payments:write` (tenant finance authority only; integration apps blocked with 403 at `refunds/create.ts:87-88`) *(not wired in Invoice UI)* | `unusedCredits -= refundAmount` (`refunds/shared.ts:187`) | `REFUND_ISSUED` (`DEBIT`, `refundAmount`) (`refunds/shared.ts:171-185`) | **DR** Accounts Receivable / **CR** Undeposited Funds (`sales-posting.ts:629-655,1027-1071`) | Creates `Refund` (`REF-000001`); decrements `balanceAmount`; sets `status = CLOSED` at `0`; enqueues `REFUND_ISSUED` subscription email if linked invoice is from a subscription (`refunds/create.ts:30-77`). |
| `OPEN` or `CLOSED` → `VOID` | `POST /api/v1/credit-notes/:id/void` (`repositories/credit-notes/void.ts:25-142`) | Billing: `credit-notes:void` / Invoice: `credit-notes.void` | `unusedCredits` drops by remaining balance; `outstandingReceivable` rises by reversed invoice allocations (`void.ts:112`) | `CREDIT_NOTE_VOIDED` (`DEBIT`, `totalAmount`) (`void.ts:98-110`) | Reversing journal entry mirroring the issued entry (`void.ts:78-85`, `sales-posting.ts:1073-1089`); stored in `voidJournalEntryId` | Blocked if `DRAFT`, `PENDING_APPROVAL`, `VOID`, any `refunds` exist, or either `issueAt` or `now` is in a closed period (`void.ts:42-65`). Marks active allocations `reversedAt = now`, restores invoice `amountDue`/`amountCredited`/`invoiceStatusBefore` *(bug: ignores later payments)*, revokes share links (`:119-125`), logs `billing.credit_note.voided`. |

### Blocked Transitions Confirmed in Code
- **`DRAFT` / `PENDING_APPROVAL` → `VOID`**: Refused with HTTP 409 `'Only an issued credit note can be voided.'` (`void.ts:47-54`, fixed by `c4ea4fd8b` for INV-218).
- **Refunded `OPEN` / `CLOSED` → `VOID`**: Refused with HTTP 409 `'A refunded credit note cannot be voided.'` (`void.ts:61-65`).
- **`PENDING_APPROVAL` → `OPEN` (Issue)**: Refused with HTTP 409 `billing/approval-pending` (`issue.ts:58-63`).
- **`DRAFT` / `PENDING_APPROVAL` / `CLOSED` / `VOID` → Apply or Refund**: Refused with HTTP 409 (`apply.ts:47-51`, `refunds/shared.ts:101-105`).
- **`CLOSED` → `OPEN` (Unapply single allocation)**: **Does not exist** — no unapply route exists anywhere in Billing (`documents.routes.ts:552-659`).
- **Delete `DRAFT` / Edit `DRAFT`**: **Does not exist** — no `PATCH` or `DELETE` route exists anywhere in Billing (`documents.routes.ts:552-659`).

---

## 3. Every Way a Credit Note Comes Into Being and How It Is Used Up

### How Credit Notes Are Created (6 Paths)

| # | Source / Path | Entry Point (`file:line`) | Initial Status | Approval Gate? | PDF Archive (`documentIssued`)? | Notes / Gotchas |
|---|---|---|---|---|---|---|
| 1 | **Standalone manual credit note** | `POST /api/v1/credit-notes` (`repositories/credit-notes/create.ts:29-192`) | `OPEN` (default) or `DRAFT` (`saveAsDraft: true`) | Yes (when `OPEN`, `:120-147`) | Yes when `OPEN` (`documents.service.ts:627-633`) | Requires active customer, enabled currency, 1–200 lines, `totalAmount > 0`. |
| 2 | **Linked to an Invoice** | `POST /api/v1/credit-notes` with `invoiceId` (`create.ts:71-88`) | `OPEN` or `DRAFT` | Yes (when `OPEN`) | Yes (when `OPEN`) | Checks customer & currency match only — **does NOT check invoice status, does NOT cap at invoice total, and does NOT auto-apply to that invoice** (`create.ts:26-27,71-88`). Not wired in Invoice UI. |
| 3 | **Linked to a paid Sales Receipt (manual)** | `POST /api/v1/credit-notes` with `salesReceiptId` (`create.ts:90-112`) | `OPEN` or `DRAFT` | Yes (when `OPEN`) | Yes (when `OPEN`) | Mutually exclusive with `invoiceId` (`schemas/credit-note.ts:165-171`). Requires `salesReceipt.status === 'PAID'`, same customer & currency. Not wired in Invoice UI. |
| 4 | **Sales Receipt Refund workflow** | `POST /api/v1/sales-receipts/:id/refund` (`workflows/refund-sales-receipt.ts:39-222`) | Created `OPEN` (`:160-171`), then **immediately `CLOSED`** by `createCreditNoteRefund` (`:173-192`) in the same transaction | **No** | **No** | Proportionally splits receipt tax using org rounding mode (`:140-149`); restores inventory stock if `returnLines` provided (`:93-127`); logs `billing.sales_receipt.refunded` only. |
| 5 | **Subscription Pause proration credit** | `pauseSubscription` when `creditBehavior === 'PRORATE_CREDIT'` on `IN_ADVANCE` subscription (`subscriptions/repositories/lifecycle.ts:635-668` → `credits.ts:15-118`) | `OPEN` | **No** | **No** | Records `metadata: { subscriptionId, source: 'PAUSE' }`; **hardcodes `taxAmount: 0n`** (`credits.ts:56`); emits no `billing.credit_note.*` event. |
| 6 | **Subscription Amendment / Downgrade proration** | `applySubscriptionAmendment` when `netAmount < 0n` (`subscriptions/repositories/amendments.ts:322-334` → `credits.ts:15-118`) | `OPEN` | **No** | **No** | Records `metadata: { subscriptionId, source: 'PRORATION' }`; **hardcodes `taxAmount: 0n`**; emits no `billing.credit_note.*` event. |

*Plus Draft Issuance:* Any `DRAFT` credit note moves to `OPEN` via `POST /api/v1/credit-notes/:id/issue` (`issue.ts:26-183`), checking the approval gate and triggering `documentIssued` PDF archiving (`documents.service.ts:642-646`).

### How Credit Notes Are Used Up (5 Paths)

1. **Manual apply from the Credit Note** (`POST /api/v1/credit-notes/:id/apply` → `repositories/credit-notes/apply.ts:24-105`): Staff chooses 1 to 100 distinct collectible invoices (`OPEN`, `SENT`, `PARTIALLY_PAID`, `OVERDUE`) in the same customer & currency and enters exact minor-unit amounts per invoice. Runs inside a `Serializable` transaction; closes the credit note when `balanceAmount` reaches `0`.
2. **Manual "Apply credits" from an open Invoice** (`POST /api/v1/invoices/:id/apply-credits` → `workflows/apply-invoice-credits.ts:25-107` → `invoices/settlement.ts:66-196`): Automatically drains **oldest unapplied cash payments first** (`paymentDate asc, id asc`), then **oldest `OPEN` credit notes** (`issueAt asc, id asc`) in the invoice's currency until the invoice is paid or credits run out. Supports `Idempotency-Key`.
3. **Auto-applied credit on Invoice Finalization** (`POST /api/v1/invoices/:id/finalize` with `autoApplyCredits: true` → `workflows/finalize-invoice.ts:193-208`): Runs the exact same FIFO `settleWithAvailableCredits` helper (payments first, then credit notes) inside the finalization transaction. Defaults to `autoApplyCredits: false` (`schemas/invoice.ts:347-351`).
4. **Auto-applied credit on Subscription Charge Invoicing** (`subscriptions/repositories/charges.ts:437-452`): When a subscription has `autoApplyCredits = true` and `invoiceMode !== 'DRAFT'`, newly billed subscription charge invoices automatically call `settleWithAvailableCredits`.
5. **Cash Refund from the Credit Note** (`POST /api/v1/refunds` with `creditNoteId` → `payments/repositories/refunds/create.ts:80-123` → `refunds/shared.ts:44-189`): Returns cash to the customer (recording optional payment mode and bank/deposit account in matching currency), reduces `balanceAmount`, closes the credit note at `0`, posts `DR Accounts Receivable / CR Undeposited Funds`, and writes `REFUND_ISSUED` (`DEBIT`) to the customer ledger. *(Also invoked automatically inside `refundSalesReceiptWorkflow`.)*

---

## 4. Settings That Change Credit Note Behaviour

Credit Notes itself has **no module-specific preferences** (`packages/billing/src/modules.ts:174-178`, `preferences: []`), so `/settings/modules/credit-notes` only shows the On/Off toggle. Its behaviour is controlled by **10 settings** spread across Billing and shared modules:

| Setting | Default | Where Stored (`billing-api`) | Where Configured in `apps/invoice` | Effect on Credit Notes |
|---|---|---|---|---|
| **Credit Notes module toggle** | `true` (optional module) | `billing_module_states` (`module='credit-notes'`) (`packages/billing/src/modules.ts:174-178`) | `/settings/modules/credit-notes` | Hides sidebar/UI and blocks 5 of 6 Billing API credit-note routes (bug: `GET /credit-notes/:id` omits the gate, `documents.routes.ts:591-605`). |
| **Document Numbering (`CREDIT_NOTE`)** | Prefix `CN`, 6-digit pad, suffix `null`, next `1` → `CN-000001` | `billing_document_sequences` (`document-numbers.repository.ts:3-74`) | `/settings/numbering` (`numbering-client.tsx:15`) | Assigns sequential number on **creation** (including Drafts); `{YYYY}`/`{YY}` expand in UTC. |
| **Default Customer Notes (`CREDIT_NOTE`)** | `"This credit note reflects an adjustment to your account."` | `billing_document_preferences` (`workspace-defaults.ts:71-75`, `create.ts:55-60,159-162`) | `/settings/preferences` ("Customer notes & terms") | Copied onto new credit notes when `notes` is omitted. |
| **Default Terms (`CREDIT_NOTE`)** | `null` | `billing_document_preferences` (`workspace-defaults.ts:71-75`, `create.ts:115-118`) | `/settings/preferences` ("Customer notes & terms") | Copied onto new credit notes when `terms` is omitted; included in approval content hash. |
| **Approval Threshold Rules (`CREDIT_NOTE`)** | None (`[]`) | `billing_approval_threshold_rules` (`approvals.service.ts:342-447`) | `/settings/approvals` (`approval-rules-settings.tsx:36,358`) | Matches currency (or all currencies) and `totalAmount >= minAmount`; strictest rule wins (`requiredApprovals`, then `minAmount`). Blocks issuance until approved. |
| **Discount Mode (`general.discount-mode`)** | `'line-and-transaction'` | `billing_module_preferences` (`modules.ts:257-274`, `discount-mode.ts:4-23`, `create.ts:34-36`) | `/settings/modules/general` | Rejects non-zero line `discountAmount` when set to `'none'` or `'transaction'`. (Credit notes have no transaction-level discount.) |
| **Rounding Mode (`general.rounding-mode`)** | `'half-up'` (`half-up`, `half-even`, `truncate`) | `billing_module_preferences` (`modules.ts:287-297`, `create.ts:45`, `refund-sales-receipt.ts:140`) | `/settings/modules/general` | Controls rounding on credit-note line subtotals, line tax, FX base-currency totals, and proportional tax on sales-receipt refunds. |
| **PDF Document Templates (`credit-note`)** | `'standard'` (15 layouts) | `billing_document_templates` & `billing_document_template_selections` (`presentation.ts:890-944`) | `/settings/templates?type=credit-note` & per-credit-note detail page | Controls PDF layout and archived snapshot; locked once issued (bug: `PENDING_APPROVAL` is also treated as locked at `presentation.ts:907` and `page.tsx:89`). |
| **Email Delivery Preferences & Templates** | `attach-pdf: true`, `encrypt-sent-pdfs: false`, `always-cc: ''`, `show-view-button: true`, `track-email-opens: false` | `billing_module_preferences` (`module='documents'`, `modules.ts:484-525`) + Communications email templates (`credit-note`) | `/settings/email` & `/settings/email/templates` | Controls PDF attachment, Always Cc, view button, and subject/body placeholders (`creditAmount`, `creditBalance`) when emailing `OPEN`/`CLOSED` credit notes (`document-email.service.ts:685-700`). |
| **Auto-Apply Credits (`autoApplyCredits`)** | `false` on invoice finalize | Request param (`schemas/invoice.ts:347-351`) & `Subscription.autoApplyCredits` (`charges.ts:437`) | Invoice Finalize modal / Subscription settings | When `true`, automatically drains oldest payments then oldest `OPEN` credit notes upon invoice finalization. |

*Also enforced globally:* **Enabled Currencies** (`billing_tenant_currencies`, `create.ts:37-38`), **Closed Accounting Periods** (`billing_accounting_periods`, `record.ts:37`, `issue.ts:97`, `apply.ts:46`, `void.ts:55-60`, `refunds/shared.ts:112`), **Custom Fields** (`resource = 'credit-note'`, `documents.service.ts:585-620`), and **Workflow Rules** (`billing.credit_note.created` / `billing.credit_note.issued`, `workflow-rules-settings.tsx:63-64`).

---

## 5. Screens in `apps/invoice` and the API Operations Behind Them

### Credit Note Screens in `apps/invoice`

| Screen / Route | Purpose & What a User Sees | Invoice App Permission | Next.js API Route (`apps/invoice`) | Billing API Route (`apps/billing-api`) | Billing Permission |
|---|---|---|---|---|---|
| **`/credit-notes`** (`(list)/page.tsx`, `layout.tsx`, `credit-notes-page-list.tsx`) | Split list/detail view with search, status filter (`All`, `Draft`, `Pending approval`, `Open`, `Closed`, `Void`), delivery filter bar, bulk PDF export, and `+ Add` button. | `credit-notes.view` + module `credit-notes` *(bulk export checks `invoices.export`)* | `GET /api/credit-notes` (`api/credit-notes/route.ts:53-75`) | `GET /api/v1/credit-notes` (`documents.routes.ts:552-574`) | `credit-notes:read` |
| **`/credit-notes/new`** (`credit-notes/new/page.tsx`) | Standalone create form: Customer, Currency, Reason, Credited Lines (free-text description, qty, unit price, discount, tax rate). **Currently broken on submit** (see Section 7 & 8). | `credit-notes.create` | `POST /api/credit-notes` (`api/credit-notes/route.ts:77-89`) | `POST /api/v1/credit-notes` (`documents.routes.ts:575-590`) | `credit-notes:write` |
| **`/credit-notes/[creditNoteId]`** (`[creditNoteId]/page.tsx`) | Detail card: number, status badge, total, remaining balance, reason, source invoice link, line items, Applications table, Refunds table, Approval bar, Delivery badges, PDF/Share/Email buttons, Issue/Apply/Void buttons, Template & preview. *(Refund button hardcoded off.)* | `credit-notes.view` (layout); `credit-notes.edit` (issue/apply/email/share); `credit-notes.void` (void); `invoices.approve` (approve/reject) | `GET /api/credit-notes/[id]`<br>`POST /api/credit-notes/[id]/issue`<br>`POST /api/credit-notes/[id]/void`<br>`GET /api/documents/credit-note/[id]/pdf` | `GET /api/v1/credit-notes/:id`<br>`POST /api/v1/credit-notes/:id/issue`<br>`POST /api/v1/credit-notes/:id/void` | `credit-notes:read`<br>`credit-notes:write`<br>`credit-notes:void` |
| **`/credit-notes/[creditNoteId]/apply`** (`[creditNoteId]/apply/page.tsx`) | Lists collectible invoices for the same customer & currency with amount inputs per invoice to apply remaining credit. *(Bug: loads only page 1 of all org invoices.)* | `credit-notes.edit` | `POST /api/credit-notes/[id]/apply` (`api/credit-notes/[creditNoteId]/apply/route.ts`) | `POST /api/v1/credit-notes/:id/apply` (`documents.routes.ts:625-640`) | `credit-notes:write` |
| **`/credit-notes/[creditNoteId]/email`** (`[creditNoteId]/email/page.tsx`) | Compose, preview, test-send, and email an `OPEN` or `CLOSED` credit note with optional PDF attachment. | `credit-notes.view` (prepare), `credit-notes.edit` (send/test) | `GET/POST /api/credit-notes/[id]/email`<br>`POST /api/credit-notes/[id]/email/test` | `GET/POST /api/v1/credit-notes/:id/email`<br>`POST /api/v1/credit-notes/:id/email/test` (`document-email.routes.ts:133-140,235-276`) | **`sales:read` / `sales:write`** *(mismatched)* |
| **`/credit-notes/[creditNoteId]/history`** (`[creditNoteId]/history/page.tsx`) | Delivery and activity history timeline for the credit note. | `credit-notes.view` | Via server `billing.documentDeliveries.timeline('credit-note', id)` | `GET /api/v1/documents/credit-note/:id/timeline` | `sales:read` |

### Related Touchpoints in Other Screens
- **Invoice Detail (`/invoices/[invoiceId]`)**: Displays applied Credit Notes with links (`invoices/[invoiceId]/page.tsx:366-384`), offers **"Apply credits"** (`invoice-actions.tsx:126-136` → `POST /api/v1/invoices/:id/apply-credits`) and **Finalize** with `autoApplyCredits` (`:113-125`), **but has NO "Create credit note" button**.
- **Sales Receipt Refund (`/sales-receipts/[salesReceiptId]/refund`)**: Creates a paired Credit Note + Refund automatically and links the resulting Refund from `/sales-receipts/[id]` (`sales-receipts/[salesReceiptId]/page.tsx:212-302`).
- **Refund Detail (`/refunds/[refundId]`)**: Links back to the source Credit Note (`/credit-notes/[id]`, `refunds/[refundId]/page.tsx:72-79`). **There is NO `/refunds/new` screen in `apps/invoice`.**
- **Approvals Inbox (`/approvals`)**: Filters and reviews `CREDIT_NOTE` approval requests (`approvals/page.tsx:41`, `approvals-inbox-client.tsx:42,53-54`).
- **Customer Transactions (`/customers/[customerId]/transactions`)**: Links credit-note ledger entries to `/credit-notes/[id]` (`transactions/page.tsx:74-75`).
- **Global `+` Quick-Add Menu**: **Omits "New Credit Note"** (`global-add-actions.ts:7-72`).
- **Reports**: Credit Note Details report (`reporting/executors/credit-note-details.ts:10-56`) and Tax Summary report (`reporting/tax-summary.repository.ts:127-131` offsets output tax using issued credit-note line tax snapshots).

---

## 6. Rules as Statements (Agreed vs Observed vs Proven)

Every statement below has `intent: proposed` (only the owner can set `agreed` or `rejected`) and all 26 statements are mirrored identically in `plans/software-understanding/research/12-credit-notes-seed.json` at commit `4f60c98b528964f21e725076292ac4552f61dae4`.

| Key | Kind | Risk | Observed | Statement (1 sentence) | Code Evidence (`4f60c98b5`) | Test Evidence |
|---|---|---|---|---|---|---|
| `credit-note-no-void-unissued` | `invariant` | **critical** | `matches` *(INV-218 fixed)* | Voiding a DRAFT or PENDING_APPROVAL credit note is refused with HTTP 409 and writes no customer ledger debit, no journal reversal, and no Accounts Receivable change. | `repositories/credit-notes/void.ts:47-54`; `apps/invoice/.../credit-notes/[creditNoteId]/page.tsx:105-110` | `void.test.ts:295-348`; `page.test.tsx:148-198` |
| `credit-note-invoice-ui-create-broken-schema` | `failure` | **critical** | **`differs`** *(needs an Issue)* | Submitting the New Credit Note form in the Invoice app should successfully create a credit note with decimal or whole quantities and optional tax rates. | `document-line-payload.ts:68,121` + `credit-note-create-form.tsx:24-26` vs `apps/invoice/src/app/api/credit-notes/route.ts:32-40` | `api/credit-notes/route.test.ts:29-33` (masks bug with numeric qty & no `taxRateId`) |
| `credit-note-void-reverses-allocations-safely` | `invariant` | **critical** | **`differs`** *(needs an Issue)* | When an issued credit note is voided, its active invoice allocations are reversed and each affected invoice's status is recomputed from its remaining payments, other credit notes, amount due, and due date rather than overwriting it with a stale snapshot. | `repositories/credit-notes/shared.ts:321-349` blindly restores `invoiceStatusBefore` | no test (mocked in `void.test.ts:114-117`) |
| `credit-note-journal-posting-on-issue` | `invariant` | **critical** | `matches` | Issuing a credit note posts a balanced general ledger entry (DR Default Sales Income + DR Sales Tax Payable / CR Accounts Receivable), writes a `CREDIT_NOTE_ISSUED` `CREDIT` customer ledger entry, and increases `Customer.unusedCredits` by `totalAmount`. | `sales-posting.ts:491-542,910-961`; `record.ts:50-130`; `issue.ts:105-152`; `customers-ar.repository.ts:34-46` | `sales-posting.test.ts:230-310,644-760`; `tax-snapshot.test.ts:102-182` |
| `credit-note-refund-blocks-void` | `invariant` | **critical** | `matches` | Once one or more cash refunds have been recorded against a credit note, voiding that credit note is refused with HTTP 409. | `repositories/credit-notes/void.ts:61-65` | `void.test.ts:314-348` |
| `credit-note-apply-validation-rules` | `invariant` | **critical** | `matches` | Only an OPEN credit note can be applied; every target invoice must be distinct, collectible, same customer and currency, receive no more than `amountDue`, and total allocations cannot exceed `balanceAmount`. | `schemas/credit-note.ts:220-233`; `apply.ts:47-51`; `shared.ts:149-256` | no test (mocked in `credit-note-activity.test.ts:70-71`) |
| `credit-note-approval-gate-and-self-approval-block` | `rule` | **critical** | `matches` | If an enabled `CREDIT_NOTE` approval threshold rule matches currency and `totalAmount`, issuance is blocked with 409 `billing/approval-required` until the required distinct non-self approvers approve the exact content hash. | `approvals.service.ts:225-300,342-447,538-602,888-1035`; `create.ts:120-147`; `issue.ts:70-94` | `approvals.content-hash.test.ts:828-891` |
| `credit-note-draft-delete-and-edit` | `rule` | **high** | **`absent`** *(needs an Issue)* | A credit note in DRAFT status should be editable and deletable by authorized staff so mistakes or rejected approvals can be corrected or discarded without issuing and voiding them. | `access.schemas.ts:28` declares `credit-notes:delete`; `documents.routes.ts:552-659` has no `PATCH` or `DELETE` | no test |
| `credit-note-save-as-draft-in-invoice-ui` | `rule` | **high** | **`differs`** *(needs an Issue)* | The Invoice app credit-note creation form and API route should support saving as Draft so approval workflows work end to end. | `schemas/credit-note.ts:139-143` vs `credit-note-create-form.tsx:117-122` & `api/credit-notes/route.ts:42-51` | no test |
| `credit-note-source-invoice-validation` | `rule` | **high** | **`differs`** *(needs an Issue)* | When a credit note specifies an `invoiceId`, the invoice must belong to the same customer and currency, should not be DRAFT or VOID, and its total credited amount should be validated against the invoice. | `repositories/credit-notes/create.ts:71-88` (no status or cap check) | no test |
| `credit-note-refund-ui-wiring` | `limitation` | **high** | **`differs`** *(needs an Issue)* | An open credit note's remaining balance can be returned to the customer as a cash Refund via Billing `POST /api/v1/refunds`, closing the credit note when balance hits zero. | `refunds/create.ts:80-123`; `refunds/shared.ts:44-189` vs `credit-note-lifecycle-actions.tsx:52` (`canRefund={false}`) | `refunds.repository.test.ts:188-243,497-530,583-625` (API only) |
| `credit-note-expense-recovery-on-settlement` | `rule` | **high** | **`differs`** *(needs an Issue)* | When an invoice containing billable expenses reaches PAID through a credit-note application or auto-applied credit, linked billable expenses should transition to `RECOVERED` (and revert on void). | `credit-notes/shared.ts:292-312` & `invoices/settlement.ts:42-63` omit expense recovery | no test |
| `credit-note-apply-screen-invoice-pagination` | `failure` | **high** | **`differs`** *(needs an Issue)* | Opening `/credit-notes/[id]/apply` should show every collectible invoice belonging to that customer in the credit note's currency. | `apps/invoice/.../credit-notes/[creditNoteId]/apply/page.tsx:56,91-107` loads only page 1 unfiltered | no test |
| `credit-note-unapply-without-void` | `limitation` | **high** | `matches` | Once applied to invoices, reversing an accidental credit-note allocation requires voiding the entire credit note (no individual unapply operation exists). | `documents.routes.ts:552-659`; `void.ts:67-76` | `void.test.ts:357-418` |
| `credit-note-apply-no-gl-journal` | `rule` | **high** | `matches` | Applying an OPEN credit note reduces invoice `amountDue`, increases `amountCredited`, lowers `balanceAmount`, and updates customer AR without posting a duplicate GL journal or ledger entry. | `apply.ts:31-89`; `shared.ts:224-318`; `settlement.ts:132-194` | `credit-note-activity.test.ts:115-177` |
| `credit-note-positive-total-and-discount-cap` | `invariant` | **high** | `matches` | Every credit note must contain 1–200 lines with positive unit amounts and quantities (up to 4 decimals), line discounts cannot exceed line subtotals, and total must be > 0. | `schemas/credit-note.ts:60-70,144`; `create.ts:49-51`; `shared.ts:58-96` | `tax-snapshot.test.ts:94-100` |
| `credit-note-line-tax-snapshot-and-override` | `rule` | **high** | `matches` | Each credit note line may snapshot one active tax rate (for Tax Summary reporting); an explicit `taxAmount` overrides computed tax; multi-tax lines are not supported. | `shared.ts:82-125`; `record.ts:93-109`; `tax-summary.repository.ts:127-131` | `tax-snapshot.test.ts:39-152` |
| `credit-note-auto-apply-fifo-order` | `rule` | **high** | `matches` | Automatic and invoice-initiated credit settlement drains oldest unapplied cash payments first, then oldest OPEN credit notes in the invoice's currency. | `invoices/settlement.ts:66-196`; `apply-invoice-credits.ts:61-68`; `finalize-invoice.ts:193-208`; `charges.ts:437-452` | `invoice-workflows.test.ts:489,774-912`; `credit-notes-and-apply-credits.routes.test.ts:150-205` |
| `credit-note-accounting-period-lock` | `invariant` | **high** | `matches` | Creating/issuing checks `issueAt`, applying checks today, refunding checks `refundedAt`, and voiding checks both original `issueAt` and today against closed accounting periods. | `record.ts:37`; `issue.ts:97`; `apply.ts:46`; `void.ts:55-60`; `refunds/shared.ts:112` | `tax-snapshot.test.ts:184-216`; `credit-note-activity.test.ts:149-177`; `refunds.repository.test.ts:188-243` |
| `credit-note-automated-sources-bypass-controls` | `risk` | **medium** | **`differs`** *(needs an Issue)* | Credit notes created by sales-receipt refunds and subscription pause/proration bypass approval gates, `documentIssued` archiving, and `billing.credit_note.*` events (and subscription credits hardcode `taxAmount = 0`). | `subscriptions/repositories/credits.ts:15-118`; `workflows/refund-sales-receipt.ts:160-192` | `charges-and-credits.test.ts:181-220`; `refund-sales-receipt.test.ts:236-255` |
| `credit-note-number-burned-on-draft` | `default` | **low** | `matches` | Creating a credit note (even with `saveAsDraft: true`) consumes the next `CREDIT_NOTE` sequence number (`CN-000001`) with `{YYYY}`/`{YY}` expanded in UTC. | `create.ts:154`; `record.ts:48-49`; `document-numbers.repository.ts:3-74` | `document-numbers.test.ts` |
| `credit-note-module-gate-missing-on-retrieve` | `permission` | **medium** | **`differs`** *(needs an Issue)* | Every Billing API credit-note endpoint should reject requests when the `credit-notes` module is disabled. | `documents.routes.ts:591-605` omits `module: 'credit-notes'` | no test |
| `credit-note-permission-split-across-subfeatures` | `permission` | **medium** | **`differs`** *(needs an Issue)* | Credit note actions should use consistent credit-note permissions rather than borrowing `sales:*`, `invoices:approve`, `billing.invoices.*`, or `invoices.export`. | `document-email.routes.ts:91-97,133-140`; `approvals.service.ts:303-323`; `credit-notes-list-data.tsx:72`; `navigation.ts:130-135` | `credit-note-access.test.ts` (covers core routes only) |
| `credit-note-email-and-share-deliverable-states` | `rule` | **medium** | `matches` | Emailing a credit note is allowed only in `OPEN` or `CLOSED` status, and voiding revokes all active customer share links. | `document-email.service.ts:244,685-689`; `document-share-links.repository.ts:36-42`; `void.ts:119-125` | `document-email.service.test.ts:1773-1800`; `credit-note-activity.test.ts:131-137`; `void.test.ts:396-398` |
| `credit-note-workflow-rule-unrestricted-status-edit` | `risk` | **medium** | **`differs`** *(needs an Issue)* | Automated workflow rules updating `notes` or `terms` on credit notes should only modify `DRAFT` credit notes, never `OPEN`, `CLOSED`, or `VOID`. | `workflow-rules.repository.ts:594-625` lacks status guard | `workflow-document-update-approval.test.ts` |
| `credit-note-detail-ui-void-and-template-guards` | `failure` | **low** | **`differs`** *(needs an Issue)* | Credit note detail UI should hide Void when refunds exist and treat `PENDING_APPROVAL` as unissued for template locking. | `apps/invoice/.../credit-notes/[creditNoteId]/page.tsx:89,105-110`; `presentation.ts:907` | `page.test.tsx:122,148-198` |

---

## 7. Known Defects

### Status of INV-218
- **INV-218 — "Voiding a draft credit note never changes what the customer owes":** **Fixed on `origin/main` at `4f60c98b5`** via commit `c4ea4fd8b` ("feat(invoice): the five agreed Invoice rules (owner answers, round 1)"). `voidCreditNote` (`apps/billing-api/src/modules/documents/repositories/credit-notes/void.ts:47-54`) now rejects `DRAFT` and `PENDING_APPROVAL` with HTTP 409 `'Only an issued credit note can be voided.'` without writing any ledger debit, journal reversal, or AR update, verified by `void.test.ts:295-348` and `page.test.tsx:148-198`.
- **Follow-on gap from Owner Answer Round 1 #1:** Owner Answer #1 agreed *"Draft and pending-approval credit notes cannot be voided; **they can be deleted**."* The block on voiding is shipped, but **draft deletion (`DELETE /api/v1/credit-notes/:id`) is still absent** — `needs an Issue`.

### New Defects Found During This Audit (All Recorded as `observed: differs` / `absent`)

1. **[CRITICAL] Invoice app `/credit-notes/new` cannot create any credit note (`422 request/invalid`)** — `needs an Issue`
   - `prepareDocumentLine` (`packages/invoice/src/react/document/document-line-payload.ts:68,121`) returns `quantity` as a `string` (e.g. `"1"`), and `InvoiceCreditNoteCreateForm` (`apps/invoice/src/app/(app)/credit-notes/_components/credit-note-create-form.tsx:24-26`) sends both string `quantity` and `taxRateId` to `POST /api/credit-notes`.
   - `apps/invoice/src/app/api/credit-notes/route.ts:32-40` validates with `z.strictObject` expecting `quantity: z.number().positive()` and omitting `taxRateId` — rejecting **100% of form submissions**.
2. **[CRITICAL] Voiding a credit note overwrites `Invoice.status` with a stale `invoiceStatusBefore` snapshot** — `needs an Issue`
   - `reverseCreditNoteAllocations` (`apps/billing-api/src/modules/documents/repositories/credit-notes/shared.ts:321-349`) restores `allocation.invoiceStatusBefore` instead of calling `projectCollectibleInvoiceStatus`. If another payment or credit note settled the invoice later, voiding this credit note corrupts the invoice's status.
3. **[HIGH] No `PATCH` (edit) or `DELETE` (delete draft) endpoint for Draft credit notes** — `needs an Issue`
   - Permission `credit-notes:delete` exists (`access.schemas.ts:28`), but no delete or edit route exists (`documents.routes.ts:552-659`). Mistaken or approval-rejected drafts cannot be fixed, deleted, or voided.
4. **[HIGH] Invoice UI cannot save a credit note as Draft (`saveAsDraft` missing), breaking approvals in the UI** — `needs an Issue`
   - `CreditNoteCreateForm` (`packages/invoice/src/react/credit-note-create-form.tsx:117-122`) and `POST /api/credit-notes` (`apps/invoice/src/app/api/credit-notes/route.ts:42-51`) omit `saveAsDraft`. Any active `CREDIT_NOTE` approval threshold makes creating credit notes from the UI impossible.
5. **[HIGH] Apply Credit Note screen loads only page 1 of unfiltered workspace invoices** — `needs an Issue`
   - `apps/invoice/src/app/(app)/credit-notes/[creditNoteId]/apply/page.tsx:56,91-107` calls `billing.invoices.list()` without customer filtering or pagination; eligible open invoices beyond page 1 silently disappear.
6. **[HIGH] Settling an invoice by credit note or auto-applied credit never marks billable expenses `RECOVERED`** — `needs an Issue`
   - `credit-notes/shared.ts:292-312` and `invoices/settlement.ts:42-63` omit expense recovery calls.
7. **[HIGH] Creating a credit note with `invoiceId` does not validate invoice status or cap at invoice total** — `needs an Issue`
   - `credit-notes/create.ts:71-88` permits linking credit notes to `DRAFT` or `VOID` invoices and crediting more than the invoice total.
8. **[MEDIUM] `GET /api/v1/credit-notes/:creditNoteId` omits `module: 'credit-notes'` gate** — `needs an Issue` (`documents.routes.ts:591-605`).
9. **[MEDIUM] Borrowed/inconsistent permissions across credit-note email, approvals, bulk export, and Billing nav** — `needs an Issue` (`document-email.routes.ts:91-97,133-140`, `approvals.service.ts:303-323`, `credit-notes-list-data.tsx:72`, `navigation.ts:130-135`).
10. **[MEDIUM] Workflow rules can edit `notes`/`terms` on `OPEN`, `CLOSED`, or `VOID` credit notes** — `needs an Issue` (`workflow-rules.repository.ts:594-625`).
11. **[MEDIUM] Automated credit notes (subscription pause/proration & sales-receipt refunds) bypass `documentIssued` PDF archiving and `billing.credit_note.*` events; subscription credits hardcode `taxAmount = 0`** — `needs an Issue` (`subscriptions/repositories/credits.ts:15-118`, `workflows/refund-sales-receipt.ts:160-192`).
12. **[LOW] Credit note detail UI shows Void button even when refunds exist, and locks template editing during `PENDING_APPROVAL`** — `needs an Issue` (`apps/invoice/src/app/(app)/credit-notes/[creditNoteId]/page.tsx:89,105-110`; `presentation.ts:907`).

---

## 8. Gaps: What Is Built But Not Wired End to End

This is the full inventory of capabilities that exist in one layer of 876 today but stop short of working end to end for a person in `apps/invoice`:

| Capability | What IS Built | What Is Missing / Disconnected | What Happens Today If You Try It |
|---|---|---|---|
| **Creating a credit note in Invoice UI** | Full form UI (`CreditNoteCreateForm`) with tax-rate picker + full Billing API `POST /api/v1/credit-notes`. | `apps/invoice/src/app/api/credit-notes/route.ts:32-40` expects numeric `quantity` and forbids `taxRateId`. | **Every submission fails with 422 `request/invalid`.** |
| **Creating a credit note from an Invoice** | Billing accepts `invoiceId` (`create.ts:71-88`), and `CreditNoteDetailCard` renders a `Source invoice` link (`credit-note-detail-card.tsx:134-152`). | No "Create credit note" action on `/invoices/[id]` (`invoice-actions.tsx`), and `/credit-notes/new` has no invoice picker or `?invoiceId=` prefill (`new/page.tsx:59-70`). | Users must open `/credit-notes/new` manually and cannot even link an invoice from the UI. |
| **Saving a Draft & Approval Workflow** | Billing supports `saveAsDraft: true`, `POST /:id/issue`, full `CREDIT_NOTE` approval rules, content-hash checking, `/approvals` inbox, and `DocumentApprovalBar` on `/credit-notes/[id]`. | `CreditNoteCreateForm` and `POST /api/credit-notes` omit `saveAsDraft`. | Users can never create a `DRAFT` in the Invoice UI; enabling an approval rule locks out credit-note creation in the UI. |
| **Editing or Deleting a Draft** | Permission `credit-notes:delete` exists in Billing (`access.schemas.ts:28`); `CreditNotesSection` already lists `'edit'` in `TAKEOVER_SEGMENTS` (`credit-notes-section.tsx:10`). | Zero `PATCH` or `DELETE` routes in `apps/billing-api` (`documents.routes.ts:552-659`) and zero edit/delete pages in `apps/invoice`. | A Draft credit note created via API (or rejected by an approver) is permanently stuck until issued and voided. |
| **Refunding an Open Credit Note** | Billing `POST /api/v1/refunds` handles full/partial credit-note refunds with GL & AR posting (`refunds/shared.ts:44-189`); shared React component `CreditNoteLifecycleActions` already has a `Refund` button (`credit-note-lifecycle-actions.tsx:70-77`). | `apps/invoice` hardcodes `canRefund={false}` (`credit-note-lifecycle-actions.tsx:52`) and has no `/refunds/new` or `/credit-notes/[id]/refund` page. | Users cannot refund a credit note in the Invoice app; they can only view refunds already created via API or Sales Receipt refund. |
| **Credit note optional fields on create** | Billing accepts `notes`, `terms`, `issueAt`, `salesReceiptId`, `customFields`, `itemId`, `priceId`. | `CreditNoteCreateForm` exposes only Customer, Currency, Reason, and free-text lines (`credit-note-create-form.tsx:136-198`); `POST /api/credit-notes` omits `salesReceiptId` and `customFields`. | Staff cannot pick catalog items, set an issue date, customize notes/terms, fill custom fields, or link a Sales Receipt in the UI. |
| **Unapplying a credit note from one invoice** | `CreditNoteAllocation` has `reversedAt`, `invoiceStatusBefore`, `invoicePaidAtBefore`. | Reversal is only called inside `voidCreditNote` (`void.ts:67-76`); no standalone unapply endpoint or UI button exists. | Fixing a misapplied credit requires voiding the entire credit note and issuing a new one. |
| **Item Variants on Credit Note Lines** | Prisma schema `CreditNoteLine` has `variantId`, `variantName`, `variantSku` (`credit-note-line.prisma:6-8`). | `CreditNoteLineSchema` (`schemas/credit-note.ts:36-89`), `ComputedLine` (`shared.ts:34-48`), and `record.ts:93-109` never accept or persist variant fields. | Variant columns on `billing_credit_note_lines` are permanently `NULL`. |
| **Global `+` Quick-Add Menu** | Global `+` menu lists 8 document types (`global-add-actions.ts:7-72`). | Credit Note is omitted from `ACTIONS`. | Users must navigate to Credit Notes in the sidebar to reach `/credit-notes/new`. |
| **Inventory Return on Credit Notes** | `returnStock` exists in `apps/billing-api/src/modules/inventory` and is wired into `refundSalesReceiptWorkflow` (`refund-sales-receipt.ts:119-127`). | Manual credit notes (`create.ts` / `issue.ts`) never call `returnStock`. | Returning tracked goods via a regular credit note against an invoice does not put stock back into inventory. |

---

## 9. Five Questions for the Owner (Riskiest First)

1. **Editing and deleting Draft credit notes** *(Risk: High — workflow deadlock)*
   - **Context:** Voiding Draft or Pending Approval credit notes is now blocked (INV-218), which protects customer balances — but today there is no edit or delete endpoint for Draft credit notes, so a mistaken or rejected draft is trapped forever.
   - **Question:** Should staff be able to both **edit** and **delete** Draft credit notes (with material edits cancelling any existing approval, just like invoices), or only delete drafts and create a new one?
   - **Recommended answer:** Support **both editing and deleting Draft credit notes** (cancelling approval on material edits), while keeping Pending Approval read-only until recalled or rejected. **Why:** It matches Invoices and Quotes, lets staff fix a rejected credit note without wasting another sequence number, and fulfills Owner Answer Round 1 #1 ("they can be deleted").

2. **Linking a credit note to a specific Invoice** *(Risk: High — over-crediting & bad audit links)*
   - **Context:** Today Billing lets a credit note link to a `DRAFT` or `VOID` invoice and lets total credit notes linked to an invoice exceed the invoice's own total (for example, issuing a JMD 80,000.00 credit note against a JMD 50,000.00 invoice).
   - **Question:** When a credit note references a specific invoice, should Billing block linking to Draft/Pending Approval/Void invoices and cap total linked credit notes at the invoice total?
   - **Recommended answer:** **Yes — require an issued invoice (`OPEN`, `SENT`, `PARTIALLY_PAID`, `OVERDUE`, `PAID`, or `UNCOLLECTIBLE`) and cap cumulative non-void credit notes linked to that invoice at the invoice total**, while keeping standalone credit notes uncapped for goodwill credits. **Why:** Prevents accidental double-crediting of the same invoice while still allowing standalone account credits.

3. **Unapplying a credit note from a single invoice without voiding** *(Risk: High — daily finance operations)*
   - **Context:** If staff apply a JMD 25,000.00 credit note (`CN-000010`) to `INV-000050` by mistake instead of `INV-000051`, today they cannot detach that allocation — they have to void `CN-000010` completely and create a brand-new credit note `CN-000011`.
   - **Question:** Should staff be able to **unapply** a single invoice allocation (returning that amount to the credit note's Open balance) without voiding the credit note?
   - **Recommended answer:** **Yes — add an Unapply action per allocation** (guarded by open accounting period and `credit-notes:write`, recomputing the invoice's current status). **Why:** Keeps the original customer-facing credit note number intact and avoids cluttering the ledger with void-and-reissue pairs.

4. **Default creation behaviour in the Invoice app (Draft vs immediate Open)** *(Risk: High — approvals usability)*
   - **Context:** Invoices save as Draft first, then Finalize; Credit Notes default to issuing immediately as `OPEN` on creation, and the Invoice app form has no "Save as draft" option. If an organization turns on a JMD 100,000.00 credit-note approval threshold, creating a JMD 120,000.00 credit note in the UI fails with a 409 error and no way forward.
   - **Question:** In the Invoice app, should `/credit-notes/new` offer both **"Save as draft"** and **"Issue credit note"** (automatically saving as Draft when an approval rule applies), or always save as Draft first like Invoices?
   - **Recommended answer:** **Offer both "Save as draft" and "Issue credit note", and automatically switch the primary action to "Save as draft" whenever an active approval rule matches the credit note total.** **Why:** Keeps small routine credits one-click fast while making approval workflows seamless.

5. **Refunding a credit note and returning stock from the Invoice app** *(Risk: Medium — customer & inventory accuracy)*
   - **Context:** Billing already supports recording a cash Refund against an Open credit note (e.g. refunding JMD 18,000.00 when the customer has no unpaid invoices), but the Refund button is switched off in `apps/invoice`; also, regular credit notes do not return tracked inventory items (only Sales Receipt refunds do).
   - **Question:** Should we wire the **Refund** button directly onto Open credit notes in `apps/invoice`, and should credit notes linked to catalog goods optionally return stock to inventory (matching Sales Receipt refunds)?
   - **Recommended answer:** **Wire the Refund button immediately** (low effort, backend already built and tested), and **add optional stock return on credit notes as a follow-up** after core Invoice UI create/draft/edit/delete is fixed. **Why:** Unblocks cash refunds right away without delaying the critical credit-note creation fix.

---

## 10. Try It Yourself: One-Screen Walkthrough in the Invoice App

> **Important heads-up before you click:** At commit `4f60c98b5`, **Step 2 will fail with an error in the browser** because `POST /api/credit-notes` rejects the string `quantity` (and `taxRateId`) sent by the form (`apps/invoice/src/app/api/credit-notes/route.ts:32-40`). Once that route bug is fixed (or if you open an existing credit note created via the Billing API or a Sales Receipt refund), Steps 3–6 work as described below.

1. **Open Credit Notes:** In the left sidebar under Sales, click **Credit Notes** (`/credit-notes`).
   - *You should see:* The Credit Notes list with status filter dropdown (`All`, `Draft`, `Pending approval`, `Open`, `Closed`, `Void`), search box, delivery filter bar, and the **Add** button.
2. **Create a Credit Note:** Click **Add** (`/credit-notes/new`), pick an active Customer, keep `JMD`, enter Reason `"Damaged goods return"`, add 1 line (`"2 damaged cases"`, qty `1`, rate `10000.00`), and click **Create credit note**.
   - *What happens today (bug):* Displays an inline error from HTTP 422 `request/invalid`.
   - *What you should see once fixed:* Redirects to `/credit-notes/<id>` showing status badge **`open`**, number `CN-000001`, total **JMD 10,000.00**, balance **JMD 10,000.00**, and a rendered PDF preview.
3. **Apply Credit to an Open Invoice:** On an **`open`** credit note with remaining balance, click **Apply** (`/credit-notes/<id>/apply`). Enter an amount up to the invoice's amount due (and up to the credit note balance) and click **Apply credit**.
   - *You should see:* Returns to `/credit-notes/<id>`. The **Applications** table now lists the invoice link and amount applied; **Balance** drops (if `0.00`, status badge changes to **`closed`**). Opening the linked invoice shows the credit in its payment/credit history and a reduced balance due.
4. **Alternative — Apply Credits from an Invoice:** Open any unpaid invoice for a customer who has unused credit and click **Apply credits** in the invoice toolbar.
   - *You should see:* Billing automatically applies the customer's oldest unapplied cash payments first, then oldest Open credit notes in the same currency, updating the invoice to `PARTIALLY_PAID` or `PAID`.
5. **Email or Download PDF:** On an **`open`** or **`closed`** credit note, click **PDF** to download, **Share** to copy a customer link, or **Email** (`/credit-notes/<id>/email`) to send it with the PDF attached, then open **History** (`/credit-notes/<id>/history`) to see the delivery record.
6. **Void (if no refund was recorded):** Click **Void** and confirm in the dialog.
   - *You should see:* Status changes to **`void`**, **Balance** becomes `0.00`, the **Applications** table clears (the credited invoice's balance due is restored), **Email** and **Share** disappear, and any previous share link stops working. *(On `DRAFT` or `PENDING_APPROVAL` credit notes, **Void** is hidden and refused by the API with 409.)*

---

## 11. Glossary Audit: Credit-Note Terms Missing From the Glossaries

Checked against `plans/software-understanding/seed/876/GLOSSARY.md`, `apps/invoice/GLOSSARY.md`, and `packages/billing/GLOSSARY.md`. Only **Credit Note**, **Refund**, **Document Sequence**, **Approval Workflow**, and **Document Delivery** currently appear. The following credit-note terms are **missing** and should be added when updating the glossaries:

- **Credit Note Allocation** *(or Credit Application)* — The portion of an open Credit Note applied against one specific open Invoice, reducing both the Invoice's amount due and the Credit Note's remaining balance.
- **Unused Credit** *(Customer Credit Balance)* — The total unapplied credit held for a Customer in a currency, equal to the sum of unapplied Payment amounts plus the remaining `balanceAmount` of all `OPEN` Credit Notes.
- **Draft Credit Note** — An unissued Credit Note that holds a sequence number but has zero usable balance and no customer ledger or general ledger posting.
- **Open Credit Note** — An issued Credit Note with positive remaining balance (`balanceAmount > 0`) available to apply to Invoices or return via Refund.
- **Closed Credit Note** — An issued Credit Note whose remaining balance has reached zero through Invoice applications and/or Refunds.
- **Voided Credit Note** — A permanently cancelled issued Credit Note whose invoice applications, customer ledger credit, general ledger entry, and share links have been reversed.
- **Standalone Credit Note** — A Credit Note issued directly to a Customer without referencing a specific source Invoice or Sales Receipt.
- **Auto-Apply Credits** — Automatic FIFO settlement that drains a Customer's oldest unapplied Payments first, then oldest Open Credit Notes in the same currency, when an Invoice is finalized.
- **Proration Credit** — An automatically issued Credit Note created when a prepaid Subscription is paused (`PRORATE_CREDIT`) or downgraded mid-period, crediting the unused portion of the service period.
- **Approval Threshold Rule** — An organization rule specifying a minimum document total (optional currency), required number of approvals, and authorized approver roles/users for a document type such as `CREDIT_NOTE`.
