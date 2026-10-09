# Projects API

The owning Express service for Projects data and Delivery provenance. Routes
and controllers adapt transport; services own policy; repositories alone own
database queries and transactions. Shared wire contracts live in
`@876/projects/contracts`.

## Delivery reports

`delivery.report-service.ts` owns report submission, finalization, supersession
and retry semantics. `delivery.report-repository.ts` serializes writes by
locking the tenant-scoped run and execution before assigning a report sequence.
Report writes and the latest-final compatibility projection share a transaction.
An identical source retry returns its existing report; changed content produces
a registered source-conflict error.

Final reports are immutable. Corrections create a new report referencing the
superseded report from the same execution. Final status and failed outcome can
coexist. Before an execution's first new report, legacy Markdown is preserved
as a first-class historical report so compatibility projection cannot erase it.
Unknown historical outcomes remain null.

Report-library queries select summaries and attribution without Markdown bodies,
apply filters server-side and use bounded cursor pagination. Submission date
filters are inclusive Unix seconds. HTTP/SDK/MCP operations are added after the
domain boundary; the service itself does not change execution status.

## Production deployment

Deploy to Vercel production from the repository root with:

```bash
pnpm --filter @876/projects-api deploy:prod
```

The command selects the `876-projects-api` Vercel project explicitly, runs from
the repository root, and uploads a tarball to stay under Vercel's 15,000-file
request limit. Running `vercel deploy` from this package directory makes Vercel
resolve the configured `apps/projects-api` root relative to the package and
fail to find it. The GitHub webhook retry worker runs daily while the project
uses Vercel Hobby; PROJ-352 tracks restoring its five-minute schedule after
the plan upgrade.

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
pnpm --filter @876/projects-api typecheck
pnpm --filter @876/projects-api test
pnpm --filter @876/projects-api lint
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
  pnpm --filter @876/projects-api exec prisma migrate deploy

pnpm --filter @876/projects-api test:delivery-db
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
See [architecture and setup](../../docs/architecture/projects-formal-github-issues.md)
for App installation registration, environment secrets, policy and API ownership.

Run `pnpm --filter @876/projects-api test:github-db` against the guarded isolated
loopback database for concurrency and atomicity coverage. For migrations set both
`PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` explicitly: migration
commands use the latter. Never rely on a runtime-only override to select a test DB.
