---
title: How 876 Data Protection works
summary: Sensitivity levels, the unified data catalog, data-sharing consent, audited reveals, operator access grants, and leakage controls across 876.
layer: guides
kind: concept
sources:
  - packages/data-protection/src/index.ts
  - packages/data-protection/src/levels.ts
  - packages/data-protection/src/categories.ts
  - packages/data-protection/src/decide.ts
  - packages/data-protection/src/purposes.ts
  - packages/data-protection/src/identifiers.ts
  - apps/api/src/modules/users/identifications.service.ts
  - apps/api/src/modules/access-requests/access-requests.service.ts
replaces:
  - /root/projects/876/docs/architecture/035-data-protection.md
---

# How 876 Data Protection works

876 Data Protection is the ecosystem-wide standard for classifying, storing, masking, revealing, exporting, and auditing sensitive data across every 876 service and application.

## Definition

The model rests on five building blocks declared once in a single pure data catalog:

- **Four sensitivity levels:** Every stored field carries exactly one level — **Public**, **Internal**, **Confidential**, or **Restricted**. Levels define minimum technical protection and never grant access.
- **Data domains and categories:** Every field belongs to a closed `<domain>.<category>` category whose sensitivity floor a field may raise but never lower. Credentials (`security.credential`) are Restricted and strictly write-only.
- **Field classification and module summaries:** Fields declare levels and categories; resources group fields and name the modules that present them; modules derive a summary (highest level, categories, revealable, write-only, exportable, owning services). Applications are never classified as a whole.
- **Permissions carry levels (no clearances):** People hold permissions, not security clearances. Two dedicated actions separate high-risk reads from normal access: **reveal** (view one Restricted value at a time) and **export** (bulk download). A role's sensitivity badge is derived directly from its permissions.
- **Three-level identifier registry:** Global **kinds** (such as `passport`, `tax_id`, `student_id`) support reporting; per-jurisdiction **types** (such as `jm.trn`, `intl.passport`) govern normalization, validation, and storage; document types extend the model later. Nothing is collected up front, and sign-up country only orders suggestions.

## Invariants

- **Reveal replaces disclose everywhere:** Every Restricted value is encrypted at rest, masked to a fixed-width four-bullet format (`••••` + last 3 characters) on normal reads, and unsealed one record at a time only through dedicated reveal routes with `Cache-Control: no-store`. UI displays revealed values for at most 60 seconds.
- **Consent proves the organization relationship:** To reveal a person's Restricted identifier, the product app must hold a code-declared entitlement for that category, type, and purpose. The person must also hold an active data-sharing consent for that exact organization, app, category, type, and purpose. Only the subject can create or revoke their own consents.
- **Operators use time-boxed access grants:** Console operators never receive product `reveal` permissions automatically. To inspect a Restricted value, an operator submits a justified access request approved by a different operator (with `console:data-access`), or invokes super-admin break-glass with mandatory post-hoc acknowledgment.
- **Step-up freshness ("Confirm it's you"):** High-risk actions require a freshly authenticated or PIN-stepped-up session: within **10 minutes** for reveal, approval, or break-glass, and within **15 minutes** for organization legal/tax edits or bank-account updates.
- **Audit-or-deny:** Every reveal writes a security audit event inside a database transaction before unsealing the value. If the audit write fails, the reveal aborts (`503`) and returns nothing. Security events never flow to product analytics.
- **Card numbers are never accepted or stored:** Payment cards are stored as processor tokens only; raw card numbers (`CARD_PAN`) and CVCs are rejected outright.
- **Leakage controls across every boundary:** Server loggers, Sentry scrubbing, and PostHog analytics drop cataloged sensitive field names. Restricted values never appear in URLs, unredacted server-to-client payloads, or AI prompts/traces.
- **Linked records never copy sensitive data:** Cross-service links (such as a Work task linked to an Invoice) store only an opaque ID and safe label; opening the link re-checks authority at the owning service.

## Relationships

| Surface | Key Data Protection behaviors |
| --- | --- |
| Core Identity | Owns sealed user identifications, subject-owned data-sharing consents, access requests, access grants, step-up PIN verification, organization legal-profile split (`org:update` vs `org:update-legal`), and sealed restricted onboarding answers. |
| Billing & Invoice | Enforces processor-token-only cards, `banking:reveal` (with step-up and audit) for bank account numbers, `export` permissions for customers/payments/reports/sales, and derived role sensitivity badges. Invoice holds no revealable fields. |
| Console | Separates `console:security` from `console:identifications` and `console:data-access`, displays derived module Data & Access summaries, hosts access-request approval and break-glass acknowledgment flows, and maintains a code-declared platform credential inventory without storing any secret values. |

## Examples

### Operator reveal workflow

1. An operator with `console:identifications` requests time-boxed access (15–480 minutes) with a justification of at least 20 characters and an approved operator purpose (`support_investigation`, `fraud_investigation`, `legal_request`, or `subject_request`).
2. A different operator with `console:data-access` and a session fresh within 10 minutes approves the request (optionally shortening the duration), creating a time-boxed access grant.
3. The grantee steps up their session if older than 10 minutes and invokes reveal with the grant ID. Core verifies the grant scope, hourly subject limit, and freshness, writes `core.data.revealed` in a transaction, unseals the value, and returns it with `Cache-Control: no-store`.

{% under-the-hood title="Under the hood" targetEntity="package:packages/data-protection" %}
The pure catalog and policy evaluator live in `packages/data-protection/src/` (`levels.ts`, `categories.ts`, `identifiers.ts`, `entitlements.ts`, `purposes.ts`, `decide.ts`, `permissions.ts`, `drift.ts`). Core enforces reveal, consent, step-up, and access-grant state machines in `apps/api/src/modules/users/` and `apps/api/src/modules/access-requests/`.

{% source path="packages/data-protection/src/decide.ts" symbol="decideReveal" role="enforcer" /%}
{% source path="packages/data-protection/src/purposes.ts" symbol="ACCESS_REQUEST_LIMITS" role="owner" /%}
{% source path="apps/api/src/modules/users/identifications.service.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/access-requests/access-requests.transitions.ts" role="enforcer" /%}
{% decision id="ADR-035" summary="876 Data Protection — levels, catalog, reveal, consent and access grants" status="accepted" /%}
{% /under-the-hood %}
