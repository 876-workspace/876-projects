---
title: How onboarding session lifecycle and answer sealing work
summary: State transitions, HTTP routes, catalog targets, and ADR-035 field-level sealing of restricted answers in Core onboarding.
layer: internals
kind: workflow
sources:
  - apps/api/src/modules/onboarding/onboarding.catalog.ts
  - apps/api/src/modules/onboarding/onboarding.routes.ts
  - apps/api/src/modules/onboarding/onboarding.service.ts
  - apps/api/src/modules/onboarding/onboarding.repository.ts
  - apps/api/src/modules/onboarding/onboarding.sealing.ts
  - apps/api/src/modules/onboarding/onboarding.sealed.ts
replaces:
  - /root/projects/876/docs/onboarding.md
---

# How onboarding session lifecycle and answer sealing work

Core `apps/api` persists one `OnboardingSession` per `(organizationId, targetType, targetKey, countryCode, catalogRevision)` along with catalog-keyed `OnboardingAnswer` rows.

## State diagram & transitions

{% state-machine entity="OnboardingSession" initial="draft" title="Onboarding session lifecycle" %}
{% state id="draft" label="Draft" %}Answers are being saved and have not yet passed final submit validation.{% /state %}
{% state id="submitted" label="Submitted" %}Stored answers validated cleanly against the session's catalog revision.{% /state %}
{% state id="needs_update" label="Needs update" %}Previously submitted answers were modified and require re-submission.{% /state %}
{% state id="completed" label="Completed" terminal=true %}Reserved for downstream orchestration completion states beyond basic wizard submission.{% /state %}
{% transition from="draft" to="submitted" event="Submit" condition="All required fields in stored answers validate" /%}
{% transition from="submitted" to="needs_update" event="Replace answers" condition="PUT replaces answers on a submitted session" /%}
{% transition from="needs_update" to="submitted" event="Submit" condition="Updated stored answers pass validation" /%}
{% transition from="submitted" to="completed" event="Orchestration complete" /%}
{% transition from="draft" to="completed" event="Skip validation" allowed=false %}Sessions must pass validation through Submit before completion.{% /transition %}
{% /state-machine %}

## Statuses

| Status | Meaning | Allowed actions |
| --- | --- | --- |
| `draft` | Session created with partial or unvalidated answers. | Retrieve, replace answers (`PUT`), submit (`POST /submit`). |
| `submitted` | Stored answers satisfied catalog validation rules. | Retrieve, replace answers (transitions to `needs_update`), or re-submit idempotently. |
| `needs_update` | Answers changed after submission. | Replace answers, submit to return to `submitted`. |
| `completed` | Downstream orchestration finished. | Retrieve. |

## HTTP routes (`apps/api/src/modules/onboarding/onboarding.routes.ts`)

All onboarding endpoints require internal/admin authentication (`security: 'admin'` with an app API key). Browser clients never call Core onboarding directly.

| Method | Path | Behavior |
| --- | --- | --- |
| `GET` | `/onboarding/catalog/:target_type/:target_key` | Returns the code-defined catalog for `country_code` (defaults to `JM`). Organization targets accept `global` or `core`; application targets must match an active `App.slug` in `APPLICATION_CATALOGS`. |
| `POST` | `/onboarding/catalog/:target_type/:target_key/validate` | Validates candidate answers against the catalog without persisting them. |
| `GET` | `/onboarding/organizations/:organization_id/:target_type/:target_key` | Retrieves or creates the session and returns stored answers (with restricted values masked). |
| `PUT` | `/onboarding/organizations/:organization_id/:target_type/:target_key` | Atomically replaces stored answers, sealing restricted fields and transitioning `submitted` sessions to `needs_update`. |
| `POST` | `/onboarding/organizations/:organization_id/:target_type/:target_key/submit` | Validates stored answers against the session's catalog revision and marks the session `submitted` (`onboarding/session-not-found` if nothing has been saved). |

## Restricted answer sealing

{% rule id="core-onboarding-restricted-sealing" name="Restricted onboarding answers are sealed with session AAD" status="specified" %}
Every onboarding field whose catalog category resolves to `restricted` is normalized, validated, and encrypted before persistence as `{ ciphertext, last4 }` bound to associated data `{ session_id, field_key, item_index }`. Reads return masked values only; nothing in onboarding unseals.
{% source path="apps/api/src/modules/onboarding/onboarding.sealing.ts" symbol="sealingContext" line=34 role="enforcer" /%}
{% decision id="ADR-035" status="accepted" /%}
{% /rule %}

## Side effects

{% side-effects %}
- **Writes:** Upserts `onboarding_sessions` and replaces `onboarding_answers` inside a database transaction on `PUT`.
- **Encrypts:** Invokes `getSecureFieldProvider()` to seal `restricted` answers (such as director or beneficial-owner identification numbers) before database write.
{% /side-effects %}

## When something fails

| Failure | Recovery |
| --- | --- |
| `POST /submit` returns `onboarding/session-not-found` | Save answers via `PUT` before invoking `POST /submit`. |
| `onboarding/validation-failed` (`422`) | Inspect the returned `issues` array and fix invalid or missing required fields. |
| Unknown `target_type` or `target_key` | Confirm `organization` uses `core` or `global`, and `application` uses a registered app slug present in `APPLICATION_CATALOGS`. |
| Secure field encryption key unavailable | Writes touching `restricted` catalog fields fail closed rather than storing plaintext. |

## Used by

{% used-by targets=["guide:CORE/standard-saas-onboarding"] %}
- 876 Console operator KYB workflows (`workspace.onboarding.*` targeting `organization/global`).
- Shared presentation components in `packages/ui/src/onboarding/` (`OnboardingStepper`, `CatalogSectionForm`).
{% /used-by %}

## Implementation and decisions

{% source path="apps/api/src/modules/onboarding/onboarding.catalog.ts" symbol="onboardingCatalog" role="owner" /%}
{% source path="apps/api/src/modules/onboarding/onboarding.routes.ts" role="owner" /%}
{% source path="apps/api/src/modules/onboarding/onboarding.service.ts" role="owner" /%}
{% source path="apps/api/src/modules/onboarding/onboarding.sealing.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/onboarding/onboarding.sealed.ts" role="owner" /%}
{% decision id="ADR-004" summary="Standardized organization onboarding" status="accepted" /%}
{% decision id="ADR-035" summary="Sealing restricted onboarding answers at rest" status="accepted" /%}
