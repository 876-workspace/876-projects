---
title: 876 Billing overview
summary: The financial data plane for customers, products, prices, subscriptions, invoices, payments, payment instruments, tax, ledger, and deliberately parked money-collection features.
layer: guides
kind: overview
sources:
  - apps/billing-api/src/config/index.ts
  - apps/billing-api/prisma/schema/enums.prisma
  - packages/billing/package.json
replaces:
  - /root/projects/876/docs/billing/README.md
---

# 876 Billing overview

## In plain words

876 Billing is the financial and commercial data plane for the 876 ecosystem. Because Stripe is unavailable in Jamaica and most of the Caribbean, 876 operates its own subscription, invoicing, ledger, and collection engine — modeling objects after Stripe's API conventions while supporting local acquirers, bank transfers, and manual payment methods through pluggable adapters.

## What it does

### Service ownership

Cross-service links are always opaque string IDs with no cross-database foreign keys:

| Service / App | Owns |
| --- | --- |
| **Core Identity** | Users, organizations, memberships, app entitlements, plan and module definitions, and scoped service credentials. |
| **876 Billing** | Customers, commercial catalog (products, plans, prices, add-ons), subscriptions, quotes, invoices, sales receipts, credit notes, payments, payment methods and sealed bank credentials, payment intents, refunds, disputes, tax rates, expenses, time pricing, reports, document snapshots, and the customer ledger. |
| **876 Invoice** | Organization-facing invoicing web application and same-origin BFF over Billing, Time, Work, CRM support, and Communications. |
| **Console** | Operator administration surface over Core Identity and Billing. |

### Active capabilities

- **Invoicing and receivables:** Customers, items, quotes, invoices, recurring invoices, sales receipts, credit notes, payments, refunds, customer credits, expenses, time pricing, tax rates, and financial reports.
- **Subscriptions and commercial catalog:** Products, plans, immutable Stripe-shaped prices (tiered, volume, package, trials, tax behavior), add-ons, subscriptions, schedules, and zero-total auto-settlement.
- **Payment instruments and sealed storage:** Payment methods, processor tokens, vaulted bank account numbers (never raw card numbers), setup intents, mandates, payment intents, and disputes.
- **Documents and communications orchestration:** Immutable issued-document snapshots, PDF rendering via 876 Documents, archival to 876 Storage, payment reminders, and document emails via 876 Communications.

## Boundaries

### Deliberately parked capabilities

While organizations operate on free plans without live card collection, features that act on live money collection stay compiled and tested in the codebase behind default-off configuration switches:

| Parked capability | Default state | Reason |
| --- | --- | --- |
| Late fees and assessment sweep | Off | Avoids assessing overdue fees before live collection is active. |
| Dunning beyond basic retry | Off | No live card processor is wired for automated dunning retries. |
| Payout and settlement reconciliation | Off | No live settlement payouts exist. |
| Revenue recognition | Not built | Deferred until recognized live revenue flows through processors. |

Configuration interfaces for parked features may remain visible so operators can prepare policies without executing live charges.

### Deferred capabilities

Usage meters and meter events, credit grants, checkout sessions, payment links, automated settlement reconciliation runs, and the first live regional card processor adapter are deferred to later phases.

{% under-the-hood title="Under the hood" targetEntity="service:apps/billing-api" %}
`apps/billing-api` runs Express 5 + Prisma 7 PostgreSQL (default port 4004) and publishes bounded client entrypoints via `@876/billing` (`packages/billing`). Parked feature flags (`BILLING_LATE_FEES_ENABLED`, `BILLING_DUNNING_ENABLED`, `BILLING_PAYOUTS_ENABLED`) default to `false` via `booleanish()` in `apps/billing-api/src/config/index.ts`.

{% source path="apps/billing-api/src/config/index.ts" role="owner" /%}
{% source path="apps/billing-api/prisma/schema/enums.prisma" role="owner" /%}
{% source path="packages/billing/package.json" role="owner" /%}
{% /under-the-hood %}
