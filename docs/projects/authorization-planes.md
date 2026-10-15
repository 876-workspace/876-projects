# Projects authorization planes

Living companion to ADR-026. It records the implemented end-state of the
Projects module taxonomy and capability runtime: which authorization plane
each surface uses, how the planes compose, and what intentionally stays
outside module gating.

## Planes

| Plane                   | Mechanism                                                                                                 | Where                                             |
| ----------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| App module + permission | `requireAppAccess` (pages), `requireApiAccess` (BFF)                                                      | `apps/projects`                                   |
| Session (mobile)        | `requireSessionAccess` / `requireInternalKeyOrSession`                                                    | `apps/projects-api/src/http/session-auth.ts`      |
| Service module          | `[requireInternalKey, requireModules(...)]`                                                               | `apps/projects-api` route modules                 |
| Settings (mixed)        | cross-cutting: `requireApiPermission('settings.*')`; module-owned: `requireAppAccess({ module })`         | app settings pages + nav bindings                 |
| Portal                  | `requirePortalAccess` / `resolvePortalApiAccess` / `requirePortalGrant`                                   | app portal pages + BFF + service portal router    |
| Integration client      | `requireIntegrationClient` + `requireIntegrationScope(scope)`                                             | `apps/projects-api/src/modules/integration`       |
| Capture scope           | `requireCaptureWrite` (`projects.capture.write`) + `delivery` module                                      | agent-capture, harness-session capture routes     |
| Cron                    | `requireInternalKeyOrCron`                                                                                | obligation routes                                 |
| MCP capability          | `MCP_TOOL_POLICY` + `withToolAuthorization`; modules inherited from service boundary (no second taxonomy) | `apps/projects-mcp` (`module-boundary.test.ts`)   |
| Work intent             | Durable native-session/Issue authorization events, folded grants/revocations/prohibitions/lifts           | Projects API harness sessions + MCP mutation gate |
| Console commercial      | persisted `application_modules` as the plan-selectable plane                                              | Console apps/[slug] plans + modules               |

Module, permission, and feature slots stay independent per ADR-026: the
module slot is never derived from permission prefixes, and flags only
subtract access.

## Service module mapping

Every domain service route enforces its owning module through
`requireModules`, which intersects Core commercial entitlement with
product-owned organization module state (`effectiveModules`). Composed
`requireModules('reports', 'custom-data')` mirrors the composed app guard.

- `projects`: projects CRUD, members, gantt, baselines, templates,
  layouts, discussions, activity, imports, workflows blueprints,
  task-lists, capacity, delivery module-state surface
- `issues`: issues CRUD, relations, dependencies, comments, labels,
  captures, development-links, custom-field values, work-items export
- `delivery`: delivery router, plan artifacts, plans wiki, run tasks,
  agent capture, harness sessions, AI catalog
- `client-portal`: client grants, attachment links
- `project-finance`: finance router
- `time-tracking`: time router, time-entries export
- `reports` + `custom-data`: custom-module report routes (composed)
- `custom-data`: custom modules router
- `calendar`, `automation`, `integrations`, `documentation`, `cycles`,
  `milestones`: owning routers (integrations also covers external
  work items via session guards and the webhook replay route)

Intentionally outside module gating:

- Composed surfaces with no single owning module: home dashboard,
  dashboard widgets, followers (project/issue subjects). Internal-only
  at the service tier; the app tier gates per composition.
- Cross-cutting settings stay permission-only (`settings.*`): the Modules
  surface itself, custom fields, layouts, workflows, dashboard, and the
  settings index. Module-owned settings destinations additionally require
  their parent module (automation, custom-data, milestones, projects,
  integrations, delivery); the matching service routes stay internal-only.
- Ops/infra without an organization parameter: tenant ensure/retrieve,
  webhook replay (`/internal`, org arrives in the body), guidance,
  identity backfill.
- Third-party planes with their own boundary: portal grants,
  integration scopes, capture scope, cron.

## Guard-first semantics

Module guards run before controllers. A request for an organization
with no workspace therefore fails at the guard with
`projects/identity-unavailable` (503), not the service
`projects/tenant-not-found` (404). Route tests pin this per family.

## Commercial materialization and bootstrap grants

`seedPlatformPlanModules` (`apps/api/src/seeds/plans.ts`) creates
`application_modules` rows from `PROJECTS_COMMERCIAL_MODULE_KEYS` and
grants each new module to `876-projects-free` exactly once, at row
creation. Reruns only synchronize registry identity (name/description)
and never write grants, so an operator grant removal is preserved.
Covered by `apps/api/src/seeds/plans.test.ts`.

Organization module state (`projects_organization_modules` +
`PROJECTS_MODULE_CATALOG`, all enabled by default; `projects` and
`issues` are foundational and cannot be disabled) intersects with
commercial entitlement in `resolveProjectsModules`. Module-state reads
return `entitled`, `organizationEnabled` (`isEnabled`), and `effective`
per module so Settings → Modules can show Not in plan separately from
Disabled; toggling organization state never manufactures entitlement. The legacy
`software` dual-read for `documentation` stays until the prepared
migration is verified across environments.

## MCP inheritance

MCP does not maintain a second module taxonomy. Module authority is
enforced at the Projects service boundary; MCP policy
(`MCP_TOOL_POLICY` + `withToolAuthorization`) remains an additional
tool/permission plane. A service 403 `projects/forbidden` surfaces
verbatim as a tool error with a single service call; a 503
`projects/identity-unavailable` keeps its availability failure code
across same-URL transport retries and never becomes a false
"not found". Automation exposes no MCP tools, so it has no MCP
surface to inherit through. Covered by
`apps/projects-mcp/src/module-boundary.test.ts`.

## Console discovery

Console merges the canonical registry with persisted rows. Registry
entries without a materialized row render as read-only Declared
capabilities: no plan inclusion, no rollout/position controls, no
entitlement; they disappear once a real row exists. Plan entitlement
pickers read persisted rows only. Registry-managed module identity
(key/name/description) is operator-read-only; rollout flags and
position stay operator-managed. Covered by the Console modules-manager
and entitlements tests.
