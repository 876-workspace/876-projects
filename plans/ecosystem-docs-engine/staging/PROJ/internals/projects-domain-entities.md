---
title: Projects domain entities and invariants
summary: Technical data model, transaction invariants, derived read models, and optimistic concurrency contracts in the Projects API.
layer: internals
kind: architecture
sources:
  - apps/api/src/modules/projects/project-lead.ts
  - apps/api/src/modules/projects/project-progress.service.ts
  - apps/api/prisma/schema/project.prisma
  - apps/api/prisma/schema/issue.prisma
  - apps/api/prisma/schema/delivery.prisma
  - apps/api/prisma/schema/review.prisma
  - sdk/src/types/software.ts
replaces:
  - /root/projects/876-projects/docs/projects/domain-model.md
  - /root/projects/876-projects/docs/876-projects.md
---

# Projects domain entities and invariants

{% entity name="Project" entityKey="data-model:apps/api/Project" kind="data-model" owner="projects-api" %}
Core tenant-scoped container for work items, Goals, Cycles, Plans, Runs, and Software Entities, persisted in `apps/api/prisma/schema/`.

{% source path="apps/api/prisma/schema/project.prisma" symbol="Project" role="owner" /%}
{% /entity %}

## Project lead, collaborators, and Teams

Canonical lead identity is `Project.leadMembershipId` (an opaque Core Membership ID) backed by a `ProjectCollaborator` row with `role = 'lead'`. `Project.leadUserId` and the `ProjectMember` row (`role = 'lead'`) are legacy User-keyed mirrors retained for list filters, MCP, and older clients.

- **Single writer:** `applyProjectLead` (`apps/api/src/modules/projects/project-lead.ts`) is the only writer. Every lead update (`PATCH leadUserId`, adding a lead collaborator, or adding a lead member) locks the Project row, demotes any previous lead across all three records (`ProjectCollaborator` to `editor`, `ProjectMember` to `member`), increments `Project.revision`, and appends `project.lead_changed` to `ActivityEvent` in one transaction.
- **Directory validation:** Setting `leadUserId` resolves the Core Membership; an inactive or unassigned user fails with `422`, and an unreachable directory fails closed with `503` so mirrors never diverge. The active lead cannot be removed from either roster.
- **Rosters vs Teams:** New code reads `ProjectCollaborator` (`lead | editor | ...`) instead of legacy `ProjectMember` (`lead | member | viewer`). `ProjectTeam` expresses group ownership independently. Removing a Team from a Project while it owns non-terminal Issues fails with `409` carrying open issue counts.

## Project health, revision, events, and derived progress

{% attribute name="health" type="enum" default="no-signal" %}
Explicit project health indicator; never inferred automatically.

  {% enum-value value="no-signal" default=true %}No explicit health set.{% /enum-value %}
  {% enum-value value="on-track" %}Project is progressing as planned.{% /enum-value %}
  {% enum-value value="at-risk" %}Project faces delivery risk.{% /enum-value %}
  {% enum-value value="off-track" %}Project is behind schedule or blocked.{% /enum-value %}
{% /attribute %}

{% attribute name="revision" type="integer" required=true %}
Monotonically incremented on every user-editable mutation. Supply `expectedRevision` on `PATCH` to receive `409 projects/project-revision-conflict` on stale writes.
{% /attribute %}

- **Activity events:** Project mutations (`status_changed`, `health_changed`, `lead_changed`, `dates_changed`, `team_added`, `team_removed`, `member_added`, `member_removed`, `archived`, `restored`) write to `ActivityEvent` with `entityType = 'project'` inside the mutating transaction.
- **Derived progress (`ProjectProgress`, `schemaVersion: 1`):** Computed on read by `getProjectProgress` and `getProjectProgressMany` (`apps/api/src/modules/projects/project-progress.service.ts`) and never persisted:
  - **Work:** Excludes canceled and deleted Issues; ratios are `null` when denominator is zero.
  - **Runs:** Counts active (`proposed` through `blocked`), completed, and failed Runs; excludes canceled Runs everywhere.
  - **Verification:** Counts Run checks (`passed` or `waived` = verified; `skipped` tracked separately) plus acceptance criteria on non-canceled Issues.
  - **Documentation:** Counts fulfilled obligations and verified docs units as current; pending/rejected obligations and stub/draft/stale/unset docs units as pending.

## Work scheduling, relations, baselines, and calendar

