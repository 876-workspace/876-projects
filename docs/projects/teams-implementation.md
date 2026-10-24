# Teams implementation status

Updated: 2026-10-24. This change implements the expansion foundation and the Open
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
- Feature-gated Team authorization on the Issues API list/count and individual
  Issue routes. Readable Team filtering happens in the database before
  pagination and counting; inaccessible Issues return the same not-found result.
- Feature-gated Docs API authorization checks every Team attached to the
  Project before allowing any Docs route, including search and AI context
  retrieval. If the caller cannot read any attached Team, the Project Docs
  container returns the same not-found result. Team ownership required rollout
  also denies legacy Projects without a Team association.
- Team authorization filtering on work, health, time, budget-variance and
  workload report Issue rows and Issue-linked time entries. Report CSV exports
  use the same filtered results. Project report rows and explicit Project
  lookups are limited to Projects with at least one readable Team Issue, so
  hidden-only Projects do not leak through names, health, budget or billing
  summaries. The Projects app resolves and attests the actor Membership for its
  report service calls; unresolved actors fail closed. Other content surfaces
  still need their own privacy audit.
- The app's server-side Projects client now attaches the Core-resolved actor
  Membership to service requests, replacing any caller-supplied actor. If no
  Membership resolves, an unverified actor header is removed and Team policy
  fails closed at the API.
- Organization-flag-gated Open Team API: list, retrieve, create, update, retire,
  restore, membership/role operations, join/leave, ownerless administrative
  metadata and explicit audited ownership claims.
- Transactional provenance and final-owner protection, concurrent creation-limit
  enforcement and Core Membership/application-access resolution.
- Typed Teams resources in both the Projects service and native-session clients,
  including actor attestation, membership operations and recovery.
- Initial Projects Settings Teams screen with Open Team listing and creation,
  guarded by the signed-in user's Projects permission and a Core Membership
  resolved server-side.
- Team member management screen for direct member add/remove/role changes,
  with Core organization names and owner-only mutation controls. The server
  proxy resolves the actor Membership from Core and the API remains authoritative.
- Project-Team association API for attaching, listing, changing lead/contributor
  roles and removing contributor Teams. Project locks serialize lead changes;
  the lead Team cannot be removed or demoted. A contributor cannot be the first
  association. Project detail now displays and manages Teams through authenticated
  app proxies, and lead transfers require confirmation.
- New Project creation can select an active visible Lead Team in both the basic
  and layout-driven forms. The API accepts `leadTeamId`; when supplied, it
  validates that the Team is active, Open and in the same Tenant, then creates
  the Project and lead association in one database transaction. Invalid Team
  references leave no Project behind. Legacy callers may still omit the field
  during the migration bridge.
- Issue creation accepts an attached Team, otherwise infers the Project's lead
  Team. Team-backed Issues allocate identifiers from the Team counter in the
  Issue transaction, return `teamId`, and can be filtered by `team` or
  `team_id`. Projects without a lead-Team association retain the legacy Project
  counter during migration. Identifier retrieval now checks canonical IDs and
  alias rows; existing canonical identifiers are unchanged. New Issue UI exposes
  an optional owning-Team selector for visible Teams. Issue edits can move work
  to another active Open Team on the same Project, preserve its identifier,
  emit `issue.team_changed`, and block Issues with parents or children until
  subtree moves exist. Team-specific workflow, Cycle, label, assignee, Triage
  and private-access move semantics remain pending.
- Persisted additive Core Group bindings, paginated snapshot reads, membership
  provenance reconciliation, explicit unbind preview/conversion, sync failure
  tracking, typed SDK methods, and a Team settings Group binding panel with
  manual sync and unbind preview. Core snapshot failures do not delete sources.
  Scheduled hourly reconciliation and snapshot fan-out are implemented;
  durable Core membership event consumption is not.
- Core SDK Membership-type and resource-entitlement read contracts. Missing
  contracts fail closed; no local identity, IAM Group or subscription store exists.
- Team hierarchy preview and parent-change API, gated by the organization flag,
  `teams.manage-hierarchy`, and Core depth entitlement. A versioned preview must
  precede mutation. The transaction serializes Team membership changes by Tenant,
  checks cycles/depth/private-parent policy, moves the parent link and updates
  membership-source provenance for the entire affected subtree. Non-guest child
  members receive required parent membership sources; guests are exempt. Removing
  a child membership releases only that child's requirement. Parent owners act as
  derived child owners unless a child opts out with `fully_private`. Settings now
  offers the preview/apply flow. Team-level Workflow/Cycle inheritance conflicts
  are not actionable until those configuration models exist.
