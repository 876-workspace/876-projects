---
title: How organization and tenant provisioning works
summary: Day-zero workspace setup, Manifest v1 configuration revisions, named regional setups, and shared Finance and Work readiness.
layer: guides
kind: concept
sources:
  - apps/api/src/services/workspace.ts
  - apps/api/src/services/provisioning.ts
  - apps/api/src/services/finance-provisioning.ts
  - apps/api/src/modules/provisioning/provisioning.routes.ts
  - apps/api/src/modules/provisioning/provisioning.service.ts
replaces:
  - /root/projects/876/docs/org-provisioning.md
  - /root/projects/876/docs/tenant-provisioning.md
---

# How organization and tenant provisioning works

Tenant provisioning prepares system-owned day-zero configuration for a new organization's **876 Workspace**. It stays separate from onboarding (collecting customer business facts), commercial entitlements (plans and add-ons), and PostHog feature rollouts.

## Definition

Four concepts work together to stand up an organization without letting individual products invent duplicate copies of platform state:

- **Provisioning Manifest v1:** The single permanent provisioning protocol (`manifest_version: 1`). Every manifest has a stable target (`organization`, `finance`, or `application`), one immutable current published revision, archived historical revisions, and at most one mutable draft. Editing content increments the `revision` number and never changes the protocol version.
- **Named provisioning setups:** A regional or operational baseline (such as `jamaica` or `united-states`) owning a finance manifest (`finance/<key>`), workspace policies, and service gates. Exactly one setup is the platform default.
- **Default app entitlements:** Organizations with a persisted provisioning setup receive the applications enabled by that setup policy plus the authenticated source application they registered through; legacy organizations without a persisted setup fall back to `876-enterprise` plus the source app. Standalone `876-billing` and `876-invoice` entitlements are never inferred implicitly from finance infrastructure.
- **Embedded service readiness:** Applications that declare an embedded Finance or Work dependency prepare the organization's shared Finance or Work workspace under the same opaque organization ID without granting standalone product licenses.

## Invariants

- **Durable bootstrap survives finance outages:** Organization setup splits durable Core identity creation from deferred downstream Finance readiness, ensuring the super-admin membership exists and remains discoverable and retryable even if Finance is temporarily unreachable.
- **Authenticated source app only:** The originating signup app is derived from the validated application API key, never from a client-supplied request field.
- **Persist once on setup:** Every organization keeps the provisioning setup key it was created with. Changing the platform default setup never silently re-points existing organizations.
- **Prospective and non-destructive:** Publishing a new manifest revision affects newly provisioned organizations only. Backfilling existing organizations is an explicit, auditable `create_missing` reconciliation that always preserves tenant overrides.
- **Configuration only, never transactional data:** Provisioning creates defaults and reference catalogs (currencies, payment modes, payment terms, invoice preferences, tax authorities, tax rates, role templates). It never creates sample invoices, credit notes, payments, or customer transactions, and legal/tax updates never rewrite historical documents.
- **Permanent setup keys:** Setup keys cannot be renamed (renaming would orphan the setup's finance manifest), and neither the default setup nor a setup referenced by existing organizations can be archived.

## Relationships

| Stage | Responsibility | System of record |
| --- | --- | --- |
| Organization onboarding | Collects customer-supplied legal, tax, and workspace facts. | Core Onboarding (separate control plane; never treated as platform defaults) |
| Provisioning setup & Manifest v1 | Selects regional setup, resolves per-app provisioning profile, and publishes typed day-zero defaults. | Core Provisioning (`/provisioning/*`) |
| Materialization (Finance, Work, App roles) | Applies published manifest snapshots idempotently via `create_missing` into each owning service. | Each owning service (Billing, Work, Core app-access) |

## Examples

### Creating a new regional provisioning setup

To prepare a new market (such as United States alongside the default Jamaica setup), a Console operator copies an existing published setup under **Settings > Organizations > Provisioning setups**. Copying a published setup ensures the new setup carries a valid, publishable finance manifest from the moment it is created. Existing Jamaica organizations remain pinned to `jamaica` even if the platform default later switches.

{% under-the-hood title="Under the hood" targetEntity="module:apps/api/provisioning" %}
Core orchestrates organization bootstrap through `workspace` in `apps/api/src/services/workspace.ts` (`setup`, `apps.assign`, `roles.link`, `finance.ensure`, `work.ensure`), enforces `DEFAULT_ORG_APP_SLUGS = ['876-enterprise']` in `apps/api/src/services/provisioning.ts`, and emits durable `finance_connection.ensure` events (`apps/api/src/services/finance-provisioning.ts`).

{% source path="apps/api/src/services/workspace.ts" symbol="workspace" role="owner" /%}
{% source path="apps/api/src/services/provisioning.ts" symbol="DEFAULT_ORG_APP_SLUGS" role="enforcer" /%}
{% source path="apps/api/src/services/finance-provisioning.ts" symbol="FINANCE_EVENT_TYPE" role="owner" /%}
{% source path="apps/api/src/modules/provisioning/provisioning.routes.ts" role="owner" /%}
{% decision id="ADR-003" summary="Standardize provisioning on Manifest v1" status="accepted" /%}
{% decision id="ADR-015" summary="Named provisioning setups" status="accepted" /%}
{% /under-the-hood %}
