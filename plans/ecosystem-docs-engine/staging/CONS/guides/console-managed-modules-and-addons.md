---
title: How Console-managed modules and add-ons work
summary: Application code defines modules while Console packages plans and add-ons, synced to Billing via a transactional outbox and enforced fail-closed.
layer: guides
kind: concept
sources:
  - packages/invoice/src/modules.ts
  - packages/billing/src/modules.ts
  - packages/core/src/access/module-decision.ts
  - apps/invoice/src/lib/api/resource-proxy.ts
  - apps/api/vercel.json
  - apps/billing-api/vercel.json
replaces:
  - /root/projects/876/docs/architecture/032-console-managed-modules-and-add-ons.md
---

# How Console-managed modules and add-ons work

876 separates **technical module capabilities** from **commercial packaging**. Retained product applications declare their own modules in code, while Console operators decide which of those modules are sold on plans or attached as add-ons.

## Definition

Four cooperating concepts govern whether an organization can use a module at runtime:

- **Code-defined module:** Every retained product package defines its modules once in code (key, label, description, whether it is optional, whether it is enabled by default, linked preferences, an optional rollout flag, and whether it is sold). Console cannot package a module onto a plan unless real application code backs it.
- **Commercial plan and add-on:** A base plan grants a set of modules for an application. An **add-on** is a first-class per-application product (`kind: addon`) with active pricing that attaches as an extra item on an organization's existing app subscription and grants additional modules. Effective entitlements are the union of the base plan and all active add-on items.
- **Core vs Billing separation:** Core owns identity, memberships, plans, add-ons, application modules, and entitlement decisions. Billing owns customers, payment instruments, invoices, collections, and ledger records.
- **Transactional outbox:** Mutations to products, prices, add-ons, and subscriptions in Core write to an outbox table in the same database transaction and deliver idempotently to Billing with retry and Console reconciliation visibility.

## Invariants

- **Effective module access is compound:** A module is active for an organization only when:
  1. The organization's toggle is enabled (or the module defaults to enabled when no override is stored; required modules cannot be toggled off by an org admin).
  2. Either the module is not commercially sold, or the organization's active/trialing plan or an active add-on grants it.
  3. Any linked feature rollout flag evaluates to `true`.
- **Fail closed on uncertainty:** If toggle state, sold-module list, entitled-module list, or linked feature flag evaluation is unknown or unavailable, access is denied (`unavailable`), and API proxies return HTTP 503 rather than falling back to open access.
- **Required does not bypass rollout or entitlement:** Marking a module non-optional only prevents an organization administrator from toggling it off; a disabled rollout flag or missing commercial entitlement still blocks access.
- **Discrete binary gates:** Entitlements are discrete on/off gates; metered usage counters are not part of this model.
- **No vendor coupling in schema:** Core and Billing model Stripe-like commercial objects without vendor-specific `stripe_*` columns; provider links live exclusively in provider-reference records.

## Relationships

| Responsibility | Owner | Notes |
| --- | --- | --- |
| Module declarations (`key`, preferences, `flag`, `sold`) | Product packages (Invoice, Billing) | Frozen apps keep legacy declarations in the Core module registry. |
| Plan packaging, add-ons, effective entitlement union | Core API & Console | Session payloads expose `active_addons` and `module_flags` to apps. |
| Recurring billing cadence, invoices, collections | Billing API | Retains `billing_plans` linked to Core plan IDs via `entitlement_reference_id`. |
| Runtime API & UI gating | Product apps (for example Invoice proxy) | Evaluates permissions and module decisions before forwarding requests to Billing. |

## Examples

### Adding an add-on module to an organization

1. A Console operator creates an add-on product for 876 Invoice with a recurring price and associates it with a sold module (such as `requests`).
2. Core persists the product, price, and module mapping together with a coalesced outbox entry in one transaction.
3. The commercial sync worker delivers the catalog update to Billing's idempotent ensure endpoints, and attaches the add-on as a subscription item when purchased.
4. On the user's next session check, Core returns the union of base-plan and add-on modules plus `active_addons`. Both navigation and Invoice's API proxy evaluate the shared decision function and unlock the module cleanly.

{% under-the-hood title="Under the hood" targetEntity="module:packages/core/access/module-decision" %}
`decideModuleAccess` (`packages/core/src/access/module-decision.ts`) is the single evaluator used across UI navigation, layouts, and API proxies. Invoice enforces module and finance-permission policies per resource in `apps/invoice/src/lib/api/resource-manifest.ts` and `apps/invoice/src/lib/api/resource-proxy.ts`.

{% source path="packages/core/src/access/module-decision.ts" symbol="decideModuleAccess" role="enforcer" /%}
{% source path="packages/invoice/src/modules.ts" symbol="INVOICE_MODULES" role="owner" /%}
{% source path="packages/billing/src/modules.ts" symbol="SHARED_FINANCE_MODULES" role="owner" /%}
{% source path="apps/invoice/src/lib/api/resource-proxy.ts" symbol="createInvoiceResourceRoute" role="enforcer" /%}
{% decision id="ADR-032" summary="Console-managed modules, add-ons, and transactional outbox synchronization" status="accepted" /%}
{% /under-the-hood %}
