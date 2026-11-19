---
title: Projects authorization planes and module gating
summary: How app, session, service module, portal, integration, capture, cron, MCP capability, work-intent, and Console commercial planes compose.
layer: internals
kind: permissions
sources:
  - apps/api/src/http/module-access.ts
  - apps/api/src/http/session-auth.ts
  - apps/api/src/http/internal-auth.ts
  - apps/api/src/http/scoped-auth.ts
  - apps/api/src/http/routes.ts
  - apps/api/src/modules/module-state/module-state.service.ts
  - mcp/src/tool-policy.ts
  - mcp/src/module-boundary.test.ts
replaces:
  - /root/projects/876-projects/docs/projects/authorization-planes.md
---

# Projects authorization planes and module gating

876 Projects enforces access through independent planes so module enablement, role permissions, feature rollout flags, and agent capabilities never collapse into one another. Module keys are never derived from permission prefixes, and feature flags only subtract access.

## Authorization planes

| Plane | Mechanism | Owning code |
| --- | --- | --- |
| App module and permission | `requireAppAccess` (pages) and `requireApiAccess` (same-origin BFF routes) | `src/lib/auth/` |
| Session (mobile / direct bearer) | `requireSessionAccess` and `requireInternalKeyOrSession` | `apps/api/src/http/session-auth.ts` |
| Service module | `[requireInternalKey, requireModules(...)]` per route | `apps/api/src/http/module-access.ts` and route modules |
| Settings (mixed) | Cross-cutting settings check `settings.*` permissions; module-owned settings also require `requireAppAccess({ module })` | Web settings pages and nav bindings |
| Client Portal | `requirePortalAccess`, `resolvePortalApiAccess`, and `requirePortalGrant` | Portal pages, BFF, and `apps/api/src/modules/portal` |
| Integration client | `requireIntegrationClient` + `requireIntegrationScope(scope)` | `apps/api/src/modules/integration` |
| Capture scope | `requireCaptureWrite` (`projects.capture.write`) + `delivery` module | `apps/api/src/modules/agent-capture`, `harness-sessions` |
| Cron | `requireInternalKeyOrCron` | Internal scheduled obligation routes |
| MCP capability | `MCP_TOOL_POLICY` + `withToolAuthorization`; service modules enforced at the Projects API boundary | `mcp/src/tool-policy.ts`, `mcp/src/tool-authorization.ts` |
| Work intent | Durable native-session and Issue authorization events (grants, revocations, prohibitions, lifts) | `apps/api/src/modules/harness-sessions`, `mcp/src/work-authorization.ts` |
| Console commercial | Persisted `application_modules` rows as the plan-selectable entitlement plane | 876 Console apps plans and modules |

## Service module enforcement (`requireModules`)

`requireModules(...modules)` (`apps/api/src/http/module-access.ts`) runs before route controllers and resolves effective organization modules once per request (memoized in a `WeakMap<Request, ...>`):

1. **Operator-read bypass:** Requests identified by `isOperatorRead(req, res)` bypass module gating so platform operators can inspect workspaces cleanly.
2. **Entitlement + org state intersection:** Calls `resolveModuleEntitlements(organizationId)` and intersects with organization module overrides via `effectiveModules(organizationId, entitled)`.
3. **Guard-first error contract:** If entitlements or tenant state cannot be resolved (for example an organization with no workspace), `requireModules` returns **`503 projects/identity-unavailable`** before the controller runs rather than `404 projects/tenant-not-found`. If any required module is absent from `effective`, it returns **`403 projects/forbidden`**.

### Route-to-module mapping

