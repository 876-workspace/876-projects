# Phase 05b report — Route health, routing policy, and route_health_list

Status: complete
Worker: Antigravity / Gemini 3.1 Pro / high
Started: 2026-11-08T22:55:29Z Ended: 2026-11-08T23:16:30Z

## Summary

Phase 05b implements §A.3 (Route health) and §A.4 (Routing policy) of the managed delegation and routing specification. We added the `AgentRouteHealth` (`projects_agent_route_health`) Prisma model and additive migration with unique `@@unique([tenantId, scopeKey])` constraint (`"<harnessKey>|<account or *>|<model or *>"`), API endpoints `POST /delivery/route-health` (upsert by `scopeKey` with secret redaction and 300-character detail cap reusing `sanitizeActivityText`) and `GET /delivery/route-health?active=1` (returning active suspensions with future or null `resetAt` and healthy routes restored in the last 24 hours, optionally filtered by `harness`), and SDK resource methods `client.delivery.routeHealth.{upsert, list}`. We extended `agentRoutingPolicySchema` with `profilesByRole` (`Record<role, string[]>`, max 20 names per role) and wired it into `agent_routing_config` and `agent_routing_get`. Finally, we registered the `route_health_list` MCP tool in the `agent` and `orchestrator` profiles using the verbatim description from `plans/agent-delegation/guidance/tools.md`.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/route-health.ts` | Added route health contracts, schemas, `buildRouteHealthScopeKey`, `parseRouteHealthScopeKey`, and `sanitizeRouteHealthDetail` (reusing `sanitizeActivityText`) |
| `sdk/src/route-health.test.ts` | Unit tests for `scopeKey` formatting/parsing, detail secret redaction & 300-char truncation, `profilesByRole` schema validation, and `client.delivery.routeHealth` |
| `sdk/src/delegations.ts` | Re-exported `./route-health.js` so `@876/projects`, `@876/projects/contracts`, `@876/projects/types`, and `@876/projects/delegations` expose route-health contracts |
| `sdk/package.json` | Added `./route-health` subpath export |
| `sdk/src/agent-configuration.ts` | Added `profilesByRole` (`Record<role, string[]>`, max 20 names per role, default `{}`) to `agentRoutingPolicySchema` and exported `AgentRoutingPolicyInput` |
| `sdk/src/resources/agent-configuration.ts` | Updated `updateRouting` input type to `AgentRoutingPolicyInput` |
| `sdk/src/resources/delivery.ts` | Added `client.delivery.routeHealth.{upsert, list}` |
| `apps/api/src/platform/ids.ts` | Added `agentRouteHealth: 'arth_'` entity prefix |
| `apps/api/prisma/schema/delivery.prisma` | Added `model AgentRouteHealth` (`@@map("projects_agent_route_health")`, `@@unique([tenantId, scopeKey])`) and relation on `Execution` |
| `apps/api/prisma/schema/tenant.prisma` | Added `agentRouteHealth AgentRouteHealth[]` relation on `Tenant` |
| `apps/api/prisma/migrations/20261108130000_agent_route_health/migration.sql` | Additive SQL migration creating `projects_agent_route_health`, check constraints, unique/lookup indexes, and foreign keys |
| `apps/api/src/modules/agent-configuration/agent-routing.service.ts` | Updated `updateRouting` to parse with `agentRoutingPolicySchema` and persist `profilesByRole` |
| `apps/api/src/modules/agent-configuration/agent-routing.service.test.ts` | Added tests for `profilesByRole` persistence and >20 profile cap validation |
| `apps/api/src/modules/delivery/delivery.repository.ts` | Added `AgentRouteHealthRow`, `upsertRouteHealth`, and `listRouteHealth` |
| `apps/api/src/modules/delivery/delivery.schemas.ts` | Re-exported `upsertRouteHealthBodySchema` and `listRouteHealthQueryParamsSchema` from `@876/projects/contracts` |
| `apps/api/src/modules/delivery/delivery.route-health-service.ts` | Implemented `serializeRouteHealth`, `upsertRouteHealth`, and `listRouteHealth` |
| `apps/api/src/modules/delivery/delivery.controller.ts` | Added `upsertRouteHealth` and `listRouteHealth` HTTP handlers |
| `apps/api/src/modules/delivery/delivery.routes.ts` | Mounted `GET /delivery/route-health` and `POST /delivery/route-health` |
| `apps/api/src/modules/delivery/delivery.worker-authorization.ts` | Authorized `GET /delivery/route-health` (`projects.read`) and `POST /delivery/route-health` (`execution.self.write`) for scoped delegation tokens |
| `apps/api/src/modules/delivery/index.ts` | Re-exported `delivery.route-health-service.js` |
| `apps/api/src/modules/delivery/__tests__/delivery.route-health.test.ts` | Unit and HTTP route tests for `upsertRouteHealth`, `listRouteHealth`, secret redaction, and status/query handling |
| `apps/api/src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts` | Added scoped worker token authorization tests for `GET` and `POST /delivery/route-health` |
| `apps/api/src/modules/delivery/__tests__/delivery.managed-delegations.integration.test.ts` | Added Postgres integration tests for route-health upsert by `scopeKey`, active suspension filtering, 24h restored route filtering, and `harness` filtering |
| `mcp/src/delegation-tools.ts` | Added `profilesByRole` to `agent_routing_config` and registered `route_health_list` with verbatim description from `plans/agent-delegation/guidance/tools.md` |
| `mcp/src/tool-policy.ts` | Added `route_health_list: read('projects.read', ['agent', 'orchestrator'])` |
| `mcp/src/delegation-tools.test.ts` | Added tests for `route_health_list` registration, verbatim description, and `profilesByRole` forwarding on `agent_routing_config` |

## Contracts added or changed

- `POST /v1/organizations/:organizationId/delivery/route-health`: Upserts an `AgentRouteHealth` record by `(tenantId, scopeKey)` where `scopeKey = "<harnessKey>|<account or *>|<model or *>"`, sanitizing `detail` via `sanitizeRouteHealthDetail` (max 300 chars, secrets redacted).
- `GET /v1/organizations/:organizationId/delivery/route-health`: Lists route health records in a standard list envelope; `active=1` (default `true`) returns `status = 'suspended'` with `resetAt IS NULL OR resetAt > now` plus `status = 'healthy'` with `observedAt >= now - 86400`, optionally filtered by `harness`.
- `agentRoutingPolicySchema`: Added `profilesByRole: z.record(z.string().min(1).max(100), z.array(z.string().min(1).max(100)).max(20)).default({})`.
- SDK `client.delivery.routeHealth`: `upsert(orgId, input)` and `list(orgId, query)`.
- MCP tool `route_health_list`: Registered in `agent` and `orchestrator` profiles (`projects.read` capability), calling `client.delivery.routeHealth.list(orgId, { active: true, harness })`.

## Decisions taken during implementation

- Reused `sanitizeActivityText(detail, 300)` from `sdk/src/agent-activity.ts` inside `sanitizeRouteHealthDetail` so secret redaction and whitespace/length normalization share a single implementation across the SDK and API.
- Defined `profilesByRole` in `agentRoutingPolicySchema` using `z.record(z.string().min(1).max(100), z.array(z.string().min(1).max(100)).max(20)).default({})` (matching `modelsByHarness` in the same file) because Zod 4's `z.record(z.enum(...), ...)` requires every enum key to be present, whereas callers pass partial role maps (e.g., `{ implementer: ['fast', 'deep'] }`).
- When `upsertRouteHealth` transitions a route to `status: 'healthy'` without an explicit `reason` or `detail`, it clears `resetAt` to `null` and preserves the prior `reason` and `detail` on update so operators and agents can see what suspension reason was restored in the last 24 hours.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/route-health.test.ts src/delegations.test.ts` | 2 test files passed, 11 tests passed | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/agent-configuration/agent-routing.service.test.ts src/modules/agent-configuration/agent-configuration.routes.test.ts` | 2 test files passed, 5 tests passed | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.route-health.test.ts src/modules/delivery/__tests__/delivery.worker-session-authorization.test.ts` | 2 test files passed, 30 tests passed | Observed |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.delivery-db.config.ts src/modules/delivery/__tests__/delivery.managed-delegations.integration.test.ts` | 1 test file passed, 6 tests passed | Observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/delegation-tools.test.ts` | 1 test file passed, 6 tests passed | Observed |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Exited 0 with no errors | Observed |
| `pnpm exec prettier --write <changed files>` | All 23 files formatted cleanly | Observed |
| `pnpm exec eslint <changed files>` | 0 errors (11 pre-existing warnings in unrelated code) | Observed |
| TypeScript check (`tsc --noEmit`) for web root, `apps/api`, `sdk` | Types not checked on this host (per shared rules §4 memory constraints) | Could not run here |

