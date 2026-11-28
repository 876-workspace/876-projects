# 876 Billing

Domain terms owned by the standalone 876 Billing service and `@876/billing` SDK for commercial records, subscriptions, banking, and accounting primitives. Draft for owner review before moving into `/root/projects/876/packages/billing/GLOSSARY.md`.

## Language

**Commercial Customer**: The billing-owned counterparty record referenced by invoices, quotes, subscriptions, and payments, linked to Core identity only by opaque ID.
_Avoid_: core user, CRM lead, tenant user

**Subscription**: A recurring commercial agreement billed on a schedule against one or more price entitlements.
_Avoid_: recurring invoice, membership plan, auto-pay

**Price Entitlement**: A catalogue pricing entry linking a sellable plan or item rate to an opaque Core entitlement reference.
_Avoid_: SKU price, plan rate, billing tier

**Sales Order**: A confirmed customer order created prior to fulfillment or invoicing inside Billing's commercial workflow.
_Avoid_: quote, purchase order, invoice draft

**Payment Intent**: A tracked online payment attempt coordinating checkout, provider confirmation, and idempotent payment recording.
_Avoid_: checkout session, charge object, payment draft

**Payment Mode**: The instrument or channel used to settle a payment, such as cash, bank transfer, cheque, or card.
_Avoid_: payment provider, gateway, payment type

**Payment Provider**: An external processor integrated with Billing to collect and settle online payments.
_Avoid_: payment mode, bank feed, merchant account

**Refund**: A recorded return of funds to a customer against a completed payment or credit note.
_Avoid_: credit note, reversal, chargeback

**Bank Account**: An organization's cash or depository account tracked in Billing for transaction imports and payment deposits.
_Avoid_: payout target, ledger account, wallet

**Bank Transaction**: An imported or manually entered debit or credit movement on a bank account awaiting matching or categorization.
_Avoid_: bank line, statement row, ledger entry

**Chart of Accounts**: The structured list of accounting categories used to classify income, expenses, assets, and liabilities.
_Avoid_: expense categories, ledger codes, GL table

**Accounting Period**: A bounded date range that can be closed or locked to prevent retroactive edits to historical financial entries.
_Avoid_: fiscal year, billing cycle, reporting window

**Tax Authority**: A government body to which collected taxes are reported and remitted.
_Avoid_: tax rate, tax region, revenue agency

**Tax Rate**: A named percentage charge levied on taxable line items under a tax authority.
_Avoid_: tax rule, VAT code, tax group

**Tax Structure**: A regional or jurisdiction-specific tax configuration defining how tax rates combine or compound on documents. _(Owner to confirm exact boundary with Tax Rate.)_
_Avoid_: tax template, tax profile, tax bracket

**Exchange Rate**: The conversion factor between a transaction currency and the organization's base currency on a given date.
_Avoid_: FX quote, currency multiplier, conversion table

**Vendor**: A supplier or payee from whom the organization purchases goods or services.
_Avoid_: customer, merchant, biller

**Approval Workflow**: A configurable review step requiring designated approvers to sign off on documents before finalization or sending.
_Avoid_: permission check, audit log, review status

**Document Delivery**: A tracked email or link dispatch of a financial document, recording recipients, attachments, and optional open events.
_Avoid_: email log, PDF export, notification