- Pure Group synchronization/unbind planners and policy/migration regression tests.

## Current blockers

The Projects API has a local database URL, but no Core API URL or service
credential is configured in this workspace. A live identity audit has not run;
production row counts and resolvability are unknown. This is the plan's hard
blocker for historical identity backfill, rather than permission to guess
values. The commands below produce reviewable reports when run in a configured
environment. Neither provides an apply operation.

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
`teams.create`; ownerless recovery requires
`teams.claim-ownership`. Team owners manage their Teams without an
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

Project Member compatibility dual writes and identity-audited legacy conversion; Core AppAssignment convenience actions from the Projects People surface; audited backfill application; external alias import and production counter migration; complete deterministic Issue move
matrix and Triage;
all content-surface audit adapters; Closed/Private enforcement and cross-interface
leakage sentinels; notifications/outbox delivery and operational metrics;
workflow profiles, Team Cycles/estimates/labels/templates/automation; hierarchy
configuration inheritance for
future Workflow/Cycle models;
Team-aware MCP/agent provisioning/integrations; Teamspace page discovery and
navigation rendering;
full Teamspace lifecycle controls beyond basic creation and archival; and full
People actions, including Core AppAssignment changes.

Projectless Issues and contract cleanup remain later deployments. Existing
Project membership, numbering, required Issue Project relationships and Docs
ownership remain authoritative. No production migration or deployment was run.

## Verification result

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

The 2026-10-24 app follow-up adds the Teams Settings list/create screen, direct
Team member management, Group binding UI, Project-Team controls, and Team
selectors when creating and editing Issues. Team-backed Issue allocation uses the Team key,
persists canonical identifiers in the alias table and reads Team counter/key
under a conditional active-Team update. Focused checks passed: 23 Team route,
Core snapshot and entitlement tests; 144 Issue tests; five
Project detail/proxy tests; 40 app Issue and Project route/form tests; and 32
SDK Issue/type tests. The isolated PostgreSQL test passed, including Project
lead invariants, Team attachment validation and concurrent Team counter allocation. App and API typechecks passed;
the API typecheck required a 4 GB Node heap on the final run. No live Core
integration or historical identity audit was run.

The latest verification also applied the Group binding and Issue event metadata
migrations over the legacy fixture. It exercised additive Group sync over an
existing direct membership, direct-source removal, unbind preview and conversion
to direct access, and passed against disposable PostgreSQL 16. Issue move events
now persist the documented before/after snapshot as JSON metadata. The live Core
identity audit and all later rollout phases listed above remain outstanding.
New Project lead-Team selection was also verified with 17 Projects service tests,
four layout form tests and a disposable PostgreSQL case that confirms the
Project and lead association are created together.
The hierarchy planner's three tests and Core catalog/module tests (36 tests)
passed, as did the Projects package typecheck and focused lint run.
Hierarchy API route tests (21), SDK resource tests, API/app typechecks and the
PostgreSQL integration case passed. The database case verifies stale-safe preview
application, descendant membership provenance, guest exemption,
parent-membership removal protection, derived parent ownership, and filtering
of child Teams under private ancestry before listing. Private-Team rollout
remains gated separately.

The 2026-10-24 Docs Teamspaces foundation adds tenant-scoped Teamspace,
membership/provenance, Team/Group binding, and page-navigation association
tables. The initial API supports list/create/read/update/archive and direct
membership; the Settings page supports list/create. Open Teamspaces are
discoverable to eligible Projects members, while closed/private navigation is
limited to explicit Teamspace members. Default membership is sourced
independently and removing it preserves other sources. Private Teamspace creation
checks the shared Core entitlement. Teamspace membership is only a navigation
projection: it does not grant DocsPage access, which remains derived from the
Project and Team. The focused Teamspace policy tests, entitlement tests, Prisma
validation and API typecheck passed. Group synchronization, Team bindings, page
link management, full Teamspace settings and a live Core entitlement call remain
outstanding.