| Model / Table | Contract and invariants |
| --- | --- |
| `IssueRelation` (`projects_issue_relations`) | Non-scheduling links: `relates-to`, `duplicates` (stored once per unordered pair per type), `blocks` (directional, read back as "blocked by"). Hard-deleted with `{ object, id, deleted: true }`; writes no issue events. |
| `IssueDependency` (`projects_issue_dependencies`) | Scheduling predecessor → successor links: `finish-to-start` (default), `start-to-start`, `finish-to-finish`, `start-to-finish`; integer `lagMinutes` (default `0`, negative for lead). Depth-limited cycle detection rejects cycles before insert. |
| `ProjectBaseline` + `ProjectBaselineItem` | Immutable snapshots of work-item planned start/finish/duration and status at capture time; comparison computes day variance (negative = earlier). |
| `ProjectEvent` (`projects_events`) | Single table for `event` and `meeting` (`meetingUrl` + attendee statuses `invited \| accepted \| declined \| tentative`). Recurrence rules (`daily \| weekly \| monthly \| yearly`, interval, weekdays, until, count) expand on read within the query window (cap 1,000; invalid dates such as monthly 31st in short months or yearly Feb 29 skip without consuming `count`). |
| `Reminder` (`projects_reminders`) | Targets one work item, Goal, or event with `remindAt` or `offsetMinutesBeforeDue`, fixed channel `in-app`, private to `createdBy`. `GET /reminders/due` is read-only. |
| Server read models | `GET /projects/:projectId/work-breakdown`, `GET /projects/:projectId/gantt` (server-side forward/backward critical path where total float = 0; row percent maps `done`/`canceled` → 100, `in-progress`/`in-review` → 50, else 0), `GET /calendar`, `GET /my-work`. |

## Delivery, preferences, decisions, usage, and reviews

- **Executions and lineage:** Agent sessions store `nativeRef` (`<harness>:<nativeSessionId>[#<agentId>]`). `parentExecutionId` is orthogonal to Run membership; sequential retries of a Brief chain via `continuationOfExecutionId` with derived attempt numbers `1..N`. Liveness (`active | idle | stalled | ended`) trusts `ExecutionRuntimeBinding.runtimeStatus` and `heartbeatAt` when bound, falling back to server activity timestamps when unbound.
- **Preferences:** Scoped values (`organization`, `team`, `project`, `user`) carry integer revisions; stale writes return `409 projects/preference-revision-conflict`.
- **Decisions:** Plan-scoped numbered entities with immutable revisions per edit and typed references (`supports` to PlanDocuments, governance links to Software Entities). Superseding a Decision marks linked docs units stale.
- **Briefs:** Carry size (`small | medium | large`), optional chunking links (`parentBriefId`, `parentSections`), and a frozen context snapshot captured before execution begins.
- **Usage and limits:** `UsageObservation` deduplicates on `(tenant, source, sourceEventId)` and rolls up into `ExecutionUsage` (estimated cost stays `null` if any observation is unpriced). `AgentLimitSnapshot` stores the latest limit state unique per `(host, harness, modelScope)` where `null` model scope is a single key.
- **Execution Reviews and Findings:** `ExecutionReview` holds verdict (`accepted | changes_requested | blocked | inconclusive`) for one Execution (`escaped = true` reviews written by `recordEscapedDefect` never count as verdicts). `ReviewFinding` carries creation-order `position`, API label (`F01`, `F02`), status (`open | addressed | verified | dismissed`), optional unique-per-review `machineKey`, and actor attribution (`updatedByUserId` or `updatedByExecutionId`).
- **Software Map:** Exactly 15 `SOFTWARE_ENTITY_KINDS` (`application`, `area`, `subsystem`, `feature`, `module`, `component`, `service`, `api-resource`, `data-model`, `workflow`, `business-rule`, `worker`, `ui-surface`, `integration`, `package`) across 5 families and 10 `SOFTWARE_RELATION_TYPES`.

{% used-by targets=["overview:PROJ/projects-overview", "concept:PROJ/projects-domain-model"] %}
- Projects API routers (`apps/api/src/http/routes.ts`).
- Web app server loaders and BFF routes (`src/app/api/**`).
- MCP gateway resources (`mcp/src/operations/`).
{% /used-by %}

{% source path="apps/api/src/modules/projects/project-lead.ts" symbol="applyProjectLead" role="owner" /%}
{% source path="apps/api/src/modules/projects/project-progress.service.ts" symbol="getProjectProgress" role="owner" /%}
{% source path="apps/api/prisma/schema/project.prisma" role="owner" /%}
{% source path="apps/api/prisma/schema/issue.prisma" role="owner" /%}
{% source path="apps/api/prisma/schema/delivery.prisma" role="owner" /%}
{% source path="apps/api/prisma/schema/review.prisma" role="owner" /%}
{% source path="sdk/src/types/software.ts" symbol="SOFTWARE_ENTITY_KINDS" role="owner" /%}
