---
title: Application provisioning profile routing and default promotion
summary: Deterministic OR-of-AND profile selection, persist-once routing history, atomic default manifest swaps, and run audit snapshots.
layer: internals
kind: business-rule
sources:
  - apps/api/src/modules/provisioning/application-provisioning-profile.routes.ts
  - apps/api/src/modules/provisioning/application-provisioning-profile.service.ts
  - apps/api/src/modules/provisioning/application-provisioning-profile.repository.ts
  - apps/api/src/modules/provisioning/provisioning-selection.service.ts
  - apps/api/src/modules/provisioning/provisioning-import-verification.service.ts
  - apps/api/src/services/app-access-provisioning.ts
replaces:
  - /root/projects/876/docs/architecture/021-application-provisioning-profiles.md
---

# Application provisioning profile routing and default promotion

Beneath an organization's persisted provisioning setup, each registered App owns one or more **application provisioning profiles** so different organizations on the same app (for example Jamaica vs United States) can receive different published Manifest v1 revisions without duplicating the App record.

## Rule

{% rule id="core-app-profile-persist-once" name="Application provisioning profile selection is deterministic and persisted once" status="specified" %}
Every `(organization_id, app_id)` pair selects one active profile once and persists it permanently. Evaluation ranks matching non-default OR-of-AND condition groups by specificity, priority, profile key, and group key, falling back to the single active default profile and failing closed if invalid.
{% source path="apps/api/src/modules/provisioning/application-provisioning-profile.service.ts" role="enforcer" /%}
{% decision id="ADR-021" status="accepted" /%}
{% /rule %}

## When it applies

Triggered whenever an unselected `(organization_id, app_id)` pair receives an app entitlement during organization activation or subscription provisioning, after the organization's setup selection has been resolved and persisted.

- **Routing fields (`equals` operator only):** `setup` (trim + lowercase, preferred jurisdictional discriminator), `country` (trim + uppercase, validated against shared country catalog), `subdivision` (trim + uppercase ISO code), `jurisdiction` (trim), and `plan` (trim + lowercase).
- **Boolean structure:** Conditions sharing the same `group_key` are ANDed (and must share the same group priority); distinct `group_key` values are ORed.
- **Ranking order:**
  1. Count of distinct matched fields, descending (more specific wins first).
  2. Group priority, descending.
  3. Profile `key`, lexical ascending.
  4. `group_key`, lexical ascending.

## Worked example

Suppose `876-crm` has three active profiles: `default` (no conditions), `us-standard` (group `g1`: `country = US`, priority 10), and `us-ny-pro` (group `g1`: `country = US` AND `subdivision = US-NY`, priority 5).

| Organization context | Candidate groups matching | Winning profile | Reason |
| --- | --- | --- | --- |
| `country: US`, `subdivision: US-NY` | `us-ny-pro:g1` (2 fields, prio 5), `us-standard:g1` (1 field, prio 10) | `us-ny-pro` | 2 distinct matched fields beats 1 field even at lower priority. |
| `country: US`, `subdivision: US-CA` | `us-standard:g1` (1 field, prio 10) | `us-standard` | Only matching non-default group. |
| `country: JM` | None | `default` | Falls back to the single active default profile. |
| Existing org previously assigned `default`, later moved to `country: US` | _(Not evaluated)_ | `default` | Persisted `organization_application_provisioning` row prevents silent reroute. |

## Cases and outcomes

| Condition | Outcome | Notes |
| --- | --- | --- |
| Existing row in `organization_application_provisioning` | Return persisted selection immediately | Retries never re-evaluate live policy, current default, or raw app ID. |
| Concurrent insert race on `(organization_id, app_id)` | Read and return the winning row | Losing request never overwrites the persisted decision. |
| Zero defaults, >1 defaults, inactive default, or missing required org setup | Fail closed | Blocks routing rather than guessing a manifest. |
| Generic `application/<app>` manifest API called | Resolves current default profile's `manifest_target_key` | Preserves Manifest v1 compatibility while variant-aware callers use `/provisioning/apps/:app_key/profiles/:profile_key/*`. |
| Promoting variant B to default | Atomic swap of `manifest_target_key` (via temp target) and manifest rows inside one transaction | Requires variant B to be non-archived, have a published manifest, and have zero routing conditions. Existing orgs on the old default stay on its profile ID and follow its moved target. |

## What the user sees

- **Console operator:** Manages profiles at `/apps/:slug/provisioning`, `/apps/:slug/provisioning/new`, and `/apps/:slug/provisioning/:profileKey` via same-origin `/api/apps/:appId/provisioning/profiles/*` handlers requiring `console:apps`. Can seed a new draft from another profile's published manifest.
- **Provisioning run history:** `provisioning_runs` snapshots both workspace setup audit fields (`provisioning_setup_key`, `provisioning_selection_type`, match group/priority/fields) and application profile audit fields (`application_provisioning_profile_id`, `application_provisioning_profile_key`, selection type, match group/priority/fields).

## What can go wrong

| Failure | Behavior & recovery |
| --- | --- |
| Promoting a profile that still has routing conditions or no published manifest | Rejected by backend promotion invariants (Console clears routing policy before promoting; backend validates independently). |
| Missing or inactive default profile, or mismatch between generic app target and default target | Detected read-only by `provisioning:verify` (`provisioning-import-verification.service.ts`), which reports anomalies without mutating data. |
| Creating a brand-new profile with `is_default: true` | Rejected; new profiles start as `draft` and must be published and condition-free before promotion. |

## How it's built

- **Tables:** `application_provisioning_profiles` (unique `(app_id, key)`, unique platform-wide `manifest_target_key`, `draft | active | archived`, exactly one `is_default`), `application_provisioning_profile_conditions`, and `organization_application_provisioning` (`UNIQUE(organization_id, app_id)`, `selection_type: policy | default | backfill`).
- **Operator API (`application-provisioning-profile.routes.ts`):** `GET/POST /provisioning/apps/:app_key/profiles`, `GET/PATCH .../:profile_key`, `GET/PUT .../:profile_key/policy`, `GET .../:profile_key/manifest`, `GET .../:profile_key/published`, `PUT .../:profile_key/draft`, `POST .../:profile_key/validate`, `POST .../:profile_key/publish`.
- **Platform SDK:** `platform.provisioning.applicationProfiles.*` in `@876/platform`.

{% used-by targets=["guide:CORE/organization-and-tenant-provisioning", "architecture:CORE/workspace-and-manifest-provisioning"] %}
- Organization activation and finance readiness resolution (`apps/api/src/services/provisioning.ts`, `finance-provisioning.ts`).
- Console App Provisioning UI (`apps/console/src/app/(app)/apps/[slug]/provisioning/`).
{% /used-by %}

{% source path="apps/api/src/modules/provisioning/application-provisioning-profile.routes.ts" role="owner" /%}
{% source path="apps/api/src/modules/provisioning/application-provisioning-profile.service.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/provisioning/application-provisioning-profile.repository.ts" role="owner" /%}
{% source path="apps/api/src/modules/provisioning/provisioning-import-verification.service.ts" role="owner" /%}
{% decision id="ADR-021" summary="Application provisioning profiles with deterministic persist-once routing" status="accepted" /%}
