# Issue tracking foundation

An **Issue** is a durable record of something requiring attention. A **RunTask** records execution work. Plans, Runs/Deliveries, Executions, and Tasks retain their separate identities and lifetimes. Closing a Task or Run does not replace or delete an Issue. The legacy `typeKey` classification on an Issue is not a RunTask.

Workspace ownership uses the existing `Tenant`/`tenantId` convention. `projectId` is nullable: globally created Issues have no Project. No triage Project is inferred. Existing triage Projects and previously assigned records remain intact. Teams are not a prerequisite and this change introduces no Team dependency.

## Persistence and identity

`WorkflowState` is the existing dedicated Issue status model; RunTasks use their own execution state. Its display name/key is distinct from its stable category: `backlog`, `unstarted`, `started`, `completed`, or `canceled`. Existing workspace presets already provision these categories, including a default Todo state. The migration seeds missing states in existing workspaces without replacing custom names/defaults.

The database constrains priority to `urgent`, `high`, `medium`, `low`, or `none`. Display in that order. Completion and cancellation timestamps describe current status; archive is an independent nullable timestamp. Entering completed sets `completedAt` and clears `canceledAt`; entering canceled does the inverse; other categories clear both. Historical transitions remain in activity.

The complete identifier and original number are stored permanently. A database trigger rejects changes to identifier, number, or tenant. Moving between Projects, removing Project membership, or renaming a Project never reallocates identity. The old `(projectId, number)` uniqueness rule is intentionally removed because moved Issues may originate from different prefixes.

`IssueSequence` owns an atomic PostgreSQL upsert counter per `(tenantId, prefix)`. Project key takes precedence; otherwise use the workspace's stored `issuePrefix` (initially `ISS`). The migration initializes counters from legacy identifiers and counters; runtime creation never uses `MAX(number) + 1`. Sharing a prefix between workspace and Project cannot produce a collision. Rolled-back allocation transactions do not expose a partially created Issue. `Project.nextIssueNumber` is legacy metadata, not an allocator.

Project and workflow references use composite workspace foreign keys. User identity/membership is owned by Core, so creator/assignee authorization uses Core's membership read rather than a fake local user foreign key. Identity unavailability fails closed.

## Commands and adapters

Use `apps/projects-api/src/modules/issues/index.ts`, the public domain entrypoint:

- `createIssue`, `updateIssue` (title/description), `changeIssueStatus`, `changeIssuePriority`.
- `assignIssue`, `moveIssueToProject`, `setIssueDueDate`, `archiveIssue`, `restoreIssue`.
- The existing bounded `create`/`update` schema adapters remain compatible for integrations changing multiple core properties in one transaction.

Pass actor context explicitly: `{ actor: { type: 'user' | 'agent' | 'system', id }, organizationId, permissions }`. A user requires a valid active workspace identity; an agent requires an identity; a system actor can omit an ID. Actor identity describes attribution, not authority: authenticated transport guards establish service/session/delegation capability and organization scope. The common Issue authorization boundary additionally validates human membership, assignees, supplied permissions, project ownership, status ownership, and issue workspace.

Session endpoints bind attribution to the verified session user. Trusted service adapters can attest agent/system identity. MCP supplies an agent identity, and delegated worker authentication replaces it with the verified Execution ID. Automation supplies a system identity. Do not copy an agent's sponsoring human into its activity actor.

Commands prepare metadata and validation before opening their mutation transaction. They then lock the Issue row and compare its complete revision; if another command changed it, preparation retries after releasing the connection. This avoids exhausting the connection pool and keeps concurrent `from`/`to` history accurate. Mutation, compatibility `IssueEvent`, generic `ActivityEvent`, and existing automation outbox writes share a transaction. A failed activity write rolls back the mutation. Generic metadata contains small changes, not full Issue snapshots or description bodies. Event ordinals preserve insertion order for changes within the same timestamp second. Activity is append-only through the domain; no editing/deletion interface is exposed.

