# 032 — Projects development execution foundation

**Status:** implemented and corrected in PR #773, 2026-10-07. The migration
chain has been exercised on fresh and populated legacy PostgreSQL databases.
Migrations precede API deployment; clients follow the compatible API.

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
  Numbered attempts retain retries within each run as well as across runs.
  A failed terminal attempt is immutable; an explicit retry or a native
  terminal-to-active transition creates the next attempt. An optional attempt
  source reference makes explicit retry delivery idempotent. Native identity links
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

Schema changes use additive migrations. Stable output fields are present and
nullable or defaulted; create/update inputs can omit additive fields. Parsing
older output normalizes missing additive fields. Existing discriminators and enum values
remain stable, and established Delivery routes/resources continue to decode
legacy payloads. The code-backed AI catalog remains a compatibility projection
while callers move to the database-backed registry.

Native task synchronization is gated by the project's development policy.
External task identity includes the harness session, harness key,
native list, and external task identifier. Sync validates issue/run ownership,
uses native revisions to reject stale snapshots, and marks omitted links stale
only when the caller explicitly marks a complete snapshot authoritative.
Omission cancels the current run attempt only when no other active source owns
it. Canonical cancellation additionally requires a harness-owned task without
another active source or another active run attempt. Projects/manual tasks
remain under Projects ownership; native status updates apply to their attempts.
The physical sync column remains `provider` for migration compatibility;
Prisma and public contracts use `harnessKey`.

Canonical task status describes the issue's current overall outcome. Attempt
status describes one run's work and drives run counts and completion. Updating
canonical status without a run does not rewrite any attempt. Native sync
updates the canonical status only for harness-owned tasks. Failed attempts are
visible in attempt history even when a later attempt succeeds.

The run lock serializes attempts, native snapshots and completion. The session
lock also serializes the first snapshot, before a sync-state row exists.
Native task/identity inserts and attempt writes are batched; the bounded
200-task operation has an explicit 30-second transaction budget. Failure rolls
back the whole snapshot, including its revision marker.

Active-work and compact run counts use only the highest numbered attempt for
each task on that run. Issue-only tasks are excluded from run progress; issue
views retain canonical task status. Failed attempts are counted explicitly.

Native snapshot hashes include normalized nullable fields and effective task
positions. Supplied source revisions reject stale/conflicting snapshots. When
a harness supplies no revision, the session lock orders commits and the server
increments its revision for changed snapshots; identical retries keep the same
revision. Out-of-order source detection requires an external revision.

Issue plan reads choose active, then completed, then legacy-null pages. A run
with a pin reads its exact page/revision, including title, body, lifecycle,
summary and source reference captured on that revision. Legacy revisions lack
some snapshot metadata; summary/source fields remain unknown instead of borrowing a
later page's metadata. Legacy snapshot status uses the active compatibility default.
Unpinned legacy runs may read the current issue plan.
Run history returns its pinned snapshot; issue history exposes the current
page's revisions. Issue/run locks make current-plan selection, revision creation
and optional pinning one transaction. Repeating unchanged source/content does
not create another revision. Cross-issue pins are rejected.

Completion always rejects active executions, pending/failed recorded checks,
unresolved acceptance criteria, and existing nonterminal phases/attempts.
Canceled steps and canceled/skipped attempts are terminal. Light mode does not
require absent plan/task/report entities. Standard mode honors configured plan
and report requirements; strict mode requires a pinned plan and final reports.
Delegated runs retain their orchestration synthesis gate. Legacy projects
without a policy retain the original final-report requirement. A configured
required verification policy also requires at least one passing check.

Seed defaults remain standard, on-demand plan, disabled native sync,
delegated-only briefs/reports, recommended verification, ask-on-change docs
impact, summary child visibility, link-if-known repositories and transcripts
off. Native sync is explicit opt-in; standard mode does not enable it silently.
Recommended verification allows absent checks, never an explicitly failed
check. Docs impact is a harness guidance policy; the API does not interrupt a
user or claim to verify documentation content. Configured required docs/brief
policies guide the workflow; only persisted evidence can establish their result.

Routine MCP context is compact and summary-first. Full report or plan bodies
are fetched only through explicit detail operations. The active-work read model
is separate from the historical execution tree, so current status can be read
without expanding every report or task body.

