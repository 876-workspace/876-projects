# What 876 Invoice Does Today and What Nobody Has Decided

> Source-verified inventory of 876 Invoice read from `/root/projects/876`. Records what the code does today separately from undecided product rules.

## Outcome

This survey documents what 876 Invoice does in `/root/projects/876` so module books describe real behavior without turning bugs into rules.

- **15 modules** live in `INVOICE_MODULES` (`packages/invoice/src/modules.ts`), built from 14 shared finance modules (`packages/billing/src/modules.ts:SHARED_FINANCE_MODULES`) plus `requests`. One Billing-only module (`documents`) holds 5 email/PDF settings used by Invoice.
- **2 Invoice modules lack workspace pages** (`general`, `crm`). Two top-level pages (`Approvals`, `Refunds`) are not modules.
- **High-risk code gaps found**: dead `allow-editing-accepted` quote setting; voiding draft credit notes writes false AR debits; fixed late fees ignore currency; approval hashes cover only currency and total; expense-recovery hooks are never called; global `+` menu checks wrong permissions.
- **No remaining global-table writes** like the pre-PR-#1046 `Currency` bug. Several repositories omit `tenantId` in `.update({ where: { id } })` after a prior scoped lookup, and two process-wide caches (`profileCache`, `moneyFormatters`) exist.

**Recommendation:** Seed the Invoice module books from this inventory, but decide the top 10 owner questions (Section 5) before publishing those behaviors as rules.

---

## Findings

### 1. Invoice Module Inventory

Invoice declares 15 modules in `INVOICE_MODULES` (`packages/invoice/src/modules.ts:INVOICE_MODULES`) over `SHARED_FINANCE_MODULES` (`packages/billing/src/modules.ts:SHARED_FINANCE_MODULES`). Navigation lives in `packages/billing/src/navigation.ts:invoiceNavigation`, permissions in `packages/core/src/access/catalogs.ts:invoicePermissionCatalog`, and API proxy policies in `apps/invoice/src/lib/api/resource-manifest.ts:RESOURCE_POLICIES`.

`BILLING_MODULES` (`packages/billing/src/modules.ts:BILLING_MODULES`) also defines 8 Billing-only or aggregate modules (`sales-orders`, `subscriptions`, `banking`, `purchases`, `payroll`, `discounts`, `sales`, `documents`). Invoice does not expose them as Invoice modules, except that Invoice reads and writes `documents` module preferences on `/settings/email` and exposes `/settings/subscription-emails` behind `subscriptions:read`.

#### Module Catalog

