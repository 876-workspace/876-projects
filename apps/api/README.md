# Projects API

The `@876/projects-api` package owns the API source, Prisma schema and migrations.
Root commands delegate to this package; package commands run from `apps/api`.
See the repository README.md for development commands.

# Projects API

The owning Express service for Projects data and Delivery provenance. Routes
and controllers adapt transport; services own policy; repositories alone own
database queries and transactions. Shared wire contracts live in
`@876/projects/contracts`.

Outbound Core, Storage, Billing, Work, and Time access belongs to the provider
registry. Web and MCP call the fixed Projects SDK operations documented in
Phase 4b; provider origins and
Time enablement are configured on this API, not its hosts.

## My Work

My Work is two reads. `GET /my-work` returns what Projects holds itself, such as
open assigned Issues and Goals, and waits for no other service.
`GET /my-work/schedule` returns personal upcoming events, due reminders and the
agenda, which come from Work. Personal events include invitations (except
declined) and events the user created; recurring events display their next or
ongoing occurrence. Canceled events are excluded. Due reminders use the same
reader as `/reminders/due`.

Event and reminder failures are returned in `sectionErrors.upcomingEvents` or
`sectionErrors.dueReminders` of the schedule with public code/message fields.
Consumers must show those failures in the corresponding section rather than
interpreting its empty array as no records, and must not show "no records" before
the schedule has answered. Work HTTP requests have a ten-second timeout. Local
development needs `WORK_API_URL` and the Projects service credential authorized
for Work. These reads do not dispatch notifications.

## Project identity and Live projection

`GET /delivery/issues/:issueRef/delivery-projection` independently presents
workflow state and durable delivery evidence. Completion recommendations require
successful Run results or merged PRs, no active Runs/open PRs, no unresolved
checks or semantic Tasks, and satisfied declared acceptance criteria. System
Tasks do not count toward progress. This endpoint never changes workflow state.

The shared attribution matcher operates on supplied merged-commit paths. The
service currently has no commit-path evidence source: it returns
`attributionStatus: unavailable`, which the UI and MCP explicitly display.
An empty candidate list in that state does not establish that attribution gaps
are absent. Commit ingestion remains a release gap for automatic gap detection.

Live delivery uses observed, unexpired execution leases for active counts and
keeps completion and idle/waiting history for five hours. Task progress and Run
Step stages are distinct. A completed Run inside an open Goal can be shown
as recently completed without marking the Goal complete. Expired terminal
work is not actionable attention; expired nonterminal work retains its durable
status without inferring success or failure from silence.

`20261013060000_project_identity` adds separate manual/detected identity and
metadata observation JSON plus a repository-relative root path. It fill-seeds
the explicit 876 Projects icon without overwriting a manual choice. No images
are stored or discovered. Identity selection/classification contracts are owned
by `@876/projects/project-identity`; API serializers normalize stored values.

`POST /projects/identity-backfill` is operator-only, capped at 100 rows, dry-run
by default and skips manual choices. Repeated detection with identical inputs
preserves timestamps. Software Entity signals are batched by Project.

Active Delivery adds bounded task previews (two current, two pending, one recent)
and separate work clocks/signal diagnostics. SQL excludes heartbeat events;
presence lease renewal cannot advance meaningful activity or current-work start.
Explicit Issue/Goal summaries are projected without description fallback.
Legacy projections omit additive fields until the separate B5 retirement gate.

## Harness presence

Native harness companions and child-process wrappers acquire an exclusive lease
through `POST /v1/organizations/:organizationId/delivery/harness-sessions/:sessionId/presence/start`
and renew through `/presence`. The active session, running execution and Run
must share a Project. A lease belongs to one execution and cannot be replaced
while fresh, except after that execution has definitively ended.

Lease SQL casts Unix-second and TTL parameters to bigint before subtraction;
untyped parameter arithmetic makes PostgreSQL reject lease creation with
SQLSTATE 42725. The isolated `test:delivery-db` suite covers the real claim and
renew queries, competing owners, expiration, tenant isolation and ended sessions.

Adapters record bounded diagnostic codes through `POST .../:sessionId/presence/failure`.
This internal-key route accepts `{ code }` from `presenceFailureCodeSchema` and
returns `{ recorded }`. It updates only `metadata.presenceFailure`; even if a
session ends concurrently, diagnostics cannot revive it, refresh activity, or
extend its lease. Read diagnostics through the normal harness-session GET.

## Delegation credential decision

