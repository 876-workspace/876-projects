# Teams implementation status

Updated: 2026-10-23. This change implements the expansion foundation and the Open
Team API backend. It does not complete the consolidated rollout program.

## Implemented

- Expansion migration for Team, TeamMembership, TeamMembershipSource,
  ProjectTeam, ProjectCollaborator, nullable Issue Team/Membership references,
  identifier aliases and durable Team audit events.
- Composite tenant foreign keys, role/source checks, Group-owner prohibition,
  source uniqueness and at most one lead Team per Project.
- Read-only historical identity audit with schema inventory, classification,
  unresolved samples, Core User probing and explicit scope blockers.
- Read-only Project-to-Team migration plans, preserving identifiers/counters and
  reporting unresolved identities, ownerlessness, guests and counter exceptions.
- Shared authorization and audit-mode helpers, guest restrictions, explicit
  agent grants, Project-versus-Team access and narrow-only AI policy contracts.
- Organization-flag-gated Open Team API: list, retrieve, create, update, retire,
  restore, membership/role operations, join/leave, ownerless administrative
  metadata and explicit audited ownership claims.
- Transactional provenance and final-owner protection, concurrent creation-limit
  enforcement and Core Membership/application-access resolution.
- Typed Teams resources in both the Projects service and native-session clients,
  including actor attestation, membership operations and recovery.
- Core SDK Membership-type and resource-entitlement read contracts. Missing
  contracts fail closed; no local identity, IAM Group or subscription store exists.
- Pure Group synchronization/unbind planners and policy/migration regression tests.

## Current blockers

There is no configured Projects database in this workspace. A live identity
audit has not run; production row counts and resolvability are unknown. This is
the plan's hard blocker for historical identity backfill, rather than permission
to guess values. The commands below produce reviewable reports when run in a
configured environment. Neither provides an apply operation.

The Core service must expose the [recommended contracts](teams-core-contract.md).
The SDK changes do not create those upstream endpoints or migrate Core records.
The Open Team creation API remains blocked where those contracts are absent.

## Operate and verify

Apply the expansion with the normal reviewed migration process. It does not
backfill historical data, change an allocator or enforce new work permissions.
Enable `projects_teams_schema` for a selected organization through Core flags
only after the schema is deployed. Other feature keys are declared but have no
activation path in this stage. No rollout flags are enabled by this change.

From the repository root, in a configured environment:

```sh
pnpm --filter @876/projects-api teams:identity-audit --organization=org_example --output=/tmp/identity-report.json
pnpm --filter @876/projects-api teams:migration-plan --organization=org_example --output=/tmp/team-plan.json
```

Both commands use read-only repeatable-read database transactions, create new
owner-readable report files and exit with code 2 when blockers exist. An optional
`--principals=/path/inventory.json` identity-audit argument supplies explicitly
verified `syntheticPrincipals`, `automationPrincipals` and `knownUserIds` arrays.
Unknown principal prefixes are never guessed. Global references without a proven
Tenant path are listed as unscoped blockers requiring separate review. JSON
actor payloads are not mechanically rewritten by this field inventory.

The API root is `/v1/organizations/:organizationId/teams`. It accepts a verified
user session or scoped service credential. Service callers additionally attest
`x-actor-membership-id`; this is resolved against Core before authorization.
Session identity takes precedence over actor headers. Team creation requires
`projects.team.create`; ownerless recovery requires
`projects.team.claim_ownership`. Team owners manage their Teams without an
organization-admin bypass.

Unit/route verification:

```sh
pnpm --filter @876/projects exec vitest run src/teams/teams.test.ts
pnpm --filter @876/projects-api exec vitest run src/modules/teams/__tests__ src/platform/team-identity.test.ts
pnpm --filter @876/core exec vitest run src/platform/resources/app-resource-entitlements.test.ts
pnpm --filter @876/workspace test
```

The database check requires a disposable PostgreSQL instance bound to loopback
port 55468 with a `teams_test` bootstrap database. It creates and removes a new
isolated database for each run, refuses other targets, applies the checked-in
expansion SQL over a legacy fixture and checks actual transaction concurrency:

```sh
pnpm --filter @876/projects-api teams:test-db
```

## Remaining rollout work

People/settings UI and Core access actions; Project collaborator/Team APIs and
compatibility dual writes; audited backfill application; Team allocation and
alias lookup; deterministic Issue moves and Triage; all content-surface audit
adapters; Closed/Private enforcement and cross-interface leakage sentinels;
notifications/outbox delivery and operational metrics; multi-Team Project UI;
workflow profiles, Team Cycles/estimates/labels/templates/automation; persisted
Group bindings and reconciliation; hierarchy dry-runs and inherited ownership;
Team-aware MCP/agent provisioning/integrations; and Docs Teamspaces.

Projectless Issues and contract cleanup remain later deployments. Existing
Project membership, numbering, required Issue Project relationships and Docs
ownership remain authoritative. No production migration or deployment was run.

## Verification result

The PR branch was isolated from `main` and independently passed 106 focused
SDK/API/Core/Workspace tests, the Team database/concurrency check, all 120
migrations on a fresh isolated database, and the empty-database/upgrade/runtime
retention smoke checks. Hosted GitHub Actions could not start because of an
account billing/spending-limit restriction.

The broader-suite results below were collected on the pre-Teams working branch
at `727a643e`; they are historical validation evidence, not a claim that hosted
checks passed on this PR.

The full Projects SDK suite passed 1,311 tests. Final focused runs passed 57 SDK
tests, 40 API/policy/module-boundary tests and four Core contract tests. All five
Workspace tests passed. API, SDK, Workspace and migration-script TypeScript
checks passed, as did the scoped lint check and Prisma schema validation. The
isolated database test passed against the checked-in expansion SQL.

The broad API run passed 3,237 tests and skipped 243. It exposed a new module
boundary import that was corrected and verified in the final focused run; one
unrelated delivery-attribution assertion also fails on unchanged HEAD. The broad
Core run passed 1,740 tests with two failures reproduced on unchanged HEAD: an
auth-request expectation omits an AbortSignal, and the billing error-catalog
count expects 170 entries while the catalog contains 171. These baseline
failures were not changed to make the rollout checks appear green.