| Module key (`INVOICE_MODULES`) | Records | Owning service & primary tables | Permissions (`invoicePermissionCatalog` & finance plane) | Pages (`apps/invoice/src/app/(app)`) & toolbar/record actions | Settings (name, default, scope) | Depends on |
|---|---|---|---|---|---|---|
| `invoices` | Invoice, InvoiceLine, DocumentLineTax, InvoiceSendSchedule, LateFeeAssessment | `billing-api`: `billing_invoices`, `billing_invoice_lines`, `billing_document_line_taxes`, `billing_invoice_send_schedules`, `billing_late_fee_assessments`, `billing_invoice_preferences` | `invoices.{view,create,edit,delete,export,approve,void}`; finance: `sales:read/write`, `invoices:delete/void/approve` | `/invoices`, `/new`, `/[id]`, `/edit`, `/email`, `/reminder`, `/activity`, `/history`, `/expenses`, `/payments/new`. Actions: New Invoice, Export, Module settings; Edit, Finalize, Send, Mark sent, Schedule send, Send/Stop/Resume/Pause reminder, PDF, Delivery Note PDF, Packing Slip PDF, Share link, Apply credits, Record payment, Write off, Void, Clone, Make recurring, Delete | **Org (`modulePreference`)**: `hide-zero-value-lines` (`false`). **Org (`InvoicePreference`)**: `defaultTaxBehavior` (`EXCLUSIVE`), `defaultNotes` (`null`), `defaultTerms` (`null`), `allowEditingSentInvoices` (`false`), `allowTaxOverride` (`true`), `lateFeesEnabled` (`false`), `lateFeeCalculationType` (`PERCENTAGE`), `lateFeePercent` (`null`), `lateFeeAmount` (`null`), `lateFeeGraceDays` (`0`), `lateFeeGenerateAsDraft` (`true`). **Org (`DocumentPreference` / `DocumentSequence`)**: notes/terms (`null`), prefix `INV`, padding `6`, suffix `""`. **Customer**: `taxBehaviorOverride`, `lateFeeExempt`, `invoiceNotes`, `invoiceTerms`, `paymentTermId`, `defaultCurrency`, `defaultTaxRateId`, `defaultTaxExemptionId`, `priceListId`, `salespersonId` | `customers`, `items` (optional), `price-lists` (optional), `payments`, `credit-notes`, `expenses` (billable), `time-tracking` (time billing), `general` |
| `recurring-invoices` | RecurringInvoice, RecurringInvoiceLine, RecurringInvoiceRun | `billing-api`: `billing_recurring_invoices`, `billing_recurring_invoice_lines`, `billing_recurring_invoice_runs` | `recurring-invoices.{view,create,edit,delete}`; export uses `invoices.export`; finance: `recurring-invoices:read/write/delete` | `/recurring-invoices`, `/new`, `/[id]`, `/edit`. Actions: New Recurring Invoice, Status filter, Module settings; Pause, Resume, Stop, Edit, Delete | **Org (`modulePreference`)**: `default-generation-mode` (`draft`), `default-interval-unit` (`month`), `default-payment-term` (`""`). **Org (`DocumentPreference`)**: notes/terms (`null`) | `invoices`, `customers`, `items` (optional), `price-lists` (optional) |
| `quotes` | Quote, QuoteLine, DocumentLineTax, QuoteMilestone | `billing-api`: `billing_quotes`, `billing_quote_lines`, `billing_document_line_taxes`, `billing_quote_milestones` | `quotes.{view,create,edit,delete,export,approve}`; finance: `sales:read/write`, `quotes:delete/approve` | `/quotes`, `/new`, `/[id]`, `/edit`, `/email`, `/activity`, `/history`, `/share/[token]`. Actions: New Quote, Status filter, Module settings; Send, Mark sent, Accept, Decline, Cancel, Expire, Edit, Delete, Convert to invoice, Bill next stage, PDF, Share link | **Org (`modulePreference`)**: `accepted-quote-conversion` (`manual`), `allow-editing-accepted` (`false`), `hide-zero-value-lines` (`false`), `retain-customer-notes-on-conversion` (`true`), `retain-terms-on-conversion` (`true`). **Org (`DocumentPreference` / `DocumentSequence`)**: notes/terms (`null`), prefix `Q`, padding `6` | `customers`, `invoices` (for conversion), `sales-receipts` (for conversion), `items` (optional), `price-lists` (optional), `general` |
| `payments` | Payment, PaymentAllocation, Refund, PaymentMode, PaymentIntent, PaymentAttempt, PaymentMethod | `billing-api`: `billing_payments`, `billing_payment_allocations`, `billing_refunds`, `billing_payment_modes`, `billing_payment_intents`, `billing_payment_attempts`, `billing_payment_methods` | `payments.{view,create,edit,delete,export}`; finance: `payments:read/write/delete/export` | `/payments`, `/new`, `/[id]`, `/edit`, `/apply`, `/refund`, `/email`, `/history`; `/refunds`, `/refunds/[id]`. Actions: Record Payment, View refunds, Module settings; Edit, Apply to invoices, Refund, Email receipt, PDF, Share link, Delete (cancel) | **Org (`modulePreference`)**: `notify-admins-on-online-payment` (`true`). **Org (`DocumentSequence`)**: prefix `PAY` / `REF`, padding `6` | `customers`, `invoices`, `credit-notes` (refund source), bank accounts (`billing_bank_accounts`) |
| `credit-notes` | CreditNote, CreditNoteLine, CreditNoteAllocation | `billing-api`: `billing_credit_notes`, `billing_credit_note_lines`, `billing_credit_note_allocations` | `credit-notes.{view,create,edit,delete,void}`; finance: `credit-notes:read/write/delete/void` | `/credit-notes`, `/new`, `/[id]`, `/apply`, `/email`, `/history`. Actions: New Credit Note, Module settings; Issue, Apply to invoices, Email, PDF, Share link, Void | **Org (`DocumentPreference` / `DocumentSequence`)**: notes/terms (`null`), prefix `CN`, padding `6` | `customers`, `invoices`, `sales-receipts`, `payments` (refunds) |
| `sales-receipts` | SalesReceipt, SalesReceiptLine | `billing-api`: `billing_sales_receipts`, `billing_sales_receipt_lines` | `sales-receipts.{view,create,edit,delete,void}`; export uses `invoices.export`; global `+` checks `invoices.create/view`; finance: `sales-receipts:read/write/delete/void` | `/sales-receipts`, `/new`, `/[id]`, `/email`, `/history`, `/refund`. Actions: New Sales Receipt, Module settings; Refund, Void, Email, PDF, Share link | **Org (`DocumentPreference` / `DocumentSequence`)**: notes/terms (`null`), prefix `SR`, padding `6` | `customers`, `payments`, `items` (optional), `general` |
| `expenses` | Expense, ExpenseLine, ExpenseAttachment, MileageEntry, MileageRate, Vehicle, ExpenseCategory (ChartAccount) | `billing-api`: `billing_expenses`, `billing_expense_lines`, `billing_expense_attachments`, `billing_mileage_entries`, `billing_mileage_rates`, `billing_vehicles`, `billing_chart_accounts` | `expenses.{view,create,edit,delete,approve,void}`; global `+` checks `settings.view`; finance: `expenses:read/write/delete/approve/void`, `accounting:post` | `/expenses`, `/new`, `/[id]`, `/edit`; `/expenses/mileage`, `/new`, `/[id]`, `/edit`; `/settings/expenses/{categories,vehicles,mileage-rates}`. Actions: New Expense, New Mileage, Edit, Duplicate, Post, Void, Delete, Attachments, Expense PDF | **Org (`DocumentSequence`)**: prefix `EXP`, padding `6`. **Org (`Vehicle` / `MileageRate`)**: active vehicles & dated per-km/mile rates | `customers` (billable), `invoices` (billable), chart of accounts (`billing_chart_accounts`), vendors (`billing_vendors`) |
| `items` | Item, ItemVariant, ItemOption, ItemOptionValue, ItemIdentifier, ItemMedia, ItemStockMovement | `billing-api`: `billing_items`, `billing_item_variants`, `billing_item_options`, `billing_item_option_values`, `billing_item_identifiers`, `billing_item_media`, `billing_item_stock_movements` | `items.{view,create,edit,delete}`; finance: `catalog:read/write/delete` | `/items`, `/new`, `/[id]`, `/edit`, `/stock`, `/transactions`. Actions: New Item, Status filter, Module settings; Edit, Adjust stock, Manage variants, Delete | **Org (`modulePreference`)**: `product-variants` (`false`), `allow-duplicate-names` (`false`). **Item**: `taxExempt`, `defaultTaxRateId` | Tax rates (`billing_tax_rates`), `price-lists` (optional) |
| `price-lists` | PriceList, PriceListEntry, PriceListEntryTier | `billing-api`: `billing_price_lists`, `billing_price_list_entries`, `billing_price_list_entry_tiers` | `price-lists.{view,create,edit,delete}`; finance: `price-lists:read/write/delete` | `/price-lists`, `/new`, `/[id]`, `/edit`, `/import`. Actions: New Price List, Module settings; Edit, Import CSV, Export CSV, Delete | **Org (`modulePreference`, module `enabledByDefault: false`)**: `default-price-list` (`""`), `default-mode` (`PERCENTAGE`), `default-rounding` (`NEAREST`), `default-rounding-precision` (`2`) | `items`, `currencies` |
| `customers` | Customer, Contact, Address, CustomerLedgerEntry, CustomerImportReceipt, CustomerDocumentTemplate | `billing-api`: `billing_customers`, `billing_contacts`, `billing_addresses`, `billing_customer_ledger_entries`, `billing_customer_import_receipts`, `billing_customer_document_templates` | `customers.{view,create,edit,delete,export}`; finance: `customers:read/write/delete/export` | `/customers`, `/new`, `/import`, `/[id]`, `/edit`, `/transactions`, `/activity`, `/emails`, `/statement`, `/statement/email`, `/contacts/new`, `/contacts/[contactId]/edit`, `/requests/*`. Actions: New Customer, Import, Export, Export with layout, Status filter, Module settings; Edit, Archive/Restore, New Invoice/Quote/Payment, Statement, Email Statement | **Org (`modulePreference`)**: `default-customer-kind` (`INDIVIDUAL`), `default-payment-term` (`""`), `customer-code-numbering` (`false`), `customer-code-prefix` (`CUS-`). **Customer**: `defaultCurrency`, `language`, `paymentTermId`, `salespersonId`, `priceListId`, `defaultTaxRateId`, `defaultTaxExemptionId`, `taxBehaviorOverride`, `lateFeeExempt`, `invoiceNotes`, `invoiceTerms` | Core Identity (`api`) for Core-linked customers; `payment-terms`, `price-lists`, `tax-rates`, `requests` |
| `time-tracking` | TimeEntry, TimeTimesheet, TimeTimesheetEvent, TimePreferences; BillingProject, BillingClientApproval, BillingTimeInvoiceAllocation | `time-api`: `time_entries`, `time_timesheets`, `time_timesheet_events`, `time_preferences`. `billing-api`: `billing_projects`, `billing_client_approvals`, `billing_time_invoice_allocations` | `time.{view,log,approve,manage}`, `projects.{view,create,edit,delete}`, `time-billing.{view,manage}`, `client-approvals.{view,manage,approve,delete}` | `/time-tracking`, `/timesheet`, `/timesheet/new`, `/timesheet/weekly`, `/timesheet/[id]`, `/timesheet/[id]/edit`, `/projects`, `/projects/new`, `/projects/[id]`, `/projects/[id]/edit`, `/approvals`, `/approvals/[workerId]`, `/client-approvals`, `/client-approvals/new`, `/client-approvals/[id]`, `/settings/time-tracking`. Actions: Log Time, Start/Stop timer, Submit/Approve/Reject timesheet, Create/Send customer packet, Bill time to invoice | **Org (`TimePreferences` in `time-api`)**: `timeZone` (`America/Jamaica`), `weekStartsOn` (`1`), `roundingIncrementMinutes` (`0`), `roundingMode` (`up`), `approvalRequired` (`true`), `allowTimers` (`true`), `maxMinutesPerDay` (`1440`) | `customers`, `invoices` (time billing) |
| `requests` | Request, RequestNote, RequestForm, RequestFormSubmission, CustomerProfile, RequestCategoryDef, RequestPriorityDef, Team | `crm-api`: `requests`, `request_notes`, `request_forms`, `request_form_submissions`, `customer_profiles`, `request_categories`, `request_priorities`, `teams`; tasks in `work-api` | `requests.{view,create,edit,delete}`; flag `invoice-requests`; tasks/work grants (`tasks.*`) | `/requests`, `/new`, `/customers`, `/forms`, `/forms/new`, `/forms/[formId]`, `/[id]`, `/[id]/tasks`, `/[id]/activity`, plus `/customers/[id]/requests/*`. Actions: New request, New form, Edit, Delete, Add task/note | None declared in `INVOICE_MODULES` (flag-gated by `invoice-requests`) | `crm-api`, `work-api`, `customers` |
| `reports` | SavedReport, ReportPin, ImportMappingTemplate, ExportFieldTemplate | `billing-api`: `billing_saved_reports`, `billing_report_pins`, `billing_import_mapping_templates`, `billing_export_field_templates` | `reports.{view,export}`; nav requires `reports:read`; finance: `reports:read/write/export` | `/reports`, `/reports/[key]`, `/reports/saved/[id]`. Actions: Run report, Save report, Pin report, Export CSV/XLSX, Module settings | **Org (`modulePreference`)**: `timezone` (`America/Jamaica`), `fiscal-year-start-month` (`1`), `send-weekly-summary` (`false`) | Reads across `invoices`, `payments`, `expenses`, `credit-notes`, `customers`, `tax` |
| `general` | Shared transaction flags (no dedicated record table) | `billing-api`: `billing_module_preferences` | `settings.{view,edit}`; finance: `settings:read/write` | No workspace page; configured under `/settings/modules/general` and `/settings/preferences` | **Org (`modulePreference`)**: `salesperson-field` (`true`), `adjustment-field` (`true`), `shipping-charge-field` (`true`), `discount-mode` (`line-and-transaction`) | Used by `invoices`, `quotes`, `credit-notes`, `sales-receipts` |
| `crm` | Placeholder only (`enabledByDefault: false`) | None in Invoice | None in `invoicePermissionCatalog` | No workspace page; only toggle at `/settings/modules/crm` | None | Future CRM workspace |

