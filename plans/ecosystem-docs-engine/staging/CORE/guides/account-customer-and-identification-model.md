---
title: How accounts, customers, and identifications fit together
summary: The three-layer boundary separating global 876 Accounts, tenant-scoped Billing Customers, app-local profiles, and masked government identifications.
layer: guides
kind: concept
sources:
  - apps/api/src/modules/users/identifications.routes.ts
  - apps/api/src/modules/users/identifications.service.ts
  - apps/api/src/services/identification-secrets.ts
  - apps/billing-api/src/modules/customers/customers.routes.ts
  - packages/data-protection/src/index.ts
replaces:
  - /root/projects/876/docs/architecture/009-customer-account-architecture.md
---

# How accounts, customers, and identifications fit together

876 separates **who a person is** from **who an organization does business with** and **what an individual product tracks operationally**. One 876 Account unlocks every product surface without forcing product apps to duplicate login identity or store copies of government identification numbers.

## Definition

Six fixed terms govern every API, database, and UI surface:

| Term | Meaning | Owner | Never call it |
| --- | --- | --- | --- |
| **Account** | A global 876 login identity (consumer or enterprise member). | Core Identity | "customer" or "profile" |
| **Organization** | An enterprise workspace owned by enterprise accounts. | Core Identity | "tenant" (a tenant is an app-local mirror of an org) |
| **Customer** | An organization's commercial relationship with a person or business. Needs no 876 Account; may link to one later. | Billing Registry | "user" or "account" |
| **Contact** | A person attached to a customer (for example a billing or delivery contact), with an optional opaque user ID. | Billing / App stores | — |
| **Customer profile** | An app-local operational record referencing a customer by opaque ID. | Owning product app | "customer" |
| **Identification** | A verified government or tax identifier (such as a Jamaican TRN or passport) attached to an Account. | Core Identity | — |

These objects sit on three strict layers with opaque IDs between them and zero cross-database foreign keys:

1. **Layer 1 — Identity (Core):** Accounts, organizations, memberships, and sealed, masked-by-default identifications.
2. **Layer 2 — Relationship (Billing):** Tenant-scoped customer records (`EXTERNAL`, `CORE_USER`, or `CORE_ORGANIZATION`), bulk imports, and account linking.
3. **Layer 3 — App profiles (Product apps):** App-specific operational state referencing Layer 1 and Layer 2 by opaque ID only. Product databases never store copies of government identification numbers.

## Invariants

- **A customer is not an account:** Organizations can invoice, import, and manage `EXTERNAL` customers who have never registered for 876.
- **Bulk import never creates or links accounts:** Importing a CSV, TSV, or spreadsheet of customers inserts `EXTERNAL` customer records only. It never touches Core Identity or identifications.
- **Link and unlink are the only claim path:** Converting an `EXTERNAL` customer to `CORE_USER` (or unlinking it back to `EXTERNAL`) happens only through the explicit link/unlink operations after verifying account ownership (verified email match after sign-in, authenticated claim, or explicit staff verification). Never link two records solely because raw email text matches.
- **Identifications are sealed and masked by default:** Normal list, create, and update responses return a masked value only. Updating an identification value resets its verification status.
- **Reveal requires policy, consent, and audit:** Unsealing a raw identification value happens only through the dedicated organization-reveal or operator-reveal endpoints under the 876 Data Protection policy, subject data-sharing consents, step-up authentication, and audit logging. Raw values are never logged.

## Relationships

| Flow | Starting state | Action | Resulting state |
| --- | --- | --- | --- |
| Manual or CSV customer import | No record | Import rows in Billing | `EXTERNAL` customer record; Core Identity untouched. |
| Account claim | `EXTERNAL` customer + verified Core user | Link customer to user ID | `CORE_USER` customer referencing the opaque user ID. |
| Unlink | `CORE_USER` customer | Unlink customer | `EXTERNAL` customer retaining cached name/email snapshot; linked user ID cleared. |
| Customer identification reveal | Masked identification on Account | Organization or operator reveal with valid consent/grant | Audited, unsealed value returned only in the reveal response body. |

## Examples

### Organization customer vs Core Account

A business imports 500 existing clients into 876 Invoice. All 500 start as `EXTERNAL` Billing customers with no 876 Accounts. When one of those clients later signs in with an 876 Account and proves ownership of their account, the business links that customer record to the client's opaque user ID, transitioning the customer type from `EXTERNAL` to `CORE_USER`. If the organization ever needs to inspect that person's verified TRN, the app requests a Data Protection reveal from Core rather than copying the TRN into a product database.

{% under-the-hood title="Under the hood" targetEntity="data-model:apps/api/UserIdentification" %}
Core manages identifications and Data Protection reveals in `apps/api/src/modules/users/identifications.routes.ts` and `identifications.service.ts` (replacing the removed legacy `/disclose` route), backed by `@876/data-protection` and `apps/api/src/services/identification-secrets.ts`. Billing owns the customer registry, bulk import, and link/unlink endpoints in `apps/billing-api/src/modules/customers/customers.routes.ts`.

{% source path="apps/api/src/modules/users/identifications.routes.ts" symbol="registerIdentificationRoutes" role="owner" /%}
{% source path="apps/api/src/modules/users/identifications.service.ts" symbol="createIdentification" role="enforcer" /%}
{% source path="apps/api/src/services/identification-secrets.ts" symbol="sealIdentificationValue" role="enforcer" /%}
{% source path="apps/billing-api/src/modules/customers/customers.routes.ts" role="owner" /%}
{% decision id="ADR-009" summary="Unified Account, Customer and Identification Architecture" status="accepted" /%}
{% decision id="ADR-035" summary="876 Data Protection — catalog, reveal, consent and access grants" status="accepted" /%}
{% /under-the-hood %}