Delegated workers should receive a short-lived, single-use claim, rather than
the worker token in the portable assignment. Store only a hash of that claim
and atomically consume it when exchanging it for the child-scoped token. The
exchange must preserve the specific authenticated parent's issue and capability
grant; the union of other live tokens for the same parent is not equivalent.
Claim storage and atomic consumption exist, but issuance and exchange are not
yet exposed. A claim must never be recorded in launch provenance or metadata.

## Delivery reports

`delivery.report-service.ts` owns report submission, finalization, supersession
and retry semantics. `delivery.report-repository.ts` serializes writes by
locking the tenant-scoped run and execution before assigning a report sequence.
Report writes and the latest-final compatibility projection share a transaction.
An identical source retry returns its existing report; changed content produces
a registered source-conflict error.

Final reports are immutable. Corrections create a new report referencing the
superseded report from the same execution. Final status and failed goal can
coexist. Before an execution's first new report, legacy Markdown is preserved
as a first-class historical report so compatibility projection cannot erase it.
Unknown historical goals remain null.

Report-library queries select summaries and attribution without Markdown bodies,
apply filters server-side and use bounded cursor pagination. Submission date
filters are inclusive Unix seconds. HTTP/SDK/MCP operations are added after the
domain boundary; the service itself does not change execution status.

## AI catalogue integrity

Observation reads and review actions derive the tenant from the enabled
organization. Nullable scope fields have separate non-null identity columns,
database checks and atomic unique upserts. Tenant deletion cascades private
observations and aliases. Global observations are never included in normal
tenant discovery.

Canonical models describe identity. Provider-model profiles persist native
runtime controls; harness-model profiles override them. Bootstrap merges use
central source priorities, serialize concurrent runs, and roll back catalogue
mutations on failure. Unverified seed assertions are not authoritative evidence.
Money is stored as Decimal(18,8), and pricing intervals cannot overlap.

An effective execution runtime snapshot may be refined while queued or running.
Runtime refinements and their Delivery events commit together; terminal raw
snapshots remain frozen. Reconciliation changes derived reporting projections
only. Runtime options preserve string, boolean and number values, and unknown
reasoning strings retain their raw values without fabricated canonical values.
sourceRef identity includes runtime intent; telemetry retries patch only supplied
usage fields and preserve independent reported and calculated costs.

## Production deployment

The API Vercel project builds from the repository root with
`pnpm build:api`. Its independent Express artifact is
`dist/server/index.js`, exported by root `server.js`. Set
`PROJECTS_DEPLOY_TARGET=api` on that Vercel project; root `vercel.ts` preserves
the API-only cron jobs. Configure the project settings in Vercel.

Vercel builds do not run database migrations or seeds. Run
`pnpm db:migrate:deploy` (and `pnpm db:seed:deployment` when AI catalog or
guidance seeds changed) as explicit release steps against the verified
deployment database before deploying the API. Deployment and production
migrations require separate orchestrator authorization.

## Verification

Execution lifecycle policy lives in `delivery.lifecycle.ts`. Granular status
updates require queued work to start before completion or failure; terminal
executions cannot restart. Identical status retries are permitted. Timestamp
automation only fills missing values and preserves previously recorded times.
Repository status comparisons prevent a stale writer from changing an execution
after another transition wins. Missing timestamps are also filled atomically.

The existing report convenience operation still implicitly starts queued work
when submitting a completed/failed report. It cannot revive a terminal execution.
Parent validation checks the full ancestry against tenant and run boundaries and
rejects self-parenting and cycles. Retries create new executions.

Run status follows proposed → planning → ready → implementing → verifying →
completed, with explicit block/resume and cancellation/failure paths. Terminal
runs are immutable. Completion evaluates every verification, criterion, active
execution, required final report and orchestrator blocker together. Delegated
runs, and mixed runs containing delegates, require an orchestrator's final
orchestration report. Completed/failed executions require final reports;
canceled/quota-exhausted/killed attempts may remain unreported.

Completion and evidence writes share a run lock; criteria writes share an issue
lock with completion's criterion snapshot. Responses expose typed `blockers`
through the standard error envelope without internal HTTP fields. Context uses
the same blocker resolver. Completion requires the run to be verifying.

Acceptance records the explicit human or same-run execution actor and timestamp,
and updates the linked brief transactionally. Repeated acceptance preserves the
original actor and time. Historical accepted rows stay unknown where attribution
is unavailable. The existing actor-less internal acceptance operation remains
compatible; new actor inputs are exposed in the API/SDK phase.