**Other non-module workspace & cross-cutting settings (all Organization-scoped unless noted):**
- **Approvals (`/approvals`, `/settings/approvals`)**: `billing_approval_threshold_rules`, `billing_approval_requests`, `billing_approval_decisions` (`billing-api`). Nav checks `invoices.view`; approving uses `invoices:approve` (invoices & credit notes), `quotes:approve`, `expenses:approve`.
- **Documents / Email / Templates / Branding / Regional / Finance (`/settings/*`)**:
  - `documents` module preferences (`packages/billing/src/modules.ts:446-490`, org-scoped): `attach-pdf` (`true`), `encrypt-sent-pdfs` (`false`), `always-cc` (`""`), `show-view-button` (`true`), `track-email-opens` (`false`).
  - `RegionalPreference` (`apps/billing-api/prisma/schema/regional-preference.prisma`, org-scoped): `dateFormat` (`MMM d, yyyy`), `dateSeparator` (`-`), `timezone` (`America/Jamaica`), `fiscalYearStartMonth` (`1`), `fiscalYearStartDay` (`1`), `workWeekStartDay` (`monday`); plus `Tenant.defaultLanguage`.
  - `AccountingSettings` (`apps/billing-api/prisma/schema/accounting-settings.prisma`, org-scoped): `baseCurrency`, `fiscalYearStartMonth` (`1`), `accountCodesEnabled` (`true`), `accountCodesRequired` (`false`), `uniqueAccountCodes` (`true`), `accountingBasis` (`ACCRUAL`).
  - `TenantCurrency` (`apps/billing-api/prisma/schema/tenant-currency.prisma`, org-scoped): per-currency `name`, `symbol`, `numberFormat`, `isDefault`, `isEnabled`.
  - **User-scoped settings**: None found in `apps/invoice` or `billing-api` (no `personalization-api` integration or per-user preferences table; `/settings/users/[membershipId]/work-profile` is read-only Enterprise data).

---

### 2. Document Statuses and Allowed Moves

All statuses come from `apps/billing-api/prisma/schema/enums.prisma` and `apps/billing-api/prisma/schema/expense.prisma`.

#### Quotes (`QuoteStatus`)
Statuses: `DRAFT`, `PENDING_APPROVAL`, `SENT`, `ACCEPTED`, `DECLINED`, `EXPIRED`, `CANCELED`.

```mermaid
stateDiagram-v2
  [*] --> DRAFT : quotes.create
  DRAFT --> PENDING_APPROVAL : approvalsService.submit
  PENDING_APPROVAL --> DRAFT : approvalsService.approve / reject / recall
  DRAFT --> SENT : transitionQuoteWorkflow('send')
  SENT --> SENT : transitionQuoteWorkflow('send') [resend, keeps first sentAt]
  DRAFT --> ACCEPTED : transitionQuoteWorkflow('accept')
  SENT --> ACCEPTED : transitionQuoteWorkflow('accept') / respondToSharedQuote('accept')
  SENT --> DECLINED : transitionQuoteWorkflow('decline') / respondToSharedQuote('decline')
  DRAFT --> CANCELED : transitionQuoteWorkflow('cancel')
  SENT --> CANCELED : transitionQuoteWorkflow('cancel')
  DRAFT --> EXPIRED : transitionQuoteWorkflow('expire') [if expiresAt <= now]
  SENT --> EXPIRED : transitionQuoteWorkflow('expire') [if expiresAt <= now]
  DRAFT --> [*] : deleteQuote [hard delete, unexpired]
```

| From | To | Enforcing function | Notes |
|---|---|---|---|
| `DRAFT` | `PENDING_APPROVAL` | `approvalsService.submit` (`apps/billing-api/src/modules/approvals/approvals.service.ts:435`) | Blocks if `expiresAt <= now`. |
| `PENDING_APPROVAL` | `DRAFT` | `approvalsService.approve` / `reject` / `recall` (`approvals.service.ts:580,724`) | Approval returns doc to `DRAFT` with approved hash. |
| `DRAFT` or `SENT` | `SENT` | `resolveQuoteLifecycleTransition` (`quote-lifecycle.ts:35`) via `transitionQuoteWorkflow` (`workflows/transition-quote.ts:61`) | Blocked if expired; `DRAFT` checks `assertDocumentApproved`. |
| `DRAFT` or `SENT` | `ACCEPTED` | `resolveQuoteLifecycleTransition` (`quote-lifecycle.ts:61`) | `DRAFT` can accept directly without `SENT`! Shared link (`respondToSharedQuote`, `documents.service.ts:521`) allows `SENT` only. If `accepted-quote-conversion = draft-invoice-on-accept` and no stages, `documentsService.transitionQuote` auto-creates a draft invoice. |
| `SENT` | `DECLINED` | `resolveQuoteLifecycleTransition` (`quote-lifecycle.ts:66`) | Revokes active share links. |
| `DRAFT` or `SENT` | `CANCELED` | `resolveQuoteLifecycleTransition` (`quote-lifecycle.ts:72`) | Blocked if expired. Does NOT revoke share links (unlike `DECLINED`/`EXPIRED`). |
| `DRAFT` or `SENT` | `EXPIRED` | `resolveQuoteLifecycleTransition` (`quote-lifecycle.ts:42`) | Only when `expiresAt <= asOf`; never auto-mutates on read. Revokes share links. |
| `DRAFT` | Deleted | `deleteQuote` (`repositories/quotes/delete.ts:12`) + `assertQuoteDraftMutable` (`documents.service.ts:100`) | Hard delete; blocked if expired or not `DRAFT`. |

#### Invoices (`InvoiceStatus`)
Statuses: `DRAFT`, `PENDING_APPROVAL`, `OPEN`, `SENT`, `PARTIALLY_PAID`, `OVERDUE`, `PAID`, `UNCOLLECTIBLE`, `VOID`.
Collectible set (`platform/invoice-lifecycle.ts:3`): `OPEN`, `SENT`, `PARTIALLY_PAID`, `OVERDUE`.

```mermaid
stateDiagram-v2
  [*] --> DRAFT : invoices.create
  DRAFT --> PENDING_APPROVAL : approvalsService.submit
  PENDING_APPROVAL --> DRAFT : approvalsService.approve / reject / recall
  DRAFT --> OPEN : finalizeInvoiceWorkflow [total > 0]
  DRAFT --> PAID : finalizeInvoiceWorkflow [total == 0 or credits cover all]
  OPEN --> SENT : sendInvoiceWorkflow
  OPEN --> OVERDUE : markOverdue [dueAt < now, amountDue > 0]
  SENT --> OVERDUE : markOverdue
  PARTIALLY_PAID --> OVERDUE : markOverdue
  OPEN --> PARTIALLY_PAID : payment/credit allocation [0 < amountDue < total]
  SENT --> PARTIALLY_PAID : payment/credit allocation
  OVERDUE --> PARTIALLY_PAID : payment/credit allocation [only if not past due]
  OPEN --> PAID : payment/credit allocation [amountDue == 0]
  SENT --> PAID : payment/credit allocation
  PARTIALLY_PAID --> PAID : payment/credit allocation
  OVERDUE --> PAID : payment/credit allocation
  PAID --> OPEN : payment delete/edit or credit note void [restores invoiceStatusBefore]
  OPEN --> VOID : voidInvoiceWorkflow [no settlements]
  SENT --> VOID : voidInvoiceWorkflow [no settlements]
  OVERDUE --> VOID : voidInvoiceWorkflow [no settlements]
  OPEN --> UNCOLLECTIBLE : writeOffInvoiceWorkflow [amountDue > 0]
  SENT --> UNCOLLECTIBLE : writeOffInvoiceWorkflow
  PARTIALLY_PAID --> UNCOLLECTIBLE : writeOffInvoiceWorkflow
  OVERDUE --> UNCOLLECTIBLE : writeOffInvoiceWorkflow
  DRAFT --> [*] : deleteInvoice [hard delete]
```

| From | To | Enforcing function | Notes |
|---|---|---|---|
| `DRAFT` | `PENDING_APPROVAL` / back | `approvalsService.submit` / `approve` / `reject` / `recall` (`approvals.service.ts`) | Same approval pattern as quotes. |
| `DRAFT` | `OPEN` or `PAID` | `finalizeInvoiceInTransaction` & `applyInvoiceFinalizeEffects` (`workflows/finalize-invoice.ts:68,234`) | Checks approval gate, open accounting period, stock consumption, exchange snapshot, journal & AR ledger. Zero-total invoices become `PAID`. |
| `OPEN` | `SENT` | `sendInvoiceWorkflow` (`workflows/send-invoice.ts:36`) | Resending on `SENT`/`PARTIALLY_PAID`/`OVERDUE`/`PAID` keeps status unchanged. |
| `OPEN`/`SENT`/`PARTIALLY_PAID` | `OVERDUE` | `markOverdue` / `markOverdueAcrossActiveTenants` (`repositories/invoices/mark-overdue.ts:20,25`) | Triggered by sweep or late-fee run when `dueAt < asOf` and `amountDue > 0`. |
| Collectible | `PARTIALLY_PAID` / `PAID` / `OVERDUE` | `projectCollectibleInvoiceStatus` (`platform/invoice-lifecycle.ts:33`) via `applyPaymentAllocations`, `applyCreditNoteAllocations`, `settleWithAvailableCredits` | Order: `amountDue === 0 -> PAID`, else `dueAt < asOf -> OVERDUE`, else `amountPaid > 0 || amountCredited > 0 -> PARTIALLY_PAID`, else `sentAt != null -> SENT`, else `OPEN`. |
| Settled (`PAID`/`PARTIALLY_PAID`/etc.) | Prior status | `reversePaymentAllocations` (`payments/shared.ts`), `reverseCreditNoteAllocations` (`credit-notes/shared.ts:303`) | Restores stored `invoiceStatusBefore` and `invoicePaidAtBefore`. |
| Collectible (unsettled) | `VOID` | `voidInvoiceWorkflow` (`workflows/void-invoice.ts:30`) | Blocks `DRAFT`, `VOID`, `PAID`, or any invoice with payment/credit allocations. Restores stock, reverses journal, unlinks billable expenses, revokes share links. (UI `InvoiceActions` only shows Void for `OPEN`/`SENT`, not `OVERDUE`.) |
| Collectible (`amountDue > 0`) | `UNCOLLECTIBLE` | `writeOffInvoiceWorkflow` (`workflows/write-off-invoice.ts:28`) | Writes off full remaining `amountDue`, posts write-off journal, revokes share links. |
| `DRAFT` | Deleted | `deleteInvoice` (`repositories/invoices/delete.ts:12`) | Hard delete; unlinks subscription charges and expense lines. |

