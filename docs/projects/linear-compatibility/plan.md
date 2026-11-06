# Linear compatibility and issue-management maturity

Status: proposed. Baseline: `origin/main` at `a7fe9043`, checked 2026-11-05.
Follows `docs/projects/work-graph-parity/plan.md` (PROJ-114, merged in #85).
Its binding decisions and engineering rules (sections 2 and 6) still apply.

## 1. Goal

Make 876 Projects a complete issue tracker that a Linear team can move to
without losing work, and that a Linear developer can script against.

1. **Issue-management maturity.** A team can triage, plan, run and review all
   its work in 876 with no other tool.
2. **Migration.** An admin imports a Linear workspace (issues, structure,
   relations, comments, history where available) and can then disconnect Linear.
3. **SDK compatibility.** A selected subset of `@linear/sdk` operations works
   against 876 through an opt-in compatibility endpoint. It is partial, versioned
   and documented, and never sold as a drop-in replacement.

Out of scope: T3 Code (fork or integration), replacing the Projects backend,
using Linear as storage, two-way sync, moving Projects back into the monorepo.

## 2. Facts that shape this plan

**Linear is not open source.** Its app, backend and sync engine are proprietary.
What is public is the GraphQL schema and the MIT-licensed SDK and tooling
(`github.com/linear/linear`). Those define the contract to match. They are not a
codebase to build on. Plane (AGPL, Django) is a reference only. We do not fork it.

**Much of the parity work is already done.** It shipped in the work-graph parity
initiative (#85):

| Area | Exists today |
|---|---|
| Work graph | Issue, sub-issues, `IssueRelation`, `IssueDependency`, `Label` and `EntityLabel`, `WorkflowState`, `Cycle`, `Goal` (the milestone equivalent), `IssueIdentifierAlias` |
| Coordination | `Initiative` with hierarchy and rollups, `StatusUpdate`, `ResourcePin`, `SavedView`, `Discussion` (Posts), `ActivityEvent`, `Notification` with `dedupeKey`, `Follower` |
| Code | `CodePullRequest`, checks, reviewers, magic words, development links, GitHub Issues import and sync |
| Imports | `ImportJob` with preview, row results and provider fetch cursors; mappers for Linear CSV, Jira, Asana, Trello, Zoho and the GitHub API |
| Platform | `@876/projects` SDK, MCP, `eight76` CLI, `WebhookEndpoint`, `IntegrationClient` |

**Gaps the code suggests.** Phase L0 confirms or rejects each one. None of them
is accepted until then.

| Probable gap | What the code shows |
|---|---|
| Team-scoped workflows | `WorkflowState` is keyed by `tenantId` only. Linear gives each Team its own workflow |
| Team cycles | `Cycle` is per tenant or Project, with no cadence, auto-create or rollover. Linear cycles belong to a Team and repeat |
| Triage | The word appears in about 30 files. Whether there is a per-Team triage queue with accept, decline and duplicate actions still needs checking |
| Reactions | None |
| Issue templates | None for Issues; `ProjectTemplate` exists |
| Customer requests | None (deferred in the earlier plan) |
| SLAs | None (deferred) |
| Label groups | Deferred in the earlier plan |
| Linear API import | Only CSV exists. Its column list is marked "unverified" in `mappers/linear-csv.ts`. No comments, attachments or history |
| GraphQL / SDK compatibility | None |
| Command menu and keyboard coverage | Some exists (`cmdk` in 5 files, many key handlers). How complete it is needs checking |

## 3. Decisions

- **One domain.** `apps/api` services stay the only owner of business rules. The
  Linear importer and the compatibility endpoint are adapters that call services,
  in the same way the Next.js app, MCP and CLI do. They never write to Prisma
  directly.
- **Native first.** `@876/projects` stays the main SDK. No native resource is
  renamed to copy Linear's names. Mapping happens only in the adapter.
- **Earlier mappings stand.** Linear Project Milestone maps to `Goal`. Linear
  Initiative maps to `Initiative`. A Linear agent session maps to `Execution`
  only when that is semantically correct. No parallel models.
- **Moving to Team scope is a migration, not a fork.** If L0 confirms that
  workflows and cycles need Team scope, add a nullable `teamId` and backfill.
  Do not create a second state or cycle table.
- **Each phase ships alone.** Issue-management work does not wait on the
  importer, and the importer does not wait on GraphQL.
- **Licensing.** SDK code reused from `linear/linear` keeps its MIT notice. Plane
  code is not copied without a provenance review. Do not imply that Linear
  endorses this ("Import from Linear", "supports selected Linear SDK operations").
  Imports run only on a token the workspace admin grants.

## 4. Phases

### L0. Audit and contracts (docs only, no product code)

Spend the tokens on facts. The output is reviewed before any code is written.

1. `docs/projects/linear-compatibility/feature-matrix.md`. One row per Linear
   capability, using current Linear docs with URL and date. Columns: 876 status
   (complete / partial / API only / UI shell / missing), code path as evidence,
   priority P0–P3, size, dependency, acceptance test. Extend the matrix in
   `work-graph-parity/plan.md` section 4 rather than repeating it.
2. `entity-mapping.md`. Linear entity to 876 entity: cardinality, what is lost,
   permissions, lifecycle. Required rows: Team, WorkflowState, Cycle, Issue,
   IssueRelation, Label and label group, Project, ProjectMilestone, Initiative,
   Comment, Attachment, Document, User, Reaction, Template, Customer and
   CustomerNeed.
3. `sdk-coverage.md`. Pin an `@linear/sdk` version. Mark each query, mutation and
   field supported / partial / unsupported, and give the v1 target set. Confirm
   how the SDK can be pointed at another host (API URL option or custom request
   function) and record the result.
4. Verify the Linear CSV column list against a real export, and remove the
   "unverified" note or correct it.
5. `initial-backlog.md`. The first 8–12 issues: file scope, tests, acceptance
   criteria, dependencies. Create them in 876 Projects under one parent issue.

**Gate:** the owner accepts the matrix and mapping. Nothing duplicates an
existing model. P0 gaps are named with evidence.

### L1. Issue-management maturity (the "proper issue tracker" bar)

The order comes from the L0 matrix. The likely order is below. Each slice is
complete end to end: API, SDK, UI, server authorization, events, tests, and
empty, loading and error states. A page shell does not count.

1. **Team workflows.** Workflow states per Team, with the category order kept.
   Moving an Issue to another Team maps its state. Backfill the existing
   tenant-wide states.
2. **Team cycles.** Cadence, auto-create, rollover of unfinished Issues on cycle
   end, cooldown, cycle progress and scope change. This builds on `Cycle`.
3. **Triage.** An inbox per Team. Accept, decline, mark duplicate, snooze.
   Default assignee and routing rules through the existing `AutomationRule`.
4. **Issue templates** per Team: default fields, sub-issues, description.
5. **Collaboration details.** Reactions on comments and updates. Subscribe and
   unsubscribe controls. Notification preferences.
6. **Fast interaction.** One command menu for all actions, keyboard shortcuts
   for every common action (shown in a shortcut help sheet), bulk edit,
   optimistic updates. Measure list and filter latency first, then set targets.
7. **Label groups** (mutually exclusive groups of labels).

**Gate:** we run 876 Projects' own work (PROJ) with only 876 for a full cycle,
and record the friction points.

### L2. Linear importer v2

This uses the existing `ImportJob` and `ImportJobRow`, the preview flow and the
fetch-cursor pattern that `github-import-provider.ts` already proves.

1. **Harden CSV.** Verified columns, dry-run preview of unmatched Teams, states
   and people, idempotent re-upload, an honest list of what CSV cannot carry.
2. **API provider.** `linear-import-provider.ts`, modelled on the GitHub
   provider. A read-only admin token (OAuth or personal API key), stored
   encrypted on the server and never sent to the browser. Paginated reads with
   checkpoints. Respect `Retry-After` and query-complexity limits.
3. **Two-pass write through services.** First Teams, states, labels, people,
   Projects, Goals, Initiatives and Issues. Then relations, parents, comments
   and attachments. Original Linear keys go into `IssueIdentifierAlias`, so old
   `ENG-123` references still resolve.
4. **People.** Match to existing Core identities, map them by hand, or keep them
   as inactive historical attribution. Never impersonate. Imported comments show
   that they were imported.
5. **Privacy.** Private-Team content gets equal or stricter access in 876.
   An access regression blocks the import.
6. **Reconciliation report.** Counts per type for source and target, plus what
   was skipped, failed or unsupported, and why. Optional one-way catch-up before
   cutover. Never overwrite records edited in 876.

**Gate:** a test workspace with two or more Teams, a private Team, comments,
attachments, relations and a long history imports cleanly, re-runs without
duplicates, and works after the token is revoked.

### L3. Linear SDK / GraphQL compatibility (opt-in, partial)

1. `/compat/linear/v1/graphql`, behind a module toggle. Authenticated with
   876-issued scoped tokens. Each resolver calls a service. Query depth,
   complexity and rate limits apply.
2. v1 operations: `viewer`, `teams`, `users`, `issues` / `issue` (list with
   basic filters, get, create, update), `projects`, `cycles`, `workflowStates`,
   `issueLabels`, and `comments` (list, create). Linear-style cursor connections
   and `pageInfo`. An unsupported field or operation returns a documented
   GraphQL error, never a fake success.
3. Contract tests: a fixture app imports the pinned `@linear/sdk`, points it at
   a local 876, and runs the v1 operations. Also tests for tenant isolation,
   authorization failure, unknown IDs and invalid enums. Writes must show up in
   native `@876/projects` reads.
4. A migration guide with two paths: keep `@linear/sdk` pointed at 876, or move
   to `@876/projects` (with a mapping table).
5. Later, if there is demand: Linear-shaped webhook payloads on
   `WebhookEndpoint`.

**Gate:** the pinned SDK fixture lists, creates, updates and reads Issues and
Projects with no change to native models and no weaker authorization.

### L4. Wider parity (as the matrix says)

Customer requests, SLAs, insights and reporting, Project templates for Teams,
documents next to Progressive Docs, audit log, data export. Linear's agent
features go into the matrix for review each quarter, without copying their
runtime. Each one gets its own issue, with no mega-tasks.

## 5. Parallel track: Progressive Docs for the 876 ecosystem

The owner wants 876 Projects to explain the wider 876 ecosystem, starting with
invoicing. This needs its own short plan and does not block L0–L3. It starts
with one test: point Progressive Docs at the invoicing app and record which
questions it cannot answer.

## 6. Delivery

- One parent issue in PROJ, with one child issue per L0 artifact and per slice.
- Workers run on cheaper models in parallel worktrees, with no overlapping file
  sets and about three at a time on this host. Workers edit and report. The
  orchestrator reviews the diff and commits. The worker rules from
  `work-graph-parity/specs/worker-rules.md` still apply.
- Migrations are additive and tested only on the isolated local Postgres. Pushes,
  deploys and production data need the owner's separate approval.

## 7. Differences from the proposed external plan

- It assumed the parity foundations were still to be built. Most of them
  shipped in #85, so L0 extends the existing matrix and L1 targets the gaps
  that remain.
- It put the importer ahead of issue-management maturity. Here L1 and L2 can
  run in parallel. The owner's first need is a proper issue tracker.
- It proposed new `ExternalConnection` and `ImportMapping` tables. Here we
  extend `ImportJob`, `ImportJobRow` and `IssueIdentifierAlias` first. A new
  table is added only if L0 shows these cannot hold what is needed.
- It referred to `src/server`. The API lives in `apps/api/src`.
