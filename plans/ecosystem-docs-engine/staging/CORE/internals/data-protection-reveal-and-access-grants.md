---
title: Data Protection reveal decision, access grants, and leakage rules
summary: Ordered reveal decision checks, hourly rate limits, access-request state machine, audit-or-deny transaction, and telemetry scrubbing rules.
layer: internals
kind: business-rule
sources:
  - packages/data-protection/src/decide.ts
  - packages/data-protection/src/purposes.ts
  - packages/data-protection/src/entitlements.ts
  - packages/data-protection/src/identifiers.ts
  - packages/data-protection/src/drift.ts
  - apps/api/src/modules/users/identifications.service.ts
  - apps/api/src/modules/access-requests/access-requests.transitions.ts
  - apps/api/src/modules/activity/activity.service.ts
  - apps/api/src/modules/organizations/organization-profile-fields.ts
  - apps/billing-api/src/modules/payment-methods/payment-methods.service.ts
  - packages/telemetry/src/redaction.ts
replaces:
  - /root/projects/876/docs/architecture/035-data-protection.md
---

# Data Protection reveal decision, access grants, and leakage rules

`@876/data-protection` (`packages/data-protection/src/`) is a pure, dependency-light workspace package (depending only on `@876/core`, with no I/O, Prisma, or React) bundled into Core, Billing, and Work APIs. Prisma catalog drift tests fail CI whenever a database column is unclassified or a Restricted column is stored in plaintext.

## Rule

{% rule id="core-data-protection-reveal" name="Ordered fail-closed reveal and audit-or-deny" status="specified" %}
Core verifies authorization scope before looking up an identification row, enforces hourly reveal limits and 10-minute session freshness, and commits `core.data.revealed` inside a database transaction before unsealing; any missing input or audit write failure denies the reveal.
{% source path="packages/data-protection/src/decide.ts" symbol="decideReveal" role="enforcer" /%}
{% source path="apps/api/src/modules/users/identifications.service.ts" role="enforcer" /%}
{% decision id="ADR-035" status="accepted" /%}
{% /rule %}

## When it applies

Applies to both reveal routes requiring scope `core.identifications.reveal` (both return `Cache-Control: no-store` and reject unknown body keys):

- **Organization realm:** `POST /organizations/:organization_id/customers/:user_id/identifications/:type/reveal` (`session` security; body `{ purpose, issuing_country? }`). App derives from API key; member and session derive from access token.
- **Operator realm:** `POST /operator/users/:user_id/identifications/:type/reveal` (`admin` security + `x-876-operator-user-id`; body `{ access_grant_id, issuing_country? }`).

## Worked example

Suppose an operator holds active reveal grants covering 2 distinct subjects and performs reveals at 10:05 and 10:12.

- Hourly cap = `min(20, 2) = 2` reveals per rolling hour across all subjects.
- At 10:20, a third reveal attempt hits the rate-limit check (`count = 2 >= 2`), logs `core.data.reveal_rate_limited` and `core.data.reveal_denied` best-effort outside the transaction, and returns HTTP `429 data-access/rate-limited`.
- Meanwhile, if the operator's last PIN step-up was 11 minutes ago (`660s > 600s`), the operator scope freshness check returns HTTP `428 data-access/step-up-required` with `max_age_seconds: 600` (note: Billing step-up refusals place `max_age_seconds` under `error.details`, while Core places it at `error.max_age_seconds`).

## Cases and outcomes

Checks execute in fixed order; the first failure responds immediately. Scope checks run **before** the identification row lookup so unauthorized callers cannot probe whether a record exists (`data-access/not-found` only fires after scope passes):

| Step | Organization realm (`checkOrganizationRevealScope`) | Operator realm (`checkOperatorRevealScope`) | Failure code |
| ---: | --- | --- | --- |
| 1 | Code entitlement exists for app + category + identifier type, and app has registered catalog | Purpose is a valid `OPERATOR_PURPOSES` value | `data-access/app-not-entitled` / `data-access/purpose-not-allowed` |
| 2 | Identifier type belongs to category | Grant exists and grantee matches acting operator | `data-access/app-not-entitled` / `data-access/grant-required` |
| 3 | Entitlement lists requested `purpose` | Grant is not revoked, has started, and has not expired | `data-access/purpose-not-allowed` / `data-access/grant-inactive` |
| 4 | Organization verification (if required by entitlement; fails closed because KYB verification is unbuilt) | Grant matches subject, category, identifier type, `reveal` action, and purpose | `data-access/organization-not-verified` / `data-access/grant-scope-mismatch` |
| 5 | Active subject `data_sharing_consents` row covers `(user_id, org_id, app_id, category, purpose)` and `identifier_types` | Session fresh (`max(authenticated_at, stepped_up_at) <= 600s`) | `data-access/consent-required` / `428 data-access/step-up-required` |
| 6 | Active org membership + app `reveal` permission (`resolveMemberAppPermissions`) | — | `data-access/permission-required` |
| 7 | Identification lookup | Identification lookup | `404 data-access/not-found` |
| 8 | Rolling-hour count `< 50` (`REVEAL_LIMITS.organizationPerHour`) per member per org | Rolling-hour count `< min(20, distinct subjects in active reveal grants)` (`countActiveRevealSubjects`) | `429 data-access/rate-limited` |
| 9 | Transactional `recordActivity('core.data.revealed', tx)` succeeds before unsealing | Transactional `recordActivity('core.data.revealed', tx)` succeeds before unsealing | `503 data-access/audit-unavailable` |
| 10 | Session fresh (`<= 600s`) | Session fresh verified | `428 data-access/step-up-required` |