#### Recurring Invoices (`RecurringInvoiceStatus`)
Statuses: `ACTIVE`, `PAUSED`, `STOPPED`, `EXPIRED`. Enforced in `apps/billing-api/src/modules/documents/repositories/recurring-invoices.repository.ts`.

| From | To | Enforcing function | Notes |
|---|---|---|---|
| `[*]` | `ACTIVE` | `createRecurringInvoice` (`recurring-invoices.repository.ts:190`) | Created directly in `ACTIVE`. |
| `ACTIVE` | `PAUSED` | `transitionRecurringInvoice(..., 'pause')` (`:427`) | Only `ACTIVE` can pause. |
| `PAUSED` | `ACTIVE` or `EXPIRED` | `transitionRecurringInvoice(..., 'resume')` (`:451`) | Computes next future run; if schedule is exhausted (`endAt` or `maxCycles`), moves directly to `EXPIRED`. |
| `ACTIVE` or `PAUSED` | `STOPPED` | `transitionRecurringInvoice(..., 'stop')` (`:476`) | Terminal; clears `nextRunAt`. |
| `ACTIVE` | `EXPIRED` | `generateDueRecurringInvoice` (`:710-725`) | Moves to `EXPIRED` when `isRecurringScheduleExhausted` is true after generating a cycle. |
| Any (`generatedCount === 0`) | Soft-deleted (`STOPPED` + `deletedAt`) | `deleteRecurringInvoice` (`:487`) | Refuses delete if `generatedCount > 0`. |

#### Payments (`PaymentStatus`)
Enum values (`enums.prisma:534`): `PENDING`, `REQUIRES_ACTION`, `AUTHORIZED`, `PROCESSING`, `SUCCEEDED`, `FAILED`, `CANCELED`, `PARTIALLY_REFUNDED`, `REFUNDED`, `DISPUTED`.

| From | To | Enforcing function | Notes |
|---|---|---|---|
| `[*]` | `SUCCEEDED` | `payments.create` (`payments/repositories/payments/create.ts:44`), `recordSettledPayment` (`settled-payment.ts:36`), `paymentIntentsService.confirm` (`payment-intents.service.ts:123`) | All manual payments and manual-intent confirmations start directly at `SUCCEEDED`. |
| `SUCCEEDED` | `SUCCEEDED` (replaced) | `payments.update` (`payments/repositories/payments/update.ts:35`) | Reverses allocations/ledger/journal and re-applies; blocked if `refunds.length > 0` or status != `SUCCEEDED`. |
| `SUCCEEDED` or `PARTIALLY_REFUNDED` | `PARTIALLY_REFUNDED` or `REFUNDED` | `refunds.create` (`payments/repositories/refunds/create.ts:80`) | Refunds draw only from `unappliedAmount`. `amountRefunded === payment.amount -> REFUNDED`, else `PARTIALLY_REFUNDED`. |
| `SUCCEEDED` | `CANCELED` | `deletePayment` (`payments/repositories/payments/delete.ts:20`) / `reverseSettledPayment` (`settled-payment-reversal.ts:24`) | Blocked if any refunds exist; reverses allocations, ledger, journal, marks bank tx `EXCLUDED`. |
| *(Online attempts / intents)* | `REQUIRES_PAYMENT_METHOD` → `REQUIRES_CONFIRMATION` → `SUCCEEDED` / `CANCELED` | `paymentIntentsService` (`payment-intents.service.ts`); `PaymentAttempt`: `startPaymentAttempt` (`PROCESSING`) → `completePaymentAttempt` (`REQUIRES_ACTION` / `SUCCEEDED` / `FAILED` / `CANCELED`) in `provider-execution.repository.ts:242,303` | Note: `Payment` statuses `PENDING`, `REQUIRES_ACTION`, `AUTHORIZED`, `PROCESSING`, `FAILED`, `DISPUTED` exist in the Prisma enum, but no active code path writes them onto `billing_payments` (online gateway adapters are deferred per D02 in `payment-intents.service.ts:38`). |

#### Credit Notes (`CreditNoteStatus`)
Statuses: `DRAFT`, `PENDING_APPROVAL`, `OPEN`, `CLOSED`, `VOID`.

| From | To | Enforcing function | Notes |
|---|---|---|---|
| `[*]` | `DRAFT` or `OPEN` | `creditNotes.create` (`repositories/credit-notes/create.ts:28`) | Defaults to `OPEN` (immediate issue, checks approval gate) unless `saveAsDraft: true`. |
| `DRAFT` | `PENDING_APPROVAL` / back | `approvalsService.submit` / `approve` / `reject` / `recall` (`approvals.service.ts`) | Same approval flow. |
| `DRAFT` | `OPEN` | `issueCreditNote` (`repositories/credit-notes/issue.ts:26`) | Checks approval gate, open period, exchange snapshot, posts journal + AR credit. |
| `OPEN` | `OPEN` or `CLOSED` | `creditNotes.apply` (`repositories/credit-notes/apply.ts:24`), `settleWithAvailableCredits` (`invoices/settlement.ts:158`), `createCreditNoteRefund` (`refunds/shared.ts`) | Moves to `CLOSED` when `balanceAmount` hits `0`. |
| Any non-`VOID` (no refunds) | `VOID` | `voidCreditNote` (`repositories/credit-notes/void.ts:25`) | **Bug/Surprise:** Does NOT reject `DRAFT` or `PENDING_APPROVAL`; still writes a `CREDIT_NOTE_VOIDED` debit ledger entry for `totalAmount` even though no `CREDIT_NOTE_ISSUED` credit was ever written! |

#### Expenses (`ExpenseAccountingStatus` & `ExpenseBillingStatus`)
Expenses have **two independent status axes** (`apps/billing-api/prisma/schema/expense.prisma`):

1. **Accounting status**: `DRAFT`, `PENDING_APPROVAL`, `POSTED`, `VOID`.
   - `[*]` → `DRAFT`: `createExpense` (`expenses/expenses.service.ts:391`).
   - `DRAFT` ↔ `PENDING_APPROVAL`: `approvalsService.submit` / `approve` / `reject` / `recall` (`approvals.service.ts`).
   - `DRAFT` → `POSTED`: `postExpense` (`expenses/expense-posting.service.ts:298`). Checks `accounting:post`, approval gate, account classifications, posts journal.
   - `POSTED` → `VOID`: `voidExpense` (`expenses/expense-posting.service.ts:435`). Requires `reason`, `accounting:post`, open period, no invoiced lines; reverses journal.
   - `DRAFT` → Soft-deleted (`deletedAt`): `deleteExpense` (`expenses.service.ts:674`), blocked if invoiced or not `DRAFT`.
2. **Billing status** (line & header): `NOT_BILLABLE`, `UNBILLED`, `PARTIALLY_INVOICED`, `INVOICED`, `RECOVERED`.
   - `NOT_BILLABLE` ↔ `UNBILLED`: `createExpense` / `updateExpense` (`expenses.service.ts:470,645`) while `DRAFT`.
   - `UNBILLED` → `INVOICED` (header: `PARTIALLY_INVOICED` or `INVOICED`): `attachLinesToInvoice` (`expenses/expense-billing.service.ts:62`) on a `DRAFT` invoice.
   - `INVOICED` → `UNBILLED`: `detachLinesFromInvoice` (`:187`), `onInvoiceVoided` (`:229`, called from `voidInvoiceWorkflow`), and inline in `deleteInvoice` (`invoices/delete.ts:70` — **missing header recompute**).
   - `INVOICED` ↔ `RECOVERED`: `onInvoicePaid` (`:254`) and `onInvoiceUnpaid` (`:274`) exist and are exported, **but have zero production callers** — so `RECOVERED` is never reached today.

---

### 3. Quotes and Invoices Rules in Depth

Every rule below is verified from source. Money is stored as `bigint` minor units (e.g., cents for USD/JMD).