## Out-of-scope edits

none

## Not done / remaining work

none (Chunk 05b is complete; ready for Chunk 05c preflight, classifiers, and profile catalog).

## Notes for later phases

- `buildRouteHealthScopeKey`, `parseRouteHealthScopeKey`, and `sanitizeRouteHealthDetail` are exported from `@876/projects/route-health` (as well as `@876/projects/contracts` and `@876/projects`) for Chunk 05c/05d preflight and daemon classifiers.
- `client.delivery.routeHealth.upsert` and `client.delivery.routeHealth.list` are ready for the daemon supervisor in Chunk 05d.

## Orchestrator review

Verdict: **accepted with fixes** (2026-11-08; orchestrator review, Claude quota exhausted).
Fixes:
- Removed input aliases (D17): upsert body accepted `harnessKey`, `harness` or `scopeKey`; query accepted `harness` or `harnessKey`. Now body takes `harnessKey` + `account?` + `model?` (scope key is always derived), query takes `harness`. Removed `parseRouteHealthScopeKey` (only the alias path used it) and the `routeHealthSchema`/`RouteHealth`/`routeHealthListSchema`/`RouteHealthList` alias exports; dropped a duplicate service-side `reason` check the schema already enforces.
- Route-health contracts are exported from the SDK barrels directly, not re-exported through `delegations.ts`.
- MCP: `route_health_list` added to the server registration/count tests (204 tools; agent profile 32). Pre-existing Phase 03 drift fixed: `brief_context` records an attempt, so its policy entry is `access: 'write'` (capability stays `run.read`, resource `Brief`) and the annotation test asserts write/idempotent.
Checks (observed): SDK route-health + delegations 11/11; API agent-configuration + delivery unit tests 52/52; delivery-db integration 6/6; MCP full suite 655/655; MCP `tsc --noEmit` exit 0. API/SDK types not checked (host limit).
