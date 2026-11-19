---
title: Account, customer, and identification architecture
summary: Core user_identifications routes, Data Protection reveal replacement of legacy disclose, subject consents, and Billing customer registry contracts.
layer: internals
kind: data-model
sources:
  - apps/api/src/modules/users/identifications.routes.ts
  - apps/api/src/modules/users/identifications.service.ts
  - apps/api/src/modules/users/data-sharing-consents.service.ts
  - apps/api/src/services/identification-secrets.ts
  - apps/billing-api/src/modules/customers/customers.routes.ts
  - apps/billing-api/src/modules/customers/customers.service.ts
replaces:
  - /root/projects/876/docs/architecture/009-customer-account-architecture.md
---

# Account, customer, and identification architecture

Core `apps/api` owns Layer 1 (Accounts, Organizations, Memberships, `user_identifications`, and `data_sharing_consents`). Billing `apps/billing-api` owns Layer 2 (`billing_customers`, import, link, and unlink). Product apps own Layer 3 operational tables and link upstream exclusively by opaque IDs.

## Layer 1 — Core identifications and consents

### Identification catalog and sealing

Identification types are registered in `@876/data-protection` (`identifierType`, `isCollectable`, `normalizeIdentifier`, `validateIdentifier`) using jurisdiction-prefixed catalog keys (such as `jm.trn` and per-country `INTL` passport types).

- National types resolve `issuing_country` from the type's jurisdiction and allow one active row per `(user_id, type)`.
- Per-country (`issuedPerCountry`) types require an explicit 2-letter uppercase `issuing_country` when creating, deleting, or disambiguating multiple rows of the same type.
- Values are normalized, validated, and sealed via `sealIdentificationValue` (`apps/api/src/services/identification-secrets.ts`) before persistence. Normal serializers return masked values only; updating a value resets `verified` to `false`.

### Identification HTTP surface (`apps/api`)

| Method | Path | Security / scope | Behavior |
| --- | --- | --- | --- |
| `GET` | `/users/:user_id/identifications` | `admin` | Lists masked identifications for the user. |
| `POST` | `/users/:user_id/identifications` | `admin` | Validates collectability, normalizes, seals, and stores a new identification. |
| `PATCH` | `/users/:user_id/identifications/:type` | `admin` | Replaces sealed value and resets verification. |
| `DELETE` | `/users/:user_id/identifications/:type` | `admin` | Deletes identification (accepts `issuing_country` query param for per-country types). |
| `POST` | `/users/:user_id/identifications/:type/verify` | `admin` | Marks an identification verified with actor attribution. |
| `POST` | `/organizations/:organization_id/customers/:user_id/identifications/:type/reveal` | `session` + `core.identifications.reveal` | Organization-scoped reveal governed by `@876/data-protection` (`decideReveal`, member app permissions, subject data-sharing consent, session freshness, rate limits, and activity audit). |
| `POST` | `/operator/users/:user_id/identifications/:type/reveal` | `admin` + `core.identifications.reveal` | Operator reveal requiring an acting operator in request context, an approved `AccessGrant` (`findAccessGrantForReveal`), scope check, step-up freshness, and audit trail. |
| `GET` | `/users/:user_id/data-sharing-consents` | `admin` | Read-only operator inspection of a user's data-sharing consents. |
| `GET` / `POST` / `DELETE` | `/users/me/data-sharing-consents[/:consent_id]` | `session` (no resource scope) | Subject-only management of data-sharing consents; platform keys cannot act for the subject. |

{% rule id="core-no-legacy-disclose" name="No legacy /disclose endpoint" status="specified" %}
Core does not expose a `/users/:user_id/identifications/:type/disclose` route. All unsealed reads pass through the organization or operator `/reveal` endpoints with catalog policy, consent or access-grant verification, freshness checks, and activity auditing.
{% source path="apps/api/src/modules/users/identifications.routes.ts" symbol="registerIdentificationRevealRoutes" role="enforcer" /%}
{% source path="apps/api/src/modules/users/__tests__/identifications-reveal.test.ts" line=524 role="test" /%}
{% decision id="ADR-035" status="accepted" /%}
{% /rule %}

## Layer 2 — Billing customer registry

Billing (`apps/billing-api`) owns `billing_customers` with three `customerType` values (`EXTERNAL`, `CORE_USER`, `CORE_ORGANIZATION`) orthogonal to `customerKind` (`INDIVIDUAL`, `BUSINESS`).

- **Uniqueness constraints (per `tenantId`):** `(tenantId, organizationId)`, `(tenantId, userId)`, `(tenantId, externalReference)`, `(tenantId, customerNumber)`, `(tenantId, sourceAppId, sourceExternalReference)`, `(tenantId, sourceAppId, sourceIdempotencyKey)`.
- **Bulk import:** `POST /customers/import` (and integration equivalent `.../import`) validates rows, deduplicates within the tenant by `externalReference` or `email`, inserts `EXTERNAL` customers only, and reports per-row outcomes (`imported`, `skipped`, `failed`). Never writes Core Layer 1.
- **Link / unlink:** `POST /customers/:customerId/link` (and integration `.../:customerId/link`) transitions `EXTERNAL -> CORE_USER` (rejecting already-linked or `CORE_ORGANIZATION` rows with `422` and tenant `userId` conflicts with `409`). `POST /customers/:customerId/unlink` transitions `CORE_USER -> EXTERNAL`, clearing `userId` while retaining cached contact fields.
- **Core sync:** Core provisions and refreshes `CORE_USER` and `CORE_ORGANIZATION` snapshots via the billing customer outbox (`coreSyncedAt`).

## Used by

{% used-by targets=["guide:CORE/account-customer-and-identification-model", "guide:CORE/data-protection-overview"] %}
- 876 Console user identification and consent inspection screens.
- 876 Account (`@876/account`) subject data-sharing consent routes (`/users/me/data-sharing-consents`).
- 876 Invoice and Billing customer management, import, and account-linking workflows.
{% /used-by %}

## Implementation and decisions

{% source path="apps/api/src/modules/users/identifications.routes.ts" role="owner" /%}
{% source path="apps/api/src/modules/users/identifications.service.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/users/data-sharing-consents.service.ts" role="owner" /%}
{% source path="apps/api/src/services/identification-secrets.ts" role="enforcer" /%}
{% source path="apps/billing-api/src/modules/customers/customers.routes.ts" role="owner" /%}
{% decision id="ADR-009" summary="Unified Account, Customer & Identification Architecture" status="accepted" /%}
{% decision id="ADR-035" summary="876 Data Protection" status="accepted" /%}
