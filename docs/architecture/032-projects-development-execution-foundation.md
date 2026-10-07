# 032 — Projects development execution foundation

**Status:** implemented in `feature/projects-development-execution-foundation`,
2026-10-07. Database migrations are authored but await application in a
database-backed environment; the updated Projects API must be deployed before
production clients can use the new endpoints.

876 Projects is the system of record for harness-neutral software development
execution. The foundation generalizes the existing Delivery records while
preserving the current Delivery tables, route families, SDK resources, and MCP
clients as compatibility surfaces. It does not create a second task tracker or
a parallel execution history.

## Ownership and boundaries

`apps/projects-api` owns persistence, validation, provider-independent business
logic, and API routes. `packages/projects` owns request-only typed contracts
and clients. `apps/projects-mcp` exposes bounded agent operations; the Projects
app presents active work and run details through its existing API client
boundary. Other apps do not access Projects tables or providers directly.

Projects issues remain the durable work identity. Plans, briefs, reports,
verification checks, execution attribution, and development links are stored
against those issues and their runs. Agent sessions and executions describe
who or what performed work; they do not replace issue ownership.

## Record model

- An implementation run is the attempt to complete an issue. Existing run
  statuses and lifecycle transitions remain valid; generalized outcome and
  execution-pattern fields are additive.
- Implementation steps also represent run phases, with optional goals,
  completion criteria, kind, source reference, and lifecycle timestamps.
- Implementation tasks are issue-owned and distinct from project Task Lists.
  Run-specific attempts retain per-run task history. Native identity links
  remain available when a task disappears from an authoritative snapshot.
- A harness session groups activity from one native harness session. Agent
  executions link to it optionally, preserving older records and clients.
- The AI catalog records providers, models, harnesses, routes, and supported
  harness-route pairs. Catalog entries describe attribution vocabulary, not
  an assertion that an integration is available. Unknown model and harness
  identifiers remain recordable.
- Execution reports and artifacts keep compact summaries and metadata separate
  from large or sensitive transcript bodies. The foundation does not capture
  transcript bodies or send them to file storage.
- Development links associate issues or runs with branches, commits, pull
  requests, deployments, and repository snapshots without changing their
  ownership.

## Plans and compatibility

Implementation plans wrap revisioned Projects Wiki pages of kind
`implementation-plan`. Plan CRUD/history belongs to the Projects API and SDK;
MCP clients use those resources rather than writing Wiki bodies directly.
Project Task Lists remain planning collections and are not interpreted as
runtime harness todos.

Schema changes use additive migrations. New serialized fields are optional or
have compatibility defaults, existing object discriminators and enum values
remain stable, and established Delivery routes/resources continue to decode
legacy payloads. The code-backed AI catalog remains a compatibility projection
while callers move to the database-backed registry.

Native task synchronization is gated by the project's development policy.
External task identity includes the harness session, harness/provider identity,
native list, and external task identifier. Sync validates issue/run ownership,
uses native revisions to reject stale snapshots, and cancels omitted tasks only
when the caller explicitly marks a complete snapshot authoritative.

Routine MCP context is compact and summary-first. Full report or plan bodies
are fetched only through explicit detail operations. The active-work read model
is separate from the historical execution tree, so current status can be read
without expanding every report or task body.

## Rollout boundary

The five migrations under `apps/projects-api/prisma/migrations/` must be applied
before deploying API code that reads their schema. Production Projects must
then be deployed before MCP or app clients use the new routes. Until that
rollout, legacy Wiki storage accepts the existing plan kind and issue/run links
but rejects the new plan lifecycle metadata; local and API tests do not imply
that the production endpoints are already available.

The implementation does not add canonical software Docs, a semantic software
graph, technology-stack UI, transcript capture/viewing, a mobile companion,
remote harness control, or a broad Delivery UI redesign.

## Implementation references

- Projects API modules: `apps/projects-api/src/modules/delivery/`,
  `harness-sessions/`, `implementation-tasks/`, and `ai-catalog/`.
- Typed resources: `packages/projects/src/resources/delivery.ts`.
- MCP tools and protocol: `apps/projects-mcp/src/handlers.ts`,
  `tool-definitions.ts`, and `docs/projects/mcp-agent-guide.md`.
- Phase plans, reports, issue/run map, and execution attribution:
  `docs/delivery/2026-10-06-projects-development-execution-foundation/`.