| Topic | Rule in plain words | Code path and symbol | Test path or none | Worked example |
|---|---|---|---|---|
| **Totals: line subtotal** | Non-catalog line subtotal is `unitAmount × quantity` (up to 4 decimal places), rounded half-up once per line. Catalog-priced lines (`priceId`) must use whole-number quantities only. | `packages/core/src/lib/money/document-totals.ts:calculateLineSubtotal`; `apps/billing-api/src/modules/commercial-lines/resolve.ts:buildCommercialLines` | `packages/core/src/lib/money/document-totals.test.ts`; `apps/billing-api/src/modules/commercial-lines/resolve.test.ts` | Unit `$10.01` (`1001`) × qty `1.5` (`15000/10000`) = `1501.5` → rounds half-up to `1502` (`$15.02`). |
| **Totals: line & document formula** | Line total = `subtotal − lineDiscount + (exclusive ? tax : 0)`. Document total = `sum(lineTotals) − documentDiscount + shipping + adjustment`. Quotes have no document discount, shipping, or adjustment fields. | `packages/core/src/lib/money/document-totals.ts:calculateDocumentTotals`; `apps/billing-api/prisma/schema/quote.prisma:Quote` | `packages/core/src/lib/money/document-totals.test.ts` | Two lines totaling `$100.00` + `$15.00` excl. tax = `$115.00`; minus `$10.00` doc discount + `$5.00` shipping − `$2.00` adjustment = `$108.00`. |
| **Totals: negative & cap checks** | Line discount cannot exceed line subtotal. Document discount cannot exceed pre-line-discount subtotal. Final document total cannot be below `0`. | `packages/core/src/lib/money/document-totals.ts:calculateDocumentTotals` (lines 317–371) | `packages/core/src/lib/money/document-totals.test.ts` | Subtotal `$100`, line discount `$60`, tax `$6` (line total `$46`): doc discount `$46` is accepted (total `$0`); doc discount `$50` fails with `billing/negative-document-total`. |
| **Rounding: line subtotal & exclusive tax** | Both round half-up (`(n + scale/2) / scale`) to the currency's minor unit. | `packages/core/src/lib/money/document-totals.ts:calculateLineSubtotal`, `calculateTax` | `packages/core/src/lib/money/document-totals.test.ts` | Net `101` cents × `15%` = `15.15` → `15` cents; net `110` cents × `15%` = `16.5` → `17` cents. |
| **Rounding: inclusive tax** | Inclusive tax computes `net = roundHalfUp(amount × 10^6 / (10^6 + scaledRate))`, then `tax = amount − net`. Exact halves round net up, so tax rounds down. | `packages/core/src/lib/money/document-totals.ts:calculateTax` (lines 261–266) | `packages/core/src/lib/money/document-totals.test.ts` | Inclusive amount `1000` cents at `15%`: `net = roundHalfUp(869.565...) = 870`, `tax = 130` cents. |
| **Rounding: percentage discounts** | Document editor percentage discounts (`resolvePercentageDiscount`, basis points) **truncate toward zero**. Billing-engine coupon/late-fee percentages (`calculateDiscount`, `calculateLateFee`) **round half-up**. | `packages/core/src/lib/money/document-totals.ts:resolvePercentageDiscount`; `apps/billing-api/src/modules/billing-engine/calculations.ts:calculateDiscount` | `packages/core/src/lib/money/document-totals.test.ts`; `apps/billing-api/src/modules/billing-engine/__tests__/calculations.test.ts` | `101` cents × `12.5%` (`1250` bp): `resolvePercentageDiscount` = `12` cents (`12.625` truncated); `calculateDiscount` = `13` cents. |
| **Rounding: stock units** | Fractional invoice quantities round **up** (`ceil`) to whole stock units when consuming inventory on finalize. | `packages/core/src/lib/money/document-totals.ts:stockUnitsForQuantity`; `workflows/finalize-invoice.ts:109` | `packages/core/src/lib/money/document-totals.test.ts` | Quantity `1.25` deducts `2` units from stock. |
| **Discounts: mode gate** | Org `general.discount-mode` (`line-and-transaction` default, `none`, `line`, `transaction`) rejects disallowed non-zero discounts on create/update/conversion. | `apps/billing-api/src/modules/documents/repositories/documents/discount-mode.ts:discountModeError` | `apps/billing-api/src/modules/documents/repositories/documents/discount-mode.test.ts` | With `discount-mode = 'line'`, an invoice with `discountAmount = 500` fails with `422 billing/discount-mode-restriction`. |
| **Discounts: tax interaction** | Line discounts reduce the taxable base (`net = subtotal − lineDiscount`). Document-level invoice discounts apply **after** line tax and never reduce tax. | `commercial-lines/resolve.ts:228,279`; `packages/core/src/lib/money/document-totals.ts:360-361` | `apps/billing-api/src/modules/commercial-lines/resolve.test.ts`; `document-totals.test.ts` | `$100` line, `15%` tax: `$20` line discount → tax is `$12` (total `$92`); `$20` document discount → tax stays `$15` (total `$95`). |
| **Taxes: exemptions & inheritance** | If customer has an active `CUSTOMER` tax exemption OR item has `taxExempt = true`, all line tax is stripped to `0`. Otherwise a line with no explicit tax inherits the customer's `defaultTaxRateId`. | `apps/billing-api/src/modules/commercial-lines/resolve.ts:buildCommercialLines` (lines 136–194) | `apps/billing-api/src/modules/commercial-lines/resolve.test.ts` | Customer has `defaultTaxRateId = 15% GCT` and no exemption; line omits `taxRateId` → `15%` applied automatically. |
| **Taxes: multi-tax & compound** | Multiple taxes on a line (`line.taxes[]`) must all be exclusive. Plain taxes apply to `netAmount`; compound taxes apply to `netAmount + prior taxes`, each rounded half-up separately. | `packages/core/src/lib/money/document-totals.ts:calculateLineTaxes`; `commercial-lines/resolve.ts:246-270` | `document-totals.test.ts`; `commercial-lines/resolve.test.ts` | Net `$100`, Tax A `10%` plain = `$10`, Tax B `5%` compound on `$110` = `$5.50`; total tax = `$15.50`. |
| **Taxes: manual override** | When `InvoicePreference.allowTaxOverride` is `true` (default), explicit `line.taxAmount` overrides calculated tax (forbidden alongside multi-tax). When `false`, manual `taxAmount` on unrated lines is rejected and ignored on rated lines. | `commercial-lines/resolve.ts:232-280`; `tax/tax-structures.service.ts:taxOverrideAllowed` | `commercial-lines/resolve.test.ts`; `tax/tax-structures.service.test.ts` | `allowTaxOverride = false`, unrated line with `taxAmount = 500` → `422` error. |
| **Currency: resolution & enablement** | Currency resolves `params.currency → customer.defaultCurrency → tenant.defaultCurrency`, and must be enabled in `TenantCurrency`. Base currency locks permanently once any financial record exists. | `repositories/quotes/create.ts:75-78`; `repositories/invoices/create.ts:597-602`; `currencies/currencies.repository.ts:hasTenantFinancialActivity`, `setDefaultCurrencyRow` | `currencies/__tests__/currencies.per-org.test.ts` | Org base `JMD`, customer default `USD`: new invoice defaults to `USD`; fails if `USD` is disabled. |
| **Currency: exchange snapshot** | Captured on quote send/accept and invoice finalize (and payment/credit-note issue). Uses manual override or most recent rate on/before UTC day (`manual` wins over feed on same day), rounded half-up across currency scales. | `currencies/exchange-rates.service.ts:captureExchangeSnapshot`, `convertToBaseMinorUnits` | `currencies/__tests__/exchange-rates.test.ts` | `USD 100.00` (`10000`, scale 2) at rate `156.5` to `JMD` (scale 2) → `baseCurrencyTotal = 1565000` (`JMD 15,650.00`). |
| **Numbering: allocation & format** | Numbers are allocated on **draft create** via atomic upsert on `DocumentSequence`: `PREFIX-000001` or `PREFIX-000001-SUFFIX`. Defaults: `Q` / `INV`, padding `6`. `{YYYY}` and `{YY}` expand using **UTC year**. Deleted drafts leave gaps. | `documents/document-numbers.repository.ts:nextDocumentNumber`, `formatDocumentNumber`, `replaceYearTokens` | `documents/__tests__/document-numbers.test.ts`; `document-sequences.repository.test.ts` | Prefix `INV-{YYYY}`, next `42`, padding `4`, suffix `JM` in 2026 UTC → `INV-2026-0042-JM`. |
| **Numbering: sequence edits** | Changing sequence checks only whether the **single next** preview collides with an existing row; later numbers are not checked. | `documents/document-sequences.repository.ts:documentSequences.update` (lines 133–138) | `documents/__tests__/document-sequences.repository.test.ts` | If `INV-000001` was deleted and `INV-000002` exists, setting `nextNumber = 1` succeeds; creating a 2nd invoice collides on `INV-000002`. |
| **Editing after sending: invoices** | `DRAFT` allows header, lines, `issueAt`, `exchangeRateOverride` (not header discount/shipping/adjustment). `SENT` allows only header edits (no lines, no `issueAt`, no `exchangeRateOverride`) if `allowEditingSentInvoices = true`. `OPEN`, `PARTIALLY_PAID`, `OVERDUE`, `PAID`, `VOID`, `UNCOLLECTIBLE` cannot be edited. | `repositories/invoices/update.ts:update`; `apps/invoice/.../invoice-editability.ts:getInvoiceEditability` | `documents/repositories/invoices/update.test.ts` | `SENT` invoice with `allowEditingSentInvoices = true`: updating `notes` succeeds; sending `lines` returns `409`. |
| **Editing after sending: quotes** | `quotes.update` only edits header fields (never line items, even on `DRAFT`). Repo allows `ACCEPTED` edits when `allow-editing-accepted = true`, **but `documentsService.updateQuote` calls `assertQuoteDraftMutable` first**, blocking all non-`DRAFT` quotes. | `documents/documents.service.ts:assertQuoteDraftMutable`, `updateQuote`; `repositories/quotes/update.ts:update` | `documents/repositories/quotes/mutation.test.ts` | Updating `notes` on an `ACCEPTED` quote with `allow-editing-accepted = true` returns `409 billing/quote-invalid-state`. |
| **Billing stages (quote conversion)** | Quotes may define fixed or percentage milestones summing exactly to `quote.totalAmount`. Stage tax uses cumulative pro-rata (`((billed + amt) × quoteTax) / quoteTotal − billedTax`). Stage invoices cannot have lines edited. | `repositories/quotes/billing-stages.ts:buildQuoteBillingStages`, `quoteBillingTax`; `repositories/invoices/create.ts:204-318` | `documents/repositories/quotes/billing-stages.test.ts`; `create-quote.test.ts` | `$1,000` quote with `$150` tax, 2 stages of `50%` (`$500` each) → each stage invoice gets `$75` tax and `$425` subtotal. |
| **Voiding** | Only unsettled collectible invoices (`OPEN`, `SENT`, `PARTIALLY_PAID`, `OVERDUE` with zero payment/credit allocations) can be voided. Restores stock, reverses journal, credits AR ledger, unlinks billable expenses, revokes share links. Quotes cannot be voided (they `cancel` or `decline`). | `workflows/void-invoice.ts:voidInvoiceWorkflow` | `documents/workflows/invoice-workflows.test.ts` | `OPEN` invoice with `$0` paid → `VOID`, stock restored, share links revoked. Invoice with `$1` payment → `409`. |
| **Deleting** | Only `DRAFT` invoices (in open accounting period) and unexpired `DRAFT` quotes (in open period) can be hard-deleted. Invoice delete unlinks subscription charges and expense lines (without recomputing parent expense header). | `repositories/invoices/delete.ts:deleteInvoice`; `repositories/quotes/delete.ts:deleteQuote` | None dedicated for `deleteInvoice` / `deleteQuote` found in `repositories/invoices/` or `repositories/quotes/` (covered indirectly in service/route tests) | `DRAFT` invoice → deleted; `OPEN` invoice → `409 Only draft invoices can be deleted.` |
| **Sending** | Quotes can be emailed/marked-sent in `DRAFT` or `SENT` (unexpired; `DRAFT` checks approval gate and transitions to `SENT` before PDF render so PDF archives against the issued snapshot). Invoices must be finalized (`OPEN`/`SENT`/`PARTIALLY_PAID`/`OVERDUE`/`PAID`) first. Max 5 attachments; open-tracking splits internal Always-Cc/BCC into an untracked copy; `encrypt-sent-pdfs` locks customer-facing PDFs against editing. | `documents/document-email.service.ts:sendDocumentEmail`, `deliver`; `document-delivery-actions.ts:markDocumentSent`; `document-rendering/document-pdf.service.ts:documentPdfService.render` | `document-email.service.test.ts`; `document-email-open-tracking.test.ts`; `document-delivery-actions.test.ts` | Emailing a `DRAFT` quote transitions it to `SENT`, locks the snapshot PDF, emails the customer (tracked if enabled), and sends an untracked copy to `always-cc`. |

