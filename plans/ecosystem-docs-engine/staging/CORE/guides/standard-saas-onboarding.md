---
title: How Standard SaaS Onboarding works
summary: Catalog-driven, multi-phase organization and application onboarding with shared presentation components and idempotent activation.
layer: guides
kind: concept
sources:
  - apps/api/src/modules/onboarding/onboarding.catalog.ts
  - apps/api/src/modules/onboarding/onboarding.routes.ts
  - apps/api/src/modules/onboarding/onboarding.service.ts
  - apps/api/src/modules/onboarding/onboarding.sealing.ts
  - packages/ui/src/onboarding/index.ts
replaces:
  - /root/projects/876/docs/onboarding.md
---

# How Standard SaaS Onboarding works

Standard SaaS Onboarding (SSO) is the catalog-driven flow 876 uses to collect organization details and activate an application workspace. It stays strictly separate from day-zero tenant provisioning (system defaults), commercial plan entitlements, and PostHog feature rollouts.

## Definition

Customer-facing product wizards present up to three plain steps while Core models each step cleanly as an **onboarding target**:

| Customer phase | Purpose | Core target |
| --- | --- | --- |
| 1. About your business | Collects light organization facts (`business_category`, `employee_count_range`) and creates an organization when a social-login user has none. | `organization` / `core` |
| 2. Set up product | Collects 2–3 product-specific workspace fields defined in that application's catalog. | `application` / `<app-slug>` |
| 3. Invite your team | Sends optional batch organization invitations without blocking activation. | Organization invites (skippable) |

Console uses a separate, heavier `organization` / `global` catalog for administrative KYB (legal identity, tax registrations, directors, locations, and survey data). That KYB path is product-gated and stays outside lightweight customer wizards.

## Invariants

- **Code owns catalogs; the database stores answers only:** Field definitions, validation rules, and Data Protection categories live in Core code. The database never invents form structures.
- **Save before submit:** Submitting a session validates the stored answers against the session's catalog revision and fails if no answers have been saved.
- **Double-organization guard:** When a social-login user attempts to create an organization during the first step ("About your business"), the app checks all memberships across every status and refuses creation if any membership already exists.
- **Restricted answers are sealed at rest:** Any onboarding answer whose catalog category is classified as `restricted` (such as a director's or beneficial owner's government ID) is encrypted before storage and returned masked on reads.
- **Presentation-only shared UI:** The shared onboarding stepper and catalog form components render fields (`select`, `multiselect`, `boolean`, text/number/date inputs) honoring `required`, `required_when`, and `pattern`, while the host app owns state, transport, and copy. Browser code never holds internal Core credentials.
- **Idempotent completion ordering:** Product completion handlers always execute in fixed order: submit `organization/core`, submit `application/<slug>`, provision the app subscription, and then materialize app-local tenant state keyed by opaque organization ID. Retries re-enter safely from the top without double-creating tenants.

## Relationships

| Concern | Owner | Notes |
| --- | --- | --- |
| Catalog definitions, answer persistence, validation, and sealing | Core API | Stores `onboarding_sessions` and `onboarding_answers`; exposes `/onboarding/*` admin routes. |
| Operator KYB (`organization/global`) | Console | Uses the platform operator onboarding client. |
| Customer wizard UI | Shared UI library | Presentation-only stepper and catalog form components; ignores `collection` fields reserved for Console KYB. |
| App-local tenant materialization | Consuming product app | Calls Core from server-only route handlers after session auth, then writes its own datastore by opaque organization ID. |

## Examples

### Re-editing a submitted onboarding session

If an organization submits its `organization/core` answers and later updates one answer, the session transitions automatically from `submitted` to `needs_update` until the updated answer set passes validation and is submitted again.

{% callout type="note" title="Per-application catalog coverage" %}
The onboarding engine, `organization/core`, `organization/global`, and shared UI components are active across Core and the shared UI library. In the application catalog registry, only the legacy `876-couriers` entry is registered; additional product apps register a 2–3 field workspace section when adopting the wizard.
{% /callout %}

{% under-the-hood title="Under the hood" targetEntity="workflow:apps/api/onboarding" %}
Core's onboarding module lives in `apps/api/src/modules/onboarding/` (`onboarding.catalog.ts`, `onboarding.routes.ts`, `onboarding.service.ts`, `onboarding.sealing.ts`) and pairs with `packages/ui/src/onboarding/`.

{% source path="apps/api/src/modules/onboarding/onboarding.catalog.ts" symbol="onboardingCatalog" role="owner" /%}
{% source path="apps/api/src/modules/onboarding/onboarding.routes.ts" role="owner" /%}
{% source path="apps/api/src/modules/onboarding/onboarding.sealing.ts" role="enforcer" /%}
{% source path="packages/ui/src/onboarding/index.ts" role="owner" /%}
{% /under-the-hood %}
