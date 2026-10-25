# Platform services and data boundaries

**Read when:** placing new data or changing a service ownership boundary.

**Skip when:** the task does not involve service ownership or data placement.

876 uses one identity across separate bounded contexts. This repository owns
Projects; Core identity and Billing service implementations remain upstream.

| Bucket                    | Owner                                                                                         | Access                                        |
| ------------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Identity/platform         | Core upstream: users, organizations, memberships, app assignments, roles, flags, entitlements | Account, Workspace, or Platform typed clients |
| Projects operational data | `apps/projects-api`: Projects, Issues, Goals, Cycles, Runs, Executions, RunTasks, Docs, Teams | `@876/projects` through host/MCP adapters     |
| Shared service data       | Billing money/commercial records; Time facts/approvals; Storage files                         | Each owner's bounded typed client             |

## Placement

1. Identity or shared platform governance belongs to Core. A local Tenant or
   Team row does not grant app access or duplicate an organization membership.
2. Projects-specific behavior belongs in `apps/projects-api`, with contracts
   in `packages/projects` and reusable presentation in `packages/projects-ui`.
   Pages, Next.js routes, and MCP tools do not own alternate domain logic.
3. Existing shared service capabilities stay with their owner. Do not create
   fallback invoice, ledger, time-entry, identity, or storage tables in Projects.

Core owns the chain of entitlement, assignment, role, grants, denies, and
permission catalog. Projects owns resource-level Team/Issue policy layered on
that base. Teams resource entitlements are read from Core and cannot be inferred
from plan names or rollout flags. See
[Teams contract](../../docs/projects/teams-core-contract.md).

## Cross-service contracts

- Store external identity and service references as opaque IDs. Never share
  databases, cross-database foreign keys, or SQL joins across bounded contexts.
- Resolve identity through the correct typed Account/Workspace/Platform client.
  The presence of shared packages here does not make Core persistence local.
- Projects Prisma access stays in its owning API repositories and services.
  A Next.js app-local datastore pattern is not permission to query Projects DB.
- Use explicit resource roots and caller-specific entrypoints; do not create
  an ecosystem aggregator or resource-level `.admin` namespace.
- Keep financial precision, transaction boundaries, and idempotency in Billing.
  Operational links to Billing remain opaque and do not establish paid access.

## Authority

Secret machine keys (`API_876_SECRET_KEY`) stay server-only. Privileged scope
must never reach a browser or a publishable credential. App route handlers
first authenticate the session and authorize the actor, then call the bounded
client with the appropriate credential. A credential identifies the service;
it does not replace end-user authorization.

Core validates its raw scoped key; other services verify audience-bound service
tokens and organization scope. Follow
[api-credentials.md](api-credentials.md) and [access-tiers.md](access-tiers.md).
Use per-app, per-environment keys; never borrow a key or expand to platform-wide
authority just to make a failing call succeed.

## Verification

Verify the owner, client contract, tenant/resource permissions, and live
upstream capability independently. Client code or a passing mock does not prove
Core/Billing has deployed the endpoint. Coordinate upstream changes explicitly;
do not silently implement their data model in Projects.
