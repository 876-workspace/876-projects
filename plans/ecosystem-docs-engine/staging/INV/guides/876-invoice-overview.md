---
title: 876 Invoice overview
summary: Capabilities, workspace architecture, settings surfaces, and data-plane invariants of the 876 Invoice application.
layer: guides
kind: overview
sources:
  - apps/invoice/src/app/(app)/page.tsx
  - apps/invoice/src/lib/api/resource-proxy.ts
  - apps/invoice/src/lib/api/resource-manifest.ts
  - packages/invoice/src/modules.ts
replaces:
  - /root/projects/876/docs/876-invoice.md
---

# 876 Invoice overview

## In plain words

876 Invoice is the customer billing and receivables web application for the 876 platform. It provides a focused invoicing, quoting, payment collection, expense, time-tracking, and reporting workspace built on 876 Billing and 876 Time.

## What it does

### Core capabilities

| Capability | Workspace area | Highlights |
| --- | --- | --- |
| **Home dashboard** | Home | Per-currency current and overdue receivables, sales and collections trends (net sales excluding tax, collections net of refunds), expense categories, top customers, recent invoices, and quick actions. |
| **Invoices and recurring invoices** | Invoices, Recurring Invoices | Drafts, billable expenses attachment, finalization, write-offs, email sending, scheduled sending, payment reminders, and recurring invoice schedules. |
| **Quotes** | Quotes | Create, email, accept, and convert quotes to invoices (including optional auto-conversion preferences). |
| **Payments and refunds** | Payments | Record payments, allocate across multiple invoices, process refunds, and generate payment receipt PDFs. |
| **Sales receipts and credit notes** | Sales Receipts, Credit Notes | Direct sales receipts and module-gated credit notes applied against open invoices or voided. |
| **Customers** | Customers | Profiles, contacts, customer credits, ledger and unpaid statements, statement emails, CSV/XLSX import, activity timeline, and email history. |
| **Items and price lists** | Items, Price Lists | Catalog items, variants, media, and customer price lists. |
| **Expenses and mileage** | Expenses | Expense tracking, attachments, mileage logs, vehicles, and converting unbilled billable expenses onto draft invoices. |
| **Time tracking** | Time Tracking | Timesheets (list, calendar, weekly), persistent sidebar timer, internal approvals, billing projects, client approval packets, and attested invoice-from-time. |
| **Reports** | Reports | Shared reporting engine including AR aging, sales by customer, sales by item, and sales by salesperson using organization fiscal and calendar period preferences. |
| **Support and Calendar widget** | App Shell | Lazy-loaded "Contact 876" support popover (CRM support intake) and optional 876 Calendar dock widget (876 Work). |

### Settings surfaces

876 Invoice exposes dedicated organization settings under **Settings**:

- **Users & Roles:** Organization members, invitations, and role permissions.
- **Branding & Templates:** Logo, accent color, appearance, and customizable PDF templates.
- **Email & Reminders:** Sending domains, managed/custom senders, connected mailboxes, SMTP relays, email templates, automated payment reminders, and subscription notification preferences.
- **Finance, Numbering & Preferences:** Currencies, taxes, payment modes, document numbering sequences, invoice defaults, late fees, payment terms, salespeople, custom fields, expense settings, time-tracking settings, storage usage, and module toggles.

## What it depends on

- **Presentation and BFF only:** 876 Invoice runs as a web application exposing same-origin endpoints. It holds no financial database connection and calls no external payment or email providers directly.
- **One financial record per entity:** Customers, items, quotes, invoices, payments, receipts, credit notes, expenses, and reports live in 876 Billing. Invoice never duplicates those records into a separate store.
- **Time stays in 876 Time:** Timers, entries, and internal timesheet approvals are owned by 876 Time; Billing stores commercial projects, rates, client approvals, and priced time allocations.
- **Email and PDFs stay in platform services:** Document email composition routes through Billing to 876 Communications, while PDFs render through 876 Documents.

## Boundaries

- **Out-of-scope accounting surfaces:** Banking feeds, payroll, purchases and vendors, sales orders, accounting-provider sync, and full subscription catalog management are outside 876 Invoice's scope; Invoice exposes no navigation or routes for them.
- **Integer minor units:** Monetary values are always represented as integer minor units per currency, and balances stay separated by currency.
- **Unix seconds:** Application-owned timestamps use Unix epoch seconds.
- **Module and permission enforcement:** Settings module toggles and finance permissions are enforced at every server route and action, not only in navigation visibility.

{% under-the-hood title="Under the hood" targetEntity="service:apps/invoice" %}
876 Invoice (`apps/invoice`, port 3006) composes reusable React surfaces from `@876/invoice` and `@876/ui`, proxies browser calls through explicitly registered `/api/<resource>` route policies in `apps/invoice/src/lib/api/resource-manifest.ts`, and authenticates server-side against `apps/billing-api`, `apps/time-api`, `apps/work-api`, `apps/communications-api`, `apps/crm-api`, and `apps/storage-api`.

{% source path="apps/invoice/src/app/(app)/page.tsx" role="owner" /%}
{% source path="apps/invoice/src/lib/api/resource-manifest.ts" symbol="RESOURCE_POLICIES" role="enforcer" /%}
{% source path="apps/invoice/src/lib/api/resource-proxy.ts" role="enforcer" /%}
{% source path="packages/invoice/src/modules.ts" role="owner" /%}
{% /under-the-hood %}
