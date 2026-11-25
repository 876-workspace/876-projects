# 876 Invoice

Domain terms for issuing quotes and invoices, collecting payments, and tracking expenses in 876 Invoice. Draft for owner review before moving into `/root/projects/876/apps/invoice/GLOSSARY.md`.

## Language

**Invoice**: A formal request for payment issued to a customer for delivered goods or services, carrying line items, taxes, and a due date.
_Avoid_: bill, charge sheet, statement

**Draft Invoice**: An editable invoice that has not been finalized or sent to the customer and does not yet affect receivables.
_Avoid_: unposted bill, pending invoice, work-in-progress invoice

**Issued Invoice**: A finalized invoice with an assigned sequence number that creates an open receivable balance until paid, credited, or voided. _(Owner to confirm whether "Sent" or "Finalized" is the canonical term in UI copy.)_
_Avoid_: posted bill, active invoice, live invoice

**Overdue Invoice**: An issued invoice with an unpaid balance past its due date.
_Avoid_: delinquent bill, late invoice, past-due account

**Recurring Invoice**: A schedule profile that generates draft, finalized, or finalized-and-sent invoices automatically on a repeat interval.
_Avoid_: subscription, auto-bill, invoice template

**Quote**: A non-binding commercial offer sent to a customer for review and acceptance before converting into an invoice.
_Avoid_: estimate, proposal, proforma

**Credit Note**: A document reducing the balance owed on an issued invoice or creating customer credit without editing the original invoice.
_Avoid_: refund memo, negative invoice, adjustment slip

**Sales Receipt**: A record of an immediate point-of-sale purchase paid in full at the time of sale without an open receivable.
_Avoid_: paid invoice, cash slip, payment voucher

**Payment**: Money received from a customer and applied against one or more invoices or held as unused customer credit.
_Avoid_: settlement, deposit, remittance

**Customer**: An individual or business that receives quotes, invoices, or sales receipts from the organization.
_Avoid_: client, buyer, account holder

**Item**: A reusable good or service in the catalogue with default pricing, tax treatment, and optional SKU or variants.
_Avoid_: product, line template, SKU

**Price List**: An optional alternate pricing table applying percentage adjustments or custom item prices to selected customers or transactions.
_Avoid_: rate card, discount sheet, pricing tier

**Discount**: A line-level or transaction-level reduction applied to a quote or invoice before final total calculation.
_Avoid_: promo, markdown, rebate

**Payment Term**: A rule defining when an invoice becomes due after its issue date, such as Net 15 or Due on Receipt.
_Avoid_: due rule, credit term, grace period

**Payment Reminder**: A scheduled email or message notifying a customer before or after an invoice due date.
_Avoid_: dunning notice, chase email, late alert

**Expense**: A business cost recorded by the organization, optionally categorized and billable back to a customer.
_Avoid_: bill, spend item, payout

**Adjustment**: A positive or negative flat amount added at the bottom of a sales document for rounding or miscellaneous fees.
_Avoid_: extra charge, misc line, surcharge

**Document Sequence**: The numbering format and next counter used to assign unique codes to invoices, quotes, credit notes, and customers.
_Avoid_: auto-increment, ID format, prefix rule

**Request**: A customer-submitted inquiry or service request tracked inside the Requests module. _(Owner to confirm exact business definition for `invoice-requests`.)_
_Avoid_: ticket, support case, order