## Rollout boundary

The five foundation migrations and the two correction migrations must be applied
before deploying API code that reads their schema. Production Projects must
then be deployed before MCP or app clients use the new routes. Until that
rollout, legacy Wiki storage accepts the existing plan kind and issue/run links
but rejects the new plan lifecycle metadata; local and API tests do not imply
that the production endpoints are already available. Old application code
continues against the migrated database through nullable/defaulted additions;
new application code requires the migrated schema. Never reverse this order.

## Identity, catalog and reference integrity

New routes use the existing operator/service `projects.platform.manage` tier
with route-local guards; they do not expose an unauthenticated identity-import
or user-facing impersonation route. MCP derives session user attribution from
trusted configuration, ignoring a caller's `userId`. Privileged operator
imports may record an external Core user ID. Core user IDs are logical
cross-service references, so Projects cannot enforce a local user FK.

Sessions validate project/repository existence within the tenant and, when
both are supplied, their project-repository link. A scoped session must match
the execution/run project. A project-neutral session may attach within its
tenant. Parent identities are immutable after creation and tenant validated;
self-parenting/cycles cannot be introduced through update. Unknown external
session identity is omitted, never invented.

| Reference                                 | Integrity and deletion                                                                                   |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Session project                           | Local FK, restrict deletion to preserve scoping; service checks tenant                                   |
| Session repository/parent                 | Local FK, set null on deletion; service checks tenant and association                                    |
| Task project/issue/parent                 | Local FK; owner deletion cascades, parent deletion sets null; service validates tenant/acyclic ownership |
| Task plan/creator/assignee                | Local FK, set null on deletion; service checks same issue and assigned execution's run                   |
| Attempt task/run/execution                | Local FK; task/run deletion cascades, execution deletion sets null; service validates tenant/run         |
| Run plan page/revision                    | Logical Wiki reference validated together against issue/page; Wiki soft deletion retains history         |
| Wiki revision execution                   | Logical attribution checked against the issue/run by service; historical attribution may remain null     |
| Catalog keys                              | Extensible vocabulary, intentionally not FKs; unknown raw harness/model keys remain recordable           |
| User IDs, external IDs, source references | External/logical identities, not local FKs; tenant-scoped lookup/idempotency                             |

Local FKs establish existence, not composite tenant authorization. All public
writers pass through tenant-scoped services; administrative imports must enforce
the same boundaries. Delivery events retain historical subject IDs deliberately
so deletion does not erase the audit trail.

Task-sync source vocabulary is `harnessKey`. The physical legacy `provider`
column remains mapped for rolling compatibility; serialized sync links retain
the deprecated `provider` alias with the same value. Neither identifies a model
creator or inference gateway. Prisma schema comparison also exposes pre-existing
index/constraint naming drift; this change does not rename unrelated legacy
constraints.

Model provider means model creator when a recognized model exists. Gateway
provider remains separate. V1's provider fallback is model creator, then route
gateway, then the resolved native harness-route provider. A gateway never
overwrites a known creator. List reads merge persisted catalog rows with
compiled fill-missing entries, so partial seeds do not make known harnesses
disappear. Database unavailability still fails explicitly; new code on an old
database is unsupported until migration.

Session, report-artifact and native-task metadata are JSON annotations bounded
to 16 KiB and six nested levels. Identity/status fields stay normalized.
Transcript-body/tool-log keys are rejected. Report lists and compact context
omit artifact metadata and report bodies; explicit report detail returns the
bounded metadata. Catalog capabilities are short seeded feature identifiers.

The implementation does not add canonical software Docs, a semantic software
graph, technology-stack UI, transcript capture/viewing, a mobile companion,
remote harness control, or a broad Delivery UI redesign.

## Implementation references

- Projects API modules: `apps/projects-api/src/modules/delivery/`,
  `harness-sessions/`, `implementation-tasks/`, and `ai-catalog/`.
- Typed resources: `packages/projects/src/resources/delivery.ts`.
- MCP tools and protocol: `apps/projects-mcp/src/handlers.ts`,
  `tool-definitions.ts`, and `docs/projects/mcp-agent-guide.md`.
- Canonical multi-issue work: PROJ-354; correction/final verification: PROJ-388.
  Historical Muse/OpenCode and Codex/GPT-6 records remain separately attributed.