---

### 4. Global / Module Mutable State and Unscoped Settings Audit

PR #1046 (`494d6c910`) fixed the shared-table currency bug by removing `upsertCurrencyRow` (which previously mutated the global `Currency` table without a `tenantId`) and moving display overrides (`name`, `symbol`, `numberFormat`) onto `TenantCurrency`.

A full scan of `apps/billing-api/src`, `apps/invoice/src`, `apps/time-api/src`, `apps/crm-api/src`, `packages/core/src`, `packages/billing/src`, and `packages/invoice/src` found **zero remaining writes to global catalog tables** (`Currency`, `Language`, `PaymentProvider`). Every suspicion found is listed below with its status.

| Item | Path and symbol | What the code does | Classification | Risk / Notes |
|---|---|---|---|---|
| **Process-wide org profile cache** | `apps/billing-api/src/providers/identity/client.ts:profileCache` (line 21), `invalidateOrganizationProfileCache` (line 62) | Module-level `Map<string, { expiresAt, value }>` caching organization document profiles for 60s, keyed by `organizationId`. | **Confirmed by reading** (intentional cache; multi-instance staleness) | Keyed by `organizationId` so orgs do not leak into each other, **but** no max-size eviction (unbounded growth) and `invalidateOrganizationProfileCache` only clears the local Node process, leaving other replicas stale up to 60s. |
| **Process-wide `Intl.NumberFormat` cache** | `packages/core/src/lib/money/currency.ts:moneyFormatters` (line 141) | Module-level `Map<string, Intl.NumberFormat>` keyed by `${locale}:${code}`. | **Confirmed by reading** (benign, read-only per key) | Pure formatting objects keyed by locale+ISO code; does not store org overrides. Unbounded if fed arbitrary locale strings. |
| **Module-level mutable document source registry** | `apps/billing-api/src/modules/document-rendering/presentation.ts:sources` (line 1073) & `apps/billing-api/src/platform/document-issued.ts:listener` (line 20) | Module-level `let` singletons set once at startup in `buildRoutes()`. | **Confirmed by reading** (startup wiring, not tenant data) | Safe in production startup; can leak across tests if not reset. |
| **Module-level UI key counters** | `apps/invoice/src/app/(app)/expenses/_components/expense-form.tsx:lineKey` (line 60); `packages/invoice/src/react/panels/custom-fields-settings-panel.tsx:optionRowSequence` (line 422); `packages/invoice/src/react/panels/reminder-policy-panel.tsx:draftSequence` (line 34) | Module-level `let = 0` incremented for client React keys. | **Confirmed by reading** (client UI only) | Safe in browser; could cause SSR hydration mismatch if ever invoked during SSR. |
| **Process-wide metrics counter** | `apps/billing-api/src/platform/metrics.ts:requests` (line 3), `writerRejections` (line 4) | Module-level `Map<string, number>` and `let` counter. | **Confirmed by reading** (telemetry only) | No tenant data stored. |
| **Settings repo writes omitting `tenantId` in `where`** | `tax/tax-structures.repository.ts:updateTaxExemptionRow` (line 121, does not even accept `tenantId`), `updateTaxGroupRow` (line 75); `tax/tax.repository.ts:updateTaxAuthorityRow` (line 79), `updateTaxRateRow` (line 168); `data-templates/data-templates.repository.ts:updateImportMapping` (line 40, ignores `tenantId` param), `updateExportTemplate` (line 88, ignores `tenantId` param); `approvals/approvals.repository.ts:updateRule` (line 180), `updateRequestTx` (line 506); `workflow-rules/workflow-rules.repository.ts:updateRule` (line 194), `touchLastTriggered` (line 232); `mileage/mileage.service.ts:updateVehicle/deleteVehicle/updateMileageRate/deleteMileageRate` (lines 157–265); `document-templates/document-templates.repository.ts:update/setDefault/delete` (lines 114–256) | Every Prisma `.update({ where: { id } })` / `.delete({ where: { id } })` omits `tenantId` from the write predicate. | **Confirmed by reading** (missing defense-in-depth; NOT currently exploitable via existing services) | In every inspected caller (`tax-structures.service.ts`, `tax.service.ts`, `data-templates.service.ts`, `approvals.repository.ts`, `workflow-rules.repository.ts`, `mileage.service.ts`, `document-templates.repository.ts`), a `findFirst({ where: { tenantId, id } })` runs first. However, omitting `tenantId` on the write violates tenant-isolation defense-in-depth — any future caller calling `updateTaxExemptionRow(id, ...)` or `updateImportMapping(tenantId, id, ...)` directly would mutate another org's row. |
| **`crm-api` and `time-api` repo updates by `id` only** | `apps/crm-api/src/modules/*/*.repository.ts` (27 `update`/`delete` calls); `apps/time-api/src/modules/time/time.repository.ts` (lines 180, 209, 326) | `update({ where: { id } })` / `delete({ where: { id } })` after a tenant/org-scoped `findFirst`. | **Unsure** for all `crm-api` callers (did not read all 7 `crm-api` services); **Confirmed by reading** guarded in `time.repository.ts` | Recommend switching all writes to compound `where: { tenantId_id }` or `updateMany({ where: { id, tenantId } })`. |
| **Global reference reads (no org filter)** | `currencies.repository.ts:85,112` (`currency.findFirst`), `regional-settings.repository.ts:67,75` (`language.findMany/findFirst`) | Reads global ISO currency and language catalogs. | **Confirmed by reading** (intended shared read-only catalogs) | Safe as long as no tenant endpoint writes to `Currency` or `Language` (confirmed none do). |