The follow-up Teamspaces binding slice adds APIs and typed SDK operations for
additive Core Group and Projects Team bindings, manual reconciliation, and
unbinding. Each binding contributes its own membership provenance source;
removing a binding deletes only that source and leaves access from other
sources intact. Group snapshots are fully read before applying changes, so a
Core read failure does not prune current navigation members. Default Teamspace
provisioning explicitly excludes guests, while explicit direct or binding-based
access continues to honor `allowGuests`. The shared navigation policy now gates
list and retrieve consistently. API and SDK typechecks passed, focused
Teamspace policy tests passed, and the disposable PostgreSQL expansion test
passed. Scheduled reconciliation, binding management UI, page-link management,
and full People projection/actions remain open.

The Teamspace Settings follow-up adds detail pages for managing direct Members,
Projects Team links, and Core Group links. A server-side proxy applies the
`docs.maintain` permission and resolves the acting Core Membership before
forwarding each operation. Administrators can inspect Teamspace navigation
metadata even when they are not Teamspace members; this does not change page
read access. Removing direct access removes all direct provenance for the
selected Membership, and the UI only offers that action when direct provenance
exists. App and API typechecks passed after this change.

The Teamspace administration surface now includes a detail page with direct
member, Team-link, and Group-link controls, including manual synchronization
and source-aware removal. Its BFF proxy requires `docs.maintain` and derives the
actor Membership server-side. Failed Core snapshots update the binding health
fields without changing membership sources; unlinking removes sources before
deleting the binding so a failed mutation remains retryable. App/API typechecks,
the settings navigation tests, 30 Team route/entitlement tests, Teamspace policy
tests, Prisma validation, and the disposable PostgreSQL migration test passed.
At that point, recurring reconciliation and full edit/archive controls remained.
The later scheduled reconciliation now covers Core Group and Projects Team
bindings, with per-binding health, atomic provenance updates, and failure-safe
handling. Full edit/archive controls and broader privacy and People requirements
remain.

The Core-backed Users page now consumes a Projects People projection keyed by
Membership ID. It displays Projects assignment status, guest type, and the names
and roles of Teams visible to the acting administrator; Team rows pass through
the Team discoverability query, and the Core-only projection remains available
before Teams are enabled. The existing Core Users and AppAssignment endpoints
remain the authorities for invitations and Projects entitlement changes. The
list now filters by Projects access, guest type, organization role, Team, and
Core Membership status. Verification passed for 24 Team API route tests, 13
Users-list tests, and the app typecheck. Project collaborator projections and
actions are still not implemented, and Team membership actions still live in
Team settings rather than People.

Project Collaborators now have Membership-keyed API, SDK, app proxy, and Project
detail management for `lead`, `editor`, and `viewer`. Adds require an active Core
Membership with Projects assignment; the collaborator relationship grants Project
coordination only and does not create Team membership or expose Team-owned work.
The `lead` collaborator is synchronized with `Project.leadMembershipId`, and the
current lead cannot be demoted or removed. The People projection now includes
Project collaboration names and roles alongside Team memberships. The Project
serializer returns the canonical `leadMembershipId` separately from legacy
`leadUserId`, and the Project detail view resolves the canonical lead through Core
Membership data. Project-Team
association listing now reuses the shared Team access resolver, including private
parent and fully-private-child rules, so a visible Project does not reveal a
hidden Team association. API/app/SDK typechecks and focused tests passed. The
disposable PostgreSQL fixture verified collaborator creation, lead protection,
removal, and filtering a private child Team association while retaining it for a
member who can read that Team. Historical ProjectMember conversion and
compatibility dual writes remain gated on the identity audit.

The People profile now loads a Membership's Team memberships and the acting
user's manageable Teams. It supports adding that person to a Team and removing
only the direct membership source; Group and child-hierarchy sources are shown
and preserved independently. The API endpoint derives its list from discoverable
Teams and filters it through the Team-owner operation check. Core Membership
identity is resolved server-side for the actor. The full workspace typecheck
passed for SDK, app, MCP, and API (the API check used a 4 GB Node heap). People
profile actions for Core AppAssignment changes and historical compatibility
conversion remain open, as do the rollout items above.

Teamspace page navigation links now have list, link, and unlink API operations,
typed SDK methods, the authenticated `docs.maintain` app proxy, and controls in
Teamspace settings. Mutations accept only active Docs pages in the same Tenant,
and the API returns opaque page IDs without page content. The association is
navigation-only and does not change Docs page authorization. SDK, app, and API
typechecks passed after the change. Link selection currently uses a page ID;
page discovery and title display remain future UI work. Full Teamspace
edit/archive controls and wider privacy coverage remain outstanding.

