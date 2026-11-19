---
title: Workspace orchestration facade and Manifest v1 internals
summary: Internal workspace control-plane methods, Manifest v1 HTTP routes, typed resource catalogs, and durable Finance/Work readiness in Core.
layer: internals
kind: architecture
sources:
  - apps/api/src/services/workspace.ts
  - apps/api/src/services/provisioning.ts
  - apps/api/src/services/finance-provisioning.ts
  - apps/api/src/services/provisioning-policy.ts
  - apps/api/src/modules/provisioning/provisioning.routes.ts
  - apps/api/src/modules/provisioning/provisioning-setup-policy.routes.ts
  - apps/api/src/modules/provisioning/provisioning.service.ts
replaces:
  - /root/projects/876/docs/org-provisioning.md
  - /root/projects/876/docs/tenant-provisioning.md
---

# Workspace orchestration facade and Manifest v1 internals

Core `apps/api` exposes the internal workspace control plane (`apps/api/src/services/workspace.ts`) and the `/provisioning` Express router (`apps/api/src/modules/provisioning/`). Callers express workspace intent through `workspace.*`, while ordinary business CRUD stays on bounded product and service clients.

## Internal `workspace` facade (`apps/api/src/services/workspace.ts`)

| Method | Delegates to | Purpose |
| --- | --- | --- |
| `workspace.setup(organizationId, options)` | `provisionOrganization` | Runs day-zero organization bootstrap (`sourceAppId`, `finance: 'ready' \| 'defer'`, `requireProvisioningSelection`, `now`). |
| `workspace.apps.assign(params)` | `assignMemberApps` | Assigns a newly joined member to Enterprise and the optional authenticated source app. |
| `workspace.roles.link(membership, now)` | `linkMembershipRole` | Links a membership row to its persisted organization role. |
| `workspace.finance.ensure({ organizationId, appIds })` | `ensureOrgAppsFinanceReady` | Emits/reconciles durable `finance_connection.ensure` events for subscribed apps requiring embedded finance. |
| `workspace.work.ensure({ organizationId, appIds })` | `createWorkOperatorClient` + `provisioning-policy` | Checks persisted setup policy (`isProvisionedWorkEnabled`) and ensures the organization's Work tenant and scoped product connections for `WORK_DEPENDENT_APP_SLUGS` (`['876-crm']`, intersecting each app's declared Work grant with setup-enabled capabilities). Fails closed with `503 provisioning/work-workspace-unavailable` if Work configuration is missing or the Work service errors. |

## Default entitlement tuple

Organizations with a persisted provisioning setup receive the application slugs enabled by their setup policy (`enabledProvisioningApplicationSlugs`) plus any explicit `sourceAppId`. `DEFAULT_ORG_APP_SLUGS` (`apps/api/src/services/provisioning.ts`) is the single-entry legacy fallback tuple containing only `876-enterprise` for organizations without a persisted setup (verified by unit tests ensuring neither `876-billing` nor `876-invoice` is inferred). Adding a slug affects newly provisioned organizations only and never backfills existing organizations automatically. A missing app row logs `provisioning.entitled_app_missing` without aborting bootstrap.

## Manifest v1 targets and HTTP surface (`/provisioning`)

| Target type | Target key | Owns |
| --- | --- | --- |
| `organization` | `global` | Global organization setup defaults. |
| `finance` | `<setup_key>` (for example `jamaica`) | Shared finance defaults (workspace defaults, currencies, payment modes/terms, invoice preferences, tax authorities, tax rates). |
| `application` | `<app_id>` (generic default profile) or explicit profile target | App-specific defaults, role templates (`resourceType: 'app_role'`), and embedded finance dependency + scopes. |

Routes mounted by `provisioning.routes.ts` and `provisioning-setup-policy.routes.ts`:

- **Setups & policies:** `/setups`, `/setups/:setup_key`, `/setups/:setup_key/purge`, `/setups/:setup_key/policy`.
- **Catalog & manifests:** `/catalog/:target_type/:target_key`, `/manifests/:target_type/:target_key`, `/manifests/:target_type/:target_key/{published,draft,validate,publish,notes,notes/:note_id}`.
- **Provisioning runs:** `/runs`, `/runs/application/claim`, `/runs/reconcile`, `/runs/:run_id`, `/runs/:run_id/retry`, `/runs/:run_id/complete`.

Drafts validate against the code-owned catalog schemas (`provisioning.schemas.ts`) before saving or publishing. Properties store typed string, integer, decimal, boolean, or opaque namespace/key references (`currency/JMD`); Core never writes directly into another service's database.

## Finance outbox delivery (`finance_connection.ensure`)

When an application whose selected provisioning profile declares `finance_dependency: embedded` is activated or reconciled, `apps/api/src/services/finance-provisioning.ts` enqueues a durable `finance_connection.ensure` event (`manifestVersion: 1`, `provisioningRevision`) delivered idempotently to Billing's provisioning inbox. Billing applies `create_missing` semantics and preserves any tenant overrides.

## Used by

{% used-by targets=["guide:CORE/organization-and-tenant-provisioning", "business-rule:CORE/application-provisioning-profiles"] %}
- Organization registration and bootstrap handlers (`apps/api/src/modules/organizations/`, `apps/api/src/modules/auth/`).
- Console provisioning management screens (`apps/console/src/app/(app)/settings/orgs/provisioning/`, `apps/console/src/app/(app)/apps/[slug]/provisioning/`).
- Billing and Work provisioning workers consuming Core outbox/operator calls.
{% /used-by %}

## Implementation and decisions

{% source path="apps/api/src/services/workspace.ts" symbol="workspace" role="owner" /%}
{% source path="apps/api/src/services/provisioning.ts" symbol="DEFAULT_ORG_APP_SLUGS" role="owner" /%}
{% source path="apps/api/src/services/finance-provisioning.ts" symbol="FINANCE_EVENT_TYPE" role="owner" /%}
{% source path="apps/api/src/services/provisioning-policy.ts" symbol="isProvisionedWorkEnabled" role="enforcer" /%}
{% source path="apps/api/src/modules/provisioning/provisioning.routes.ts" role="owner" /%}
{% source path="apps/api/src/modules/provisioning/provisioning-setup-policy.routes.ts" role="owner" /%}
{% decision id="ADR-003" summary="Standardize provisioning on Manifest v1" status="accepted" /%}
{% decision id="ADR-007" summary="Track provisioning runs and keep materializers app-owned" status="accepted" /%}
{% decision id="ADR-015" summary="Named provisioning setups" status="accepted" /%}
{% decision id="ADR-020" summary="Bounded service clients and application BFFs" status="accepted" /%}
