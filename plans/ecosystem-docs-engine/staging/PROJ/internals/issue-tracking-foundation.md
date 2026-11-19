---
title: Issue tracking foundation and lifecycle
summary: Persistence invariants, atomic sequence allocation, actor-attributed commands, row locking, and transactional activity for Issues.
layer: internals
kind: architecture
sources:
  - apps/api/src/modules/issues/index.ts
  - apps/api/src/modules/issues/issues.service.ts
  - apps/api/src/modules/issues/issue-lifecycle.ts
  - apps/api/src/modules/issues/issue-authorization.ts
  - apps/api/src/modules/issues/issue-team-authorization.ts
  - apps/api/prisma/schema/issue.prisma
replaces:
  - /root/projects/876-projects/docs/engineering/issue-tracking-foundation.md
---

# Issue tracking foundation and lifecycle

{% entity name="Issue" entityKey="data-model:apps/api/Issue" kind="data-model" owner="projects-api" %}
Durable tenant-owned work record separate from Plans, Runs, Executions, and RunTasks. Closing a Run or RunTask never deletes or replaces an Issue.

{% source path="apps/api/prisma/schema/issue.prisma" symbol="Issue" role="owner" /%}
{% /entity %}

## Persistence and identity invariants

- **Nullable Project ownership:** Workspace ownership is keyed by `tenantId`. `projectId` is nullable so globally created Issues exist without inventing a triage project.
- **Workflow states (`WorkflowState`):** Distinct from RunTask execution state. Every state maps to one stable category: `backlog`, `unstarted`, `started`, `completed`, or `canceled`.
- **Priority constraint:** Database enum constrains priority to `urgent`, `high`, `medium`, `low`, or `none` (displayed in that order).
- **Terminal and archive timestamps:** Entering `completed` sets `completedAt` and clears `canceledAt`; entering `canceled` sets `canceledAt` and clears `completedAt`; entering any earlier category clears both. `archivedAt` is independent and leaves workflow state, terminal timestamps, identity, and history intact.
- **Immutable identifiers:** Once allocated, `identifier`, `number`, and `tenantId` are immutable — a PostgreSQL trigger rejects modifications. Moving between Projects, unassigning a Project, or renaming a Project never reallocates identity.
- **Atomic allocation (`IssueSequence`):** Uses a PostgreSQL atomic upsert counter per `(tenantId, prefix)` rather than `MAX(number) + 1`. Project key takes precedence; otherwise the workspace's `issuePrefix` (default `ISS`) applies. Rolled-back transactions never leak partial rows. `Project.nextIssueNumber` is legacy metadata only.
- **Cross-service identity:** Project and workflow references use composite tenant foreign keys, while creator/assignee membership validates through Core identity reads (failing closed on identity outage).

## Domain commands and actor attribution

Public domain operations live in `apps/api/src/modules/issues/index.ts` and `issues.service.ts`:

- Core lifecycle commands: `create`, `createIssueInTransaction`, `update`, `updateIssue`, `changeIssueStatus`, `changeIssuePriority`, `assignIssue`, `moveIssueToProject`, `setIssueDueDate`, `archiveIssue`, `restoreIssue`, `bulkUpdate`, `createSubIssues`, `reorder`, `assignIssueStructure`, `transitionForDelivery`.
- Visibility and team authorization: `listVisibleIssues`, `retrieveVisibleIssue`, `setIssueVisibility`, `resolveIssueTeamIdentity`.
- Read operations: `retrieve`, `resolveIssue`, `list`, `listEvents`, `listIssueActivity`.

Every mutation receives explicit actor context `{ actor: { type: 'user' | 'agent' | 'system', id }, organizationId, permissions }`:

- **Attribution vs authority:** Authenticated transport guards establish service, session, or delegation capability; `issue-authorization.ts` additionally validates human membership, assignee validity, supplied permissions, project ownership, status ownership, and workspace scope.
- **Actor sources:** Session routes bind the verified session user; MCP supplies agent identity (delegated worker auth replaces it with the verified Execution ID); automation uses a system actor. Never substitute an agent's sponsoring human as the activity actor.

## Locking, retries, and append-only history

Commands validate inputs and prepare metadata before opening a mutation transaction, then lock the Issue row and compare its revision. If a concurrent writer changed the row, preparation retries after releasing the connection so connection pools stay bounded and `from`/`to` activity diffs stay accurate.

Every mutation commits the Issue write, compatibility `IssueEvent`, generic `ActivityEvent`, and automation outbox records in one transaction; an activity write failure rolls back the entire mutation. Event ordinals preserve deterministic ordering within the same timestamp second, and no API exists to edit or delete history.

All internal adapters (templates, cycles, task lists, Plan lineage, external work items) delegate writes through `issues.service.ts` (`createIssueInTransaction` for pre-authorized transactions).

## Verification suites

```bash
pnpm --filter @876/projects-api exec vitest run --maxWorkers=2 src/modules/issues
pnpm --filter @876/projects-api test:issues-db
pnpm --filter @876/projects-app test:issues-browser
```

The PostgreSQL suite requires an isolated loopback test database (port `55438`, database `issues_foundation_test`) with full migrations applied through `PROJECTS_DIRECT_DATABASE_URL`; its test config refuses any other host, port, or database name.

{% used-by targets=["overview:PROJ/projects-overview", "concept:PROJ/projects-domain-model"] %}
- Global and Project Issue views (`/issues`, `/issues/{identifier}`).
- Templates, cycles, task lists, development links, external work items, and Linear compatibility mutations.
{% /used-by %}

{% source path="apps/api/src/modules/issues/index.ts" role="owner" /%}
{% source path="apps/api/src/modules/issues/issues.service.ts" symbol="create" role="owner" /%}
{% source path="apps/api/src/modules/issues/issue-lifecycle.ts" symbol="issueLifecycle" role="enforcer" /%}
{% source path="apps/api/src/modules/issues/issue-authorization.ts" role="enforcer" /%}
{% source path="apps/api/src/modules/issues/issue-team-authorization.ts" symbol="resolveIssueTeamIdentity" role="enforcer" /%}
{% source path="apps/api/prisma/schema/issue.prisma" role="owner" /%}