- `projects`: Projects CRUD, members, Gantt, baselines, templates, layouts, discussions, activity, imports, workflow blueprints, task lists, capacity, module state.
- `issues`: Issues CRUD, relations, dependencies, comments, labels, captures, development links, custom-field values, work-item exports.
- `delivery`: Delivery runs, plan artifacts, plans, run tasks, agent capture, harness sessions, AI catalog (note: `delivery` + `documentation` composed on documentation-coupled delivery routes).
- `client-portal`: Client grants and attachment links.
- `project-finance`: Finance router.
- `time-tracking`: Time router and time-entry exports.
- `reports` + `custom-data` (composed): Custom-module report routes.
- `custom-data`: Custom modules router.
- `calendar`, `automation`, `integrations`, `documentation`, `cycles`, `goals`: Each guards its owning router (`integrations` also covers external work items and webhook replay).

### Intentionally outside module gating

- **Composed surfaces:** Home dashboard, dashboard widgets, and followers (project/issue subjects) remain internal-key gated at the service tier while the web app gates each composed section.
- **Cross-cutting settings:** Modules toggle page, custom fields, layouts, workflows, dashboard, and settings index enforce `settings.*` permissions only. Module-owned settings pages (`automation`, `custom-data`, `goals`, `projects`, `integrations`, `delivery`) also require their parent module.
- **Non-org operational routes:** Tenant ensure/retrieve, internal webhook replay (org in payload), guidance, and identity backfill.
- **Independent external planes:** Portal grants, integration scopes, capture scope, and cron routes.

## Organization module state and commercial seeding

- **Foundational modules:** Every module in `PROJECTS_MODULE_CATALOG` defaults to enabled (`enabledByDefault: true`), while `projects` and `issues` are non-optional (`optional: false`) and cannot be disabled.
- **Dual-read compatibility:** `module-state` preserves a historical `software` module disable override as a veto on `documentation` until all environments complete migration cleanup.
- **No self-manufactured entitlement:** Module-state reads return `entitled`, `organizationEnabled` (`isEnabled`), and `effective` separately so Settings distinguishes "Not in plan" from "Disabled". Toggling organization state never grants unentitled modules.
- **Bootstrap seeding:** Commercial seeding materializes `application_modules` rows from `PROJECTS_COMMERCIAL_MODULE_KEYS` and grants newly created rows to `876-projects-free` once at row creation; subsequent runs sync names and descriptions without re-adding operator-removed grants.
- **Console discovery:** Console merges the canonical registry with persisted rows; unmaterialized entries appear read-only ("Declared") without plan or rollout controls, while registry-managed identity stays read-only and rollout flags/positions remain operator-managed.

## MCP inheritance

MCP has **one unified tool surface** (`MCP_TOOL_POLICY` in `mcp/src/tool-policy.ts`) and maintains no second module taxonomy:

- Every MCP operation declares `access` (`read | write`), required `AgentCapability`, optional `roles` narrowing (for example restricting orchestrator-only operations), and either a resolved `resource` target or explicit `unscoped` reason for worker writes.
- Service module authorization happens strictly at the Projects API boundary. A service `403 projects/forbidden` returns verbatim on a single service call; a `503 projects/identity-unavailable` preserves its availability error code across same-URL transport retries instead of collapsing into "not found".

{% used-by targets=["overview:PROJ/projects-overview", "feature:PROJ/editions-feature-map"] %}
- Projects API route middleware (`apps/api/src/http/routes.ts`).
- Projects MCP authorization wrapper (`mcp/src/tool-authorization.ts`).
{% /used-by %}

{% source path="apps/api/src/http/module-access.ts" symbol="requireModules" role="enforcer" /%}
{% source path="apps/api/src/http/session-auth.ts" role="enforcer" /%}
{% source path="apps/api/src/http/routes.ts" symbol="buildRoutes" role="owner" /%}
{% source path="apps/api/src/modules/module-state/module-state.service.ts" role="owner" /%}
{% source path="mcp/src/tool-policy.ts" symbol="MCP_TOOL_POLICY" role="enforcer" /%}
{% decision id="ADR-026" status="accepted" summary="Independent module, permission, and rollout-flag slots with API-enforced module gates" /%}