Existing template, cycle, task-list, Plan-lineage, and external-work-item adapters delegate Issue persistence/history to the Issue module. Internal template import uses `createIssueInTransaction` for its already authorized transaction, including a newly created Project; it uses the same allocator and lifecycle reducer. `backfillIssueTypeReferences` only repairs missing legacy references without changing Issue semantics. New adapters must not introduce direct Issue/IssueEvent persistence writes outside the Issue repository.

## Reads and UI

`getIssueByIdentifier`/`retrieve` resolve within a workspace and retain archived records. `listIssues`/`list` are the shared source for global Issues, Project Issues, and Project overview. Lists exclude archived records by default and support Project, assignee, creator, status keys/IDs, priority, and bounded cursor pagination. `listIssueActivity` paginates history independently and rejects foreign Issue cursors. The existing HTTP `/events` endpoint projects the same transactional history with explicit actor fields.

Canonical links use `/issues/{identifier}`. Global views include All, My Issues, and Created by me. The Project Issues tab scopes the same list component/query. Creation contains title, Markdown description, optional Project, status, priority, assignee, and due date. Global creation starts without a Project; Project creation preselects it. Existing advanced editing/legacy surfaces are retained; this change does not add advanced features. Project-dependent delivery/GitHub adapters require an explicit Project and do not invent one.

Archive/restore are explicit commands and endpoints, separate from existing legacy deletion. Archiving leaves workflow state, terminal timestamps, identity, and history intact. Direct links continue resolving and expose Restore.

## Verification

Run from the repository root after `pnpm install` and `pnpm --filter @876/projects-api generate`:

```sh
pnpm --filter @876/projects-api exec vitest run --maxWorkers=2 src/modules/issues
pnpm --filter @876/projects-api test:issues-db
pnpm --filter @876/projects-app test:issues-browser
```

DB suites require the dedicated loopback database `postgresql://postgres@127.0.0.1:55438/issues_foundation_test`. Provision that database, then apply the full migration chain with `PROJECTS_DIRECT_DATABASE_URL` pointing to it. The DB config refuses another database/host/port. Tests own only their named fixture tenants. The migration regression runs in a rolled-back private schema.

The Chromium suite uses the actual form, list, status, archive, and activity components, HTTP controllers, SDK, domain service, and PostgreSQL. Its test-only HTTP host binds one fixture actor/workspace; production authentication is separately tested. It exercises global/Project creation, shared lists, identifier navigation/retrieval, completion, reopen, retained history, and archive/restore. It does not exercise a deployed Next.js/WorkOS login session.

## Parent work item: Issue Tracking Foundation

| Unit             | Tickets     | Scope                                                                            |
| ---------------- | ----------- | -------------------------------------------------------------------------------- |
| 1 — Persistence  | ISS-F1–F4   | Schema, workflow, allocator, actor-aware history, constraints, concurrency proof |
| 2 — Domain       | ISS-F5      | Commands, lifecycle reducer, common authorization, transactions                  |
| 3 — Reads        | ISS-F6      | Identifier lookup, shared filters/pagination, independent history                |
| 4 — Lists/create | ISS-F7–F9   | Global views, Project Issues, core creation                                      |
| 5 — Detail       | ISS-F10–F11 | Durable detail, core edits, attributed history, archive/restore                  |
| 6 — Verification | ISS-F12     | PostgreSQL, lifecycle/authorization, browser flow, write-boundary audit          |

## Deferred breadth

No new comments, labels, parent/dependency relationships, saved views, boards, triage inbox, cycles, estimates, milestones, watchers, notifications, GitHub relationships, templates/forms, automation rules, custom fields, calendars/timelines, analytics, or portfolio hierarchy are introduced. Existing repository features are not removed. Subsequent everyday management can add labels, comments, search, filtering/sorting, bulk actions, attachments, and subscribers on this foundation.
