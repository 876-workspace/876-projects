# Chunk 05b — Route health and routing policy

Parent brief: `briefs/05-managed-delegation-and-routing.md` — implement **§A.3 and §A.4 only**.
Depends on: 05a.

Files you own: one additive Prisma migration + schema for `AgentRouteHealth`, `apps/api/src/modules/delivery/**` route-health service/routes, the agent configuration module (routing policy), `sdk/src/agent-configuration.ts` and route-health contracts/resources, `mcp/src/delegation-tools.ts` (routing tool schema only), a new MCP read tool `route_health_list` (description verbatim from `guidance/tools.md`), tests.
Not in this chunk: daemon, preflight, delegate tools.

Done when:

- `POST /delivery/route-health` upserts by `scopeKey`; `GET /delivery/route-health?active=1` returns active suspensions and routes restored in the last 24 h.
- `agentRoutingPolicySchema` has `profilesByRole`; `agent_routing_config`/`agent_routing_get` accept and return it.
- `route_health_list` is registered in the agent and orchestrator profiles.
- Tests for upsert, expiry/listing and the routing schema; MCP tool test.

Tests to run: touched API, SDK and MCP tests; MCP typecheck; delivery-db test if you add DB behaviour.
Report: `reports/05b-route-health-report.md`