## What the user sees

- **Access requests & grants (`ACCESS_REQUEST_LIMITS`):** Justification `>= 20` chars (`>= 40` for break-glass); duration `15–480` minutes (`<= 60` for break-glass; approver may shorten, never lengthen); pending requests expire after `24` hours (computed on read, no scheduler). Approver must not equal requester (`access-request/self-approval`) and needs a 10-minute fresh session. Mutations lock rows with `SELECT ... FOR UPDATE` and honor `idempotency_key`.
- **Break-glass:** Core verifies super-admin eligibility via a Core-signed, purpose-bound lookup against Console (ignoring caller-supplied role assertions), records `superAdminVerified: true` and `core.access_grant.break_glass_used`, and Console shows an unacknowledged banner to all `console:data-access` holders until acknowledged.
- **Organization legal/tax edits:** Public/business fields require `org:update`; legal/tax fields require `org:update-legal` plus a 15-minute fresh session (`STEP_UP_WINDOWS.legalProfile = 900s`). Mixed bodies require both and fail whole. Records `core.organization.legal_profile_updated` with field names only.

## What can go wrong

| Failure | Behavior & recovery |
| --- | --- |
| Audit table write fails during reveal | Transaction rolls back; unseal never runs; Core returns `503 data-access/audit-unavailable`. |
| Billing receives a raw card (`credential.storage === 'vault'` or `CARD_PAN`) | Rejected with `400 payment_method/card_number_not_accepted`; strict schemas reject `number`/`cvc`. |
| Organization reveal without an active product entitlement | The only declared entitlement is the frozen `876-couriers` app (no registered catalog + requires unbuilt org verification), so organization reveals deny with `data-access/app-not-entitled` until an active product gains a catalog entitlement. |
| Security audit events emitted | Prefixes `core.data.`, `core.data_sharing_consent.`, `core.access_request.`, and `core.access_grant.` (`SECURITY_EVENT_PREFIXES`) are never forwarded to PostHog analytics. |

## How it's built

- **Step-up route:** `POST /sessions/current/step-up` is registered by `registerStepUpRoutes` in `apps/api/src/modules/users/pins.routes.ts` (avoiding a circular import between `sessions` and `users`).
- **Leakage controls:** Service loggers union `sensitiveFieldNames(service)` (`packages/telemetry/src/redaction.ts`); Sentry `beforeSend`/`beforeBreadcrumb` and PostHog drop those fields; Console and Invoice call `taintRevealedValue(value, lifetime)` (`experimental_taintUniqueValue` bound to a per-render lifetime object).
- **Platform credentials:** Production secrets live exclusively in Vercel env vars; Console tracks metadata and operator rotation logs (`credential_rotations`) in `apps/console/src/lib/credentials/inventory.ts` without storing secret values.
- **Error registry:** All `data-access/*`, `access-request/*`, `access-grant/*`, `data-sharing/*`, and `identification/*` error codes live centrally in `packages/core/src/lib/errors/`.

{% used-by targets=["guide:CORE/data-protection-overview", "architecture:CORE/sensitive-field-encryption"] %}
- Core identification reveals, data-sharing consents, access requests/grants, and onboarding sealing (`apps/api/src/modules/{users,access-requests,onboarding}/`).
- Billing bank account reveal (`banking:reveal`), token-only payment methods, and Invoice CSV/PDF export gates (`apps/billing-api`, `apps/invoice`).
- Console security, data-sharing, access-requests, credential inventory, and module Data & Access pages (`apps/console`).
{% /used-by %}

{% source path="packages/data-protection/src/decide.ts" symbol="decideReveal" role="enforcer" /%}
{% source path="packages/data-protection/src/purposes.ts" symbol="REVEAL_LIMITS" role="owner" /%}
{% source path="apps/api/src/modules/users/identifications.service.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/access-requests/access-requests.transitions.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/activity/activity.service.ts" symbol="SECURITY_EVENT_PREFIXES" role="enforcer" /%}
{% source path="apps/api/src/modules/organizations/organization-profile-fields.ts" role="enforcer" /%}
{% source path="packages/telemetry/src/redaction.ts" role="enforcer" /%}
{% decision id="ADR-035" summary="876 Data Protection (D01–D24)" status="accepted" /%}