```bash
pnpm typecheck
pnpm test:api
pnpm lint:api
```

The regular suite mocks repositories and uses a closed-port database URL.
The real report database suite requires an isolated PostgreSQL instance on
loopback port 55438 with database `delivery_test`:

```bash
docker run --rm -d --name 876-delivery-report-test --memory=256m \
  --tmpfs /var/lib/postgresql/data:size=128m \
  -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=delivery_test \
  -p 127.0.0.1:55438:5432 postgres:17-alpine

PROJECTS_DIRECT_DATABASE_URL=postgresql://postgres@127.0.0.1:55438/delivery_test \
PROJECTS_DATABASE_URL=postgresql://postgres@127.0.0.1:55438/delivery_test \
  pnpm exec prisma migrate deploy

pnpm test:api:delivery-db
docker stop 876-delivery-report-test
```

The dedicated Vitest configuration rejects other database hosts, ports and
names. It verifies concurrent sequence assignment, identical submission retries,
legacy preservation, latest-final projection and tenant isolation against real
PostgreSQL, plus conflicting execution transitions and timestamp writes. The
test container and its data are disposable.

## Formal GitHub issue tracking

The `external-work-items` module owns selective GitHub publication, durable retry
reservations, external snapshots and signed inbound issue webhooks. Provider calls
remain in `src/providers/github-issues.ts`; credentials never reach the typed client.
See architecture and setup
for App installation registration, environment secrets, policy and API ownership.

Run `pnpm test:api:github-db` against the guarded isolated
loopback database for concurrency and atomicity coverage. For migrations set both
`PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` explicitly: migration
commands use the latter. Never rely on a runtime-only override to select a test DB.

Catalogue bootstrap performs one bounded exact reconciliation pass (200 private
observations). To continue administrative reconciliation beyond that page, run
`pnpm ai-catalog:reconcile --limit=200` and pass the
returned `nextCursor` as `--starting-after=<id>` on the next invocation until it
is null. The command uses database credentials, never a tenant-facing endpoint;
each page is transactional. Reconciliation updates derived execution categories
and preserves raw identifiers and runtime snapshots. It never makes fuzzy merges.

## Delegated execution and dispatch

Delegation preparation binds an Execution to its parent, RunTask, Brief and
Issue, and returns a short-lived, single-use claim. The runtime exchanges the
claim for a scoped credential; a parent can refresh that credential while the
child remains active. Children can request issue-specific access or a missing
capability within their existing resource scope. A parent may approve only
access within its own grant. Decisions update the existing credential and
remain visible in session status. An explicit `issue.transition` grant can
allow a worker to transition that issue beyond its normal progress states.

Runs own dispatch items and attempt history. Each orchestrator may hold one
supervisor lease, while all supervisors share the Run's concurrency limit.
Items retain their worktree, dependencies and ordered escalation policy;
completion requires a final completed execution report. Expired leases do not
authorize a replacement while the previous Execution remains active. The Run
delegation depth defaults to two and can be configured up to four by its root
orchestrator. An orchestrator cannot complete while its own queue has queued,
running, or blocked items; a blocked item can be requeued with extra retry
profiles after its blocker has been resolved.
Attempt history records available before-and-after Git revisions and a count
of the Execution's Verifications. These observations provide context and do
not replace a final report or establish completion by themselves.
An early blocked attempt with an explicit empty changed-path report, no
completed tasks or Verifications, and an unchanged recorded revision is
classified as failed for retry while preserving the worker's session outcome.

## Plan lineage

`POST /v1/organizations/:organizationId/projects/:projectId/plans/:successor/supersede`
accepts `predecessorIds`, `targetType` (project, issue, goal), `targetId`,
optional `reason`, and attributed user/execution IDs. It serializes Project plan
selection, validates scope, retains historical links, replaces the explicit
primary-plan association, and stores immutable lineage with declared provenance.
Issue targets also receive an Activity event. Recording does not start a Run.

`GET .../plans/:page/lineage` returns up to 100 lineage records. The typed client
exposes `plans.supersede` and `plans.lineage`. New relation roles are additive;
legacy links are never automatically promoted or superseded. Wiki summaries
derive `planStanding` per issue/project target. The partial unique index enforces
one explicit primary plan per target. Apply both lineage and relation migrations
before deploying read paths. `test:wiki-db` covers history, primary uniqueness,
scope validation, chains, and absence of execution/discussion side effects.