---

### 5. Questions for the Product Owner

Ordered by risk (highest first).

1. **Voiding draft credit notes corrupts AR.** `voidCreditNote` (`credit-notes/void.ts:48-102`) voids `DRAFT`/`PENDING_APPROVAL` credit notes and posts a `CREDIT_NOTE_VOIDED` debit even though no credit was issued. *Surprise:* Fake customer debt. *Recommendation:* Block voiding drafts; add draft delete.
2. **Approval hash ignores customer and lines.** `computeDocumentContentHash` (`approvals.service.ts:40-48`) hashes only `currency:totalAmount`. After approval returns a doc to `DRAFT`, staff can swap customer, lines, or dates without re-approval. *Surprise:* Approved totals can move to another customer. *Recommendation:* Hash customer, lines, dates, and total (or lock on approval).
3. **Fixed late fees ignore currency.** `InvoicePreference.lateFeeAmount` (`invoice-preference.prisma:14`, `late-fee.ts:39-40`) has no currency and applies raw minor units to any overdue invoice. *Surprise:* `JMD 1,000` charges `$1,000 USD` on a USD invoice. *Recommendation:* Store fee currency and convert or match currency.
4. **Global `+` menu checks wrong permissions.** `global-add-actions.ts:57-71` gates `New Sales Receipt` on `invoices.create/view` and `New Expense` on `settings.view`. *Surprise:* Wrong users see or lose `+` buttons. *Recommendation:* Check `sales-receipts.*` and `expenses.*`.
5. **Document discounts never reduce tax.** `calculateDocumentTotals` (`document-totals.ts:350,360`) applies document discount after line tax and caps it against pre-line-discount subtotal. *Surprise:* Trade discounts do not lower GCT/VAT and can offset tax. *Recommendation:* Decide pre-tax vs. post-tax and cap at `subtotal − lineDiscounts`.
6. **`allow-editing-accepted` quote setting is dead.** `modules.ts:82` and `quotes/update.ts:74` support it, but `documentsService.updateQuote` (`documents.service.ts:443`) rejects all non-`DRAFT` quotes first. *Surprise:* Enabling the setting has no effect. *Recommendation:* Remove the extra `DRAFT` check or remove the setting.
7. **Billable expenses never reach `RECOVERED`.** `onInvoicePaid` and `onInvoiceUnpaid` (`expense-billing.service.ts:254-288`) have zero callers. *Surprise:* Paid billable expenses stay `INVOICED` forever. *Recommendation:* Wire both hooks into invoice settlement and reversal.
8. **Deleting a draft invoice strands parent expense status.** `deleteInvoice` (`invoices/delete.ts:70-79`) resets line status to `UNBILLED` without recomputing parent `Expense.billingStatus`. *Surprise:* Expense list still shows `INVOICED`. *Recommendation:* Call `recomputeExpenseHeaderStatusTx` on delete.
9. **Draft quote lines cannot be edited.** `quotes/update.ts` edits header fields only. *Surprise:* Fixing a typo on a draft quote requires deleting and burning a number. *Recommendation:* Support line edits on `DRAFT` quotes.
10. **Draft invoices cannot edit discount, shipping, adjustment, or tax behavior.** `invoices/update.ts` ignores those header fields. *Surprise:* Users cannot adjust shipping or discounts after saving a draft. *Recommendation:* Allow editing them on `DRAFT` invoices.
11. **Draft quotes can be accepted without being sent.** `resolveQuoteLifecycleTransition` (`quote-lifecycle.ts:61`) allows `DRAFT -> ACCEPTED`. *Surprise:* Accepted quote with no send history. *Recommendation:* Confirm if phone/in-person acceptance from `DRAFT` is intended.
12. **Sent-invoice editing excludes `OPEN` and `OVERDUE`.** `invoices/update.ts:57-58` allows restricted edits on `SENT` only. *Surprise:* Finalized unsent (`OPEN`) invoices are locked until emailed. *Recommendation:* Clarify whether `allowEditingSentInvoices` covers `OPEN` and `OVERDUE`.
13. **Cloning drops multi-tax lines and can fail when overrides are off.** `invoices/clone.ts:39-49` drops `line.taxes[]` and passes `taxAmount`. *Surprise:* Compound taxes vanish on clone. *Recommendation:* Copy `line.taxes[]` and omit manual `taxAmount` on rated lines.
14. **Voiding `OVERDUE` invoices works in API, hidden in UI.** `voidInvoiceWorkflow` (`void-invoice.ts:71`) allows it; `InvoiceActions` (`invoice-actions.tsx:186`) hides Void for `OVERDUE`. *Surprise:* Staff cannot void unpaid overdue invoices in the UI. *Recommendation:* Show Void on unsettled `OVERDUE` invoices.
15. **Canceling a quote leaves its share link active.** `transitionQuoteWorkflow` (`transition-quote.ts:178`) revokes links on `DECLINED`/`EXPIRED`, not `CANCELED`. *Surprise:* Customers can still open canceled quotes. *Recommendation:* Revoke links on `CANCELED`.
16. **Numbers allocate on draft create and use UTC year.** `nextDocumentNumber` (`document-numbers.repository.ts:44`) burns numbers on drafts and expands `{YYYY}` in UTC. *Surprise:* Deleted drafts leave gaps; Dec 31 evening in Jamaica rolls to next year early. *Recommendation:* Decide draft numbering vs. issue numbering and use org timezone.
17. **Sequence edits only check collision for `nextNumber`.** `documentSequences.update` (`document-sequences.repository.ts:133`) ignores `nextNumber + 1`. *Surprise:* Lowering into a gap breaks later creates. *Recommendation:* Block lowering below max issued number or auto-skip collisions.
18. **Percentage rounding disagrees across modules.** `resolvePercentageDiscount` (`document-totals.ts:225`) truncates; `calculateDiscount` (`calculations.ts:27`) rounds half-up; inclusive tax (`calculateTax:262`) rounds tax half-down. *Surprise:* 1-cent mismatch between manual and coupon discounts. *Recommendation:* Standardize rounding rules.
19. **Zero-total finalized invoices log `after: 'OPEN'`.** `finalize-invoice.ts:125,216` sets `PAID` but writes `after: 'OPEN'` to activity history. *Surprise:* Audit log disagrees with status. *Recommendation:* Log actual `status`.
20. **Expired quotes do not auto-expire.** `quote-lifecycle.ts:28` requires manual `expire`; until then, status stays `DRAFT`/`SENT` while blocking actions. *Surprise:* Past-due quotes stay under "Sent". *Recommendation:* Add an expiry sweep matching `markOverdue`.
21. **Approvals nav checks `invoices.view`.** `navigation.ts:475` hides `/approvals` from expense-only or quote-only approvers. *Surprise:* Approvers cannot reach their inbox. *Recommendation:* Check `anyPermission` across all 4 approvable document types.
22. **Recurring invoice and sales receipt exports reuse `invoices.export`.** `resource-manifest.ts:486,544` tie their exports to `invoices.export`. *Surprise:* Separate modules share one export grant. *Recommendation:* Confirm shared grant or add per-module grants.
23. **Timezone and fiscal year live in 4 places.** `reports` module prefs (`modules.ts:268`), `RegionalPreference` (`regional-preference.prisma:6`), `AccountingSettings` (`accounting-settings.prisma:14`), and `TimePreferences` (`time.prisma:78`). *Surprise:* Settings drift out of sync. *Recommendation:* Pick one canonical owner per field.
24. **Unused `crm` toggle appears in Settings.** `modules.ts:293` exposes `crm` on `/settings/modules` with no pages. *Surprise:* Enabling it shows nothing. *Recommendation:* Gate behind a feature flag until pages exist.

---

### 6. Recent PR Page Titles (Since 2026-11-22) vs. Modules