Multi-Team numbering verification found and fixed a schema mismatch: the legacy
unique `(projectId, number)` constraint rejected independent Team counters when
two Teams in one Project allocated the same suffix. The new migration replaces
that constraint with a non-unique lookup index, preserving tenant-wide
identifier uniqueness and atomic Team counters. Prisma/API typechecking passed.
The disposable PostgreSQL expansion check passed after applying the migration
and inserted both a legacy Project Issue and a Team Issue with the same Project
and numeric suffix but distinct identifiers. The test PostgreSQL container was
stopped after the check. This removes one multi-Team allocator blocker; it does
not validate production counter backfill or complete the allocator rollout.

Core Group bindings now reconcile hourly through the authenticated internal cron
route. The worker reads membership snapshots once per organization/Group and
fans them out to bound Teams. It applies provenance-aware sync under each Team
lock; Core directory or Group snapshot failures update binding health and audit
events without deleting membership sources. The `projects_team_group_sync` flag
gates each organization. Three focused worker tests passed for fan-out, failure
safety, and flag-off behavior. API typecheck passed, and the disposable
PostgreSQL expansion check passed with system sync adding Group sources
alongside the existing direct source. This does not add durable event
consumption or Teamspace page discovery/navigation rendering.

Teamspace Group and Team bindings now also reconcile hourly through the internal
cron route. The worker batches Core directory and Group snapshots, reads Team
membership once per organization/Team, and applies each snapshot atomically
under a Teamspace lock. Per-binding health records success or failure; an
upstream read failure leaves membership sources unchanged. The database fixture
verifies adding/removing a Team-link source preserves independent default
membership, the worker tests cover fan-out/failure/flag-off behavior, and the
disposable PostgreSQL migration and expansion check passed. Teamspace page
discovery/navigation rendering, full edit/archive controls, and wider privacy
coverage remain outstanding. SDK and app typechecks passed; the app check used
a 4 GB heap after the default heap was exceeded.

Issue identifier aliases now cover all new Issues, including legacy Project-
owned Issues, and a data migration backfills canonical aliases for existing
Issues. Identifier retrieval resolves canonical IDs first and then uses the
alias table. The focused Issue suite passed (59 tests), and the disposable
PostgreSQL expansion check verified legacy canonical identifier backfill.
External alias import and production-scale counter migration remain.

Closed and Private Team modes are now represented in the Team API contract, but
the create/update services reject access-mode transitions until the matching
feature flag and shared access-enforcement flag are active. Private mode also
requires Core's `teams.private` entitlement. An unchanged existing Private Team
remains manageable after entitlement downgrade. The route tests cover feature
and entitlement gates; the PostgreSQL fixture verifies the service rejects a
Private transition before enforcement. The app/SDK/API typechecks passed, the
Team route suite passed (26 tests), and the disposable PostgreSQL expansion
check passed. Full Closed/Private data filtering across content surfaces and
leakage sentinels remain outstanding.

The Issues HTTP API now applies the shared Team policy when the access-
enforcement flag is active. It filters Team-owned Issue lists in SQL before
pagination and counts, authorizes Issue detail and nested Issue resources, and
checks create capability for explicitly Team-owned Issues plus edit/comment/
move capability on existing Team-owned Issues. Core identity
failure is fail-closed. Enabling Closed/Private Teams also requires the
`projects_issue_team_required` rollout flag so new Issues cannot fall back to a
hidden Project lead Team. Verification passed for API typechecking, targeted
lint, and 156 focused issue, route, query-scope, and session tests. Search,
notifications, MCP, AI retrieval, Docs backlinks, and other content surfaces
still need matching authorization adapters and leakage tests. Docs API access
is now gated by every Team attached to the Project, while links and content
generated by other modules still need their own filtering.

The report authorization follow-up scopes report Issues, linked time entries,
and Project summaries to readable Teams. The Projects app forwards a Core
resolved Membership attestation to the report service API and fails closed if
that identity cannot be resolved. Verification passed: 73 API report tests, 28
Projects app report route tests, 11 Projects SDK report tests, and API/app/SDK
typechecks. Browser report pages, including the Time CSV route, now forward the
resolved Membership through the Team-filtered Projects report API.
The latest follow-up passed 47 Projects app route/component tests and app
typechecking, in addition to the earlier API/SDK report checks.

Docs authorization and actor-attestation follow-up tests passed: three Docs
Team authorization cases, three Issue authorization cases and two server fetch
attestation cases. App and API typechecks are being rerun for this follow-up.