**What we looked for and did not find:** Searching `git log --since="2026-11-22"` in `/root/projects/876` and all files in `plans/software-understanding/` did not turn up a literal list of "39 Invoice page titles." Instead, `git log --since="2026-11-22"` contains **51 first-parent commits** (#996–#1047), of which **47 touch `apps/invoice`, `packages/invoice`, `packages/billing`, or `apps/billing-api`** (44 excluding `test(...)` commits; 40 touch `apps/invoice` or `packages/invoice`). Meanwhile, `apps/invoice/src/app/(app)/` currently contains **148 `page.tsx` routes** (plus `/share/[token]`).

Grouping those routes by the **39 distinct feature and settings page titles** introduced or updated by the PRs since 2026-11-22 produces this comparison against the 15 `INVOICE_MODULES`:

| Module (`INVOICE_MODULES`) | Page titles in `apps/invoice` touched/implied by PRs since 2026-11-22 | Representative PRs | Has own workspace page? |
|---|---|---|---|
| `invoices` | Invoices, New/Edit Invoice, Invoice Detail (+ Activity, History, Email, Reminder, Billable Expenses, Record Payment), Delivery Note & Packing Slip PDFs | #1009, #1010, #1013, #1014, #1016, #1025, #1026, #1028, #1033, #1035, #1036, #1047 | Yes (`/invoices`) |
| `recurring-invoices` | Recurring Invoices, New/Edit/Detail Recurring Invoice | #1024, #1031, #1035 | Yes (`/recurring-invoices`) |
| `quotes` | Quotes, New/Edit/Detail Quote (+ Activity, History, Email), Shared Quote Response (`/share/[token]`) | #1012, #1014, #1028, #1035, #1047 | Yes (`/quotes`) |
| `payments` | Payments Received, Record/Edit/Apply/Refund/Email Payment; **Refunds** list & detail (`/refunds`) | #1015, #1025, #1035 | Yes (`/payments`, `/refunds`) |
| `credit-notes` | Credit Notes, New/Detail/Apply/Email/History Credit Note | #1011, #1016, #1025, #1035 | Yes (`/credit-notes`) |
| `sales-receipts` | Sales Receipts, New/Detail/Email/History/Refund Sales Receipt | #1016, #1035, #1036 | Yes (`/sales-receipts`) |
| `expenses` | Expenses (New/Edit/Detail), Mileage (List/New/Edit/Detail), Expense Categories, Vehicles, Mileage Rates | #1011, #1013, #1026, #1029, #1035, #1041, #1043 | Yes (`/expenses`, `/expenses/mileage`) |
| `items` | Items (List/New/Edit/Detail, Variants, Stock Adjustments, Item Transactions) | #1017, #1021, #1035 | Yes (`/items`) |
| `price-lists` | Price Lists (List/New/Edit/Detail, Import/Export CSV) | #1008, #1035 | Yes (`/price-lists`) |
| `customers` | Customers (List/New/Edit/Detail, Import, Contacts, Transactions, Statement, Activity, Emails) | #997–#1007, #1014, #1021, #1035 | Yes (`/customers`) |
| `time-tracking` | Time Tracking, Timesheet & Weekly Timesheet, Billing Projects, Time Approvals, Client Approvals, Time Tracking Settings | #1015, #1016, #1030, #1034, #1035 | Yes (`/time-tracking`) |
| `requests` | Requests (List/New/Detail, Tasks, Activity), Request Customers, Request Forms (List/New/Detail) | #1023, #1035, #1042 | Yes (`/requests`) |
| `reports` | Reports Hub, Report Detail (incl. Tax Summary), Saved Reports | #1015, #1036 | Yes (`/reports`) |
| **`general`** | *(None — only `/settings/modules/general` & `/settings/preferences`)* | #1009, #1026 | **No workspace page** |
| **`crm`** | *(None — only `/settings/modules/crm` toggle)* | *(None since 2026-11-22)* | **No workspace page** |
| *(Not in `INVOICE_MODULES`)* | **Workspace & Settings pages:** Home, **Approvals** (`/approvals`), Organization Profile, Users & Permissions, Roles, Preferences, Email Settings & Templates, Reminders, Workflow Rules, Approval Rules, Subscription Emails, Branding, Storage, Modules, Templates (PDF), Numbering, Custom Fields, Finance (Currencies, Taxes, Payment Modes, Accounting Periods) | #1009–#1015, #1018, #1019, #1021, #1028, #1033, #1046 | Standalone `/approvals` + `/settings/*` |

**Modules with no page of their own:**
1. **`general`** — Exists only in Settings (`/settings/modules/general`, `/settings/preferences`).
2. **`crm`** — Exists only as a disabled-by-default toggle at `/settings/modules/crm`; no `/crm` route exists.
3. *(Related)* **`documents`** — Defined in `BILLING_MODULES` (not `INVOICE_MODULES`), holds 5 email/PDF settings exposed on `/settings/email`, and has no `/documents` page.

---

## Uncertainty / Unverified

### Unverified
_No external products or external URLs were cited; all claims come from direct reads of `/root/projects/876`._

### What Was Looked For and Not Found
- **Literal "39 Invoice page titles" list**: Not present in `/root/projects/876` git history or `plans/software-understanding/`. Documented exact PR counts (51 total, 47 Invoice/Billing-touching) and actual `apps/invoice` page count (148 `page.tsx` routes grouped into 39 distinct feature/settings pages).
- **User-scoped Invoice settings**: Searched `apps/invoice/src` and `apps/billing-api/prisma/schema/` for `personalization-api` or user-scoped settings tables; none found.
- **Online payment gateway transitions on `billing_payments`**: `PaymentStatus` defines `PENDING`, `REQUIRES_ACTION`, `AUTHORIZED`, `PROCESSING`, `FAILED`, and `DISPUTED`, but no active code writes them to `billing_payments` (online adapters are deferred per D02 in `payment-intents.service.ts:38`).
- **`crm-api` service callers for 27 `where: { id }` repository updates**: Confirmed `where: { id }` in `crm-api` repositories, but did not read all 7 `crm-api` service files to verify pre-checks (marked **Unsure** in Section 4).
- **Dedicated unit tests for `deleteInvoice` and `deleteQuote`**: No standalone `delete.test.ts` found in `repositories/invoices/` or `repositories/quotes/`.

---

## Sources

All claims are verified from `/root/projects/876` (no external web sources used):
- Modules, navigation, permissions: `packages/billing/src/modules.ts`, `packages/invoice/src/modules.ts`, `packages/billing/src/navigation.ts`, `packages/core/src/modules.ts`, `packages/core/src/access/catalogs.ts`, `apps/invoice/src/lib/api/resource-manifest.ts`, `apps/invoice/src/components/shell/global-add-actions.ts`, `apps/invoice/src/app/(app)/settings/_lib/settings-nav.ts`.
- Lifecycles & rules: `packages/core/src/lib/money/document-totals.ts`, `packages/core/src/lib/money/currency.ts`, `apps/billing-api/prisma/schema/{enums,quote,invoice,expense,customer,invoice-preference,regional-preference,accounting-settings,tenant-currency,document-sequence}.prisma`, `apps/time-api/prisma/schema/time.prisma`, `apps/billing-api/src/platform/invoice-lifecycle.ts`, `apps/billing-api/src/modules/commercial-lines/resolve.ts`, `apps/billing-api/src/modules/documents/{documents.service,quote-lifecycle,document-numbers.repository,document-sequences.repository,document-email.service,document-delivery-actions,recurring-invoices.service}.ts`, `apps/billing-api/src/modules/documents/workflows/{finalize-invoice,send-invoice,void-invoice,write-off-invoice,transition-quote,apply-invoice-credits}.ts`, `apps/billing-api/src/modules/documents/repositories/{quotes,invoices,credit-notes,documents,invoice-preferences}/*`, `apps/billing-api/src/modules/approvals/{approvals.service,approvals.repository}.ts`, `apps/billing-api/src/modules/payments/*`, `apps/billing-api/src/modules/payment-intents/payment-intents.service.ts`, `apps/billing-api/src/modules/payment-providers/provider-execution.repository.ts`, `apps/billing-api/src/modules/expenses/{expenses.service,expense-posting.service,expense-billing.service}.ts`, `apps/billing-api/src/modules/billing-engine/calculations.ts`.
- Mutable state & tenant scoping: `apps/billing-api/src/modules/currencies/{currencies.repository,exchange-rates.service}.ts`, `apps/billing-api/src/modules/regional-settings/regional-settings.repository.ts`, `apps/billing-api/src/modules/module-state/{module-state.service,module-state.repository,module-state.schemas}.ts`, `apps/billing-api/src/modules/tax/{tax.repository,tax.service,tax-structures.repository,tax-structures.service}.ts`, `apps/billing-api/src/modules/data-templates/{data-templates.repository,data-templates.service}.ts`, `apps/billing-api/src/modules/document-templates/document-templates.repository.ts`, `apps/billing-api/src/modules/document-rendering/{presentation,document-pdf.service}.ts`, `apps/billing-api/src/modules/mileage/mileage.service.ts`, `apps/billing-api/src/modules/workflow-rules/workflow-rules.repository.ts`, `apps/billing-api/src/providers/identity/client.ts`, `apps/time-api/src/modules/time/time.repository.ts`, `apps/invoice/src/lib/format/{money,regional}.ts`, `apps/invoice/src/lib/clients/billing/currencies.ts`, `apps/invoice/src/app/(app)/invoices/[invoiceId]/_lib/invoice-editability.ts`, `apps/invoice/src/app/(app)/invoices/[invoiceId]/_components/invoice-actions.tsx`, `apps/invoice/src/app/(app)/quotes/[quoteId]/_components/quote-actions.tsx`, and `git log --since="2026-11-22"` in `/root/projects/876`.
