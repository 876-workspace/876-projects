# Linear and Jira parity: Projects, Code/GitHub, Initiatives

Status: active. Tracking: 876 Projects `PROJ-114` and its children.
Baseline: `origin/main` at `55897428` (PR #82), audited 2026-10-31.

This document replaces the three proposed plans (Projects, GitHub, Initiatives)
as the implementation reference. Their product intent stands: Linear-grade
coordination outside, evidence-backed agent execution inside. Everything below
overrides them where they differ.

## 1. Adversarial review findings

### Facts in the source plans that are wrong

| # | Plan claim | Reality | Consequence |
|---|---|---|---|
| F1 | Baseline `main@80230918`, "progress analytics (#377)" | That commit and PR do not exist. The highest PR is #82. No Project progress service exists | Initiatives cannot "consume the existing progress contract". The Project progress service ships first |
| F2 | "Deliveries" as a product concept and tab | Renamed to **Runs** (PR #80, terminology doc) | Use Run in all new UI, APIs and tools. `delivery` remains only as an existing module name |
| F3 | `workspaceId` columns | Domain tables use `tenantId` | Use `tenantId` |
| F4 | "Reuse generic Views" | No saved-view model exists. Issue filters live in `sdk/src/issue-filters.ts` and URLs | Build one `SavedView` (P2) |
| F5 | "Reuse generic labels" | `Label` attaches only to Issues through `IssueLabel` | Add a polymorphic label link (P1) |
| F6 | `project.*` permission vocabulary, capability flag rollout | Core owns the permission catalog and flag registry. Changing them is a production action in another repo | Use `projects.view` and `projects.edit` with `requireModules`. No new permissions or flags |
| F7 | "Add GitHubInstallation/RepositoryBinding/WebhookReceipt if absent" | `GitHubWorkspaceInstallation`, `GitHubRepositoryConnection`, `GitHubProjectConfig`, `GitHubWebhookReceipt`, `ExternalWorkItemLink`, `ExternalPublication` all exist | Extend them. Add no parallel tables |
| F8 | `GitHubAutomationRule` table | `AutomationRule` already has `development.*` triggers, disabled by default | Extend `AutomationRule` |
| F9 | `GitHubIssueSyncBinding` table | `ExternalWorkItemLink` already holds identity, hash, origin and sync timestamps | Add sync columns to it |
| F10 | `ProjectCheckpoint` "later" | `Goal` already has key, owner, status, start and target dates, criteria and dependencies | Goal is the milestone equivalent. No checkpoint table. Linear/Jira milestone imports map to Goals |
| F11 | Project Updates as a new communication surface, no mention of Posts | Project Posts (`Discussion`) exists | Keep three defined surfaces: Posts are conversation, Updates are point-in-time assessments, Activity is machine fact |
| F12 | PROJ-112 says Initiatives group Goals | The plan and user direction say Initiatives group Projects | Initiatives group Projects. PROJ-112 is retitled |

### Design defects

| # | Defect | Fix |
|---|---|---|
| D1 | `Project.health` defaults to `on-track`, so every new Project claims to be on track, which contradicts the plan's own "no signal" rule | Add `no-signal`, make it the default, and migrate `on-track` rows to `no-signal` because no Update history backs them |
| D2 | Three representations of the Project lead: `leadUserId`, `leadMembershipId`, `ProjectMember.role=lead`. Two member tables: `ProjectMember`, `ProjectCollaborator` | P1 documents the canonical field and keeps them in sync transactionally |
| D3 | Separate `ProjectUpdate`, `InitiativeUpdate`, `ProjectResource` and Initiative resource models | One `StatusUpdate` and one `ResourcePin` with `subjectType`/`subjectId` (the `Notification` and `ActivityEvent` precedent) |
| D4 | Slice A ships Updates before the progress service, yet Updates snapshot progress | Progress first |
| D5 | "Reparenting must be transactional" does not prevent cycles: READ COMMITTED lets A→B and B→A commit concurrently | Tenant-scoped `pg_advisory_xact_lock` around the ancestor check, plus depth cap 5 |
| D6 | No GitHub-to-876 identity mapping, yet the plan requires assignment on branch creation, "review requested from the current user" and synced assignees | `GitHubUserLink` (G1), admin-managed in v1 |
| D7 | Merged PR moves the Issue to Done even when other linked PRs are open | Linear gates on the **final** linked PR. Implement the gate |
| D8 | No backward-transition guard: a late `opened` could pull a Done Issue back to In Progress | Automation only moves forward by workflow-state category. Equal or earlier targets are skipped and audited |
| D9 | PR state in `WorkItemDevelopmentLink.metadata` means N copies for N Issues, and no ordering guard | One `CodePullRequest` row per repository and number. Links reference it. Events carrying an older `updated_at` do not regress state. Check events for a non-current head SHA do not change the rollup |
| D10 | `Notification` has no dedupe key, so replays duplicate Inbox items | Add nullable unique `dedupeKey` |
| D11 | Magic words reduced to link vs complete | Four tiers, as Linear documents: closing, non-closing, relation, skip/ignore |
| D12 | The webhook deliberately strips raw PR text (`withoutRawText`), and parsing later would read nothing | Parse at receipt and persist only structured references. Keep the invariant |
| D13 | Identifier regex matches `UTF-8` and `SHA-256`, then runs up to 20 sequential lookups | Batch-resolve against tenant project keys and `IssueIdentifierAlias`. Ignore code spans and fences |
| D14 | Manual unlink is undone by the next webhook because no tombstone exists | `DevelopmentLinkSuppression`. A manual relink clears it |
| D15 | Two-way comment sync on a public repo could publish internal comments and agent output. The formal-issues doc forbids copying internal content | Sync is off by default per repo. Public repos need an explicit acknowledgement. Agent and internal comments never go outbound by default |
| D16 | Text from outside contributors flows into agent context | Synced content carries `untrusted-external` provenance and is delimited in agent-facing output |
| D17 | Webhook accepts only `issues`, `pull_request`, `push`, so uninstall and suspend events are dropped today | Extend ingress. This also needs GitHub App event and permission changes that only the owner can make (section 5) |
| D18 | "Completed work over time" has no history source | Derive from `createdAt`, `completedAt`, `canceledAt` and label it Work progress |
| D19 | Full diff viewing listed as a non-goal, yet the request names diffs | Persist stats. Fetch the changed-file list live on demand. No diff renderer in v1, no persisted patches, deep-link for review (G5) |
| D20 | Linkback copying title and description contradicts the formal-issues privacy rule | Linkback posts identifier and link only. Off by default per repo |

## 2. Binding decisions

- One lead, multi-team, Issue team unchanged, no lead-team requirement on Projects. Initiatives do have a lead Team.
- Project `Goal` stays Project-scoped. No Issue gets `initiativeId`.
- Progress is always derived and never stored as an editable value. Updates hold immutable JSON snapshots with a `schemaVersion`.
- Health never changes from inference. Agents may draft; publishing is explicit.
- GitHub text never executes anything and never bypasses Issue service rules.
- Agents reach GitHub only through 876 tools. Tokens stay server-side.
- `DevelopmentLink` remains the provider-neutral link. Provider state lives in the Code domain.
- Issue, Plan, Run, Doc and Software records are never copied into Project or Initiative tables.

## 3. Slices

Each slice is server, SDK and tests unless it says otherwise. MCP tools are added
only where listed and must pass `MCP_TOOL_POLICY` and the module-boundary test.

### P1 Project foundations
`Project.revision` with `expectedRevision` (409 on conflict). `no-signal` health
(D1). `priority`. `startDatePrecision` and `targetDatePrecision`
(`year|half|quarter|month|day`, default `day`). `EntityLabel` for Project and
Initiative labels. Lead and member invariant (D2). Team removal returns 409 with
counts while non-terminal Issues from that Team remain. Project events through
`ActivityEvent` with `entityType: project`: `status_changed`, `health_changed`,
`lead_changed`, `dates_changed`, `team_added`, `team_removed`, `member_added`,
`member_removed`, `archived`, `restored`.
`project-progress.service.ts`: Work (count and estimate, canceled excluded), Runs
(active, completed, failed), Verification (verified, pending, failed, through Runs
and `IssueAcceptanceCriterion`), Documentation (current, pending, from
`ReconciliationObligation` and docs staleness). `GET .../progress`, with drilldown
by dimension that lists the underlying records. `GET .../progress/history` for the
Work graph. `GET .../overview` with bounded arrays and a fixed query count, tested.

### P2 Shared coordination primitives
`StatusUpdate` (`subjectType: project|initiative`, `subjectId`, health, RichDoc or
Markdown body, author actor, user and execution, source `manual|agent-draft|automation`,
`progress` JSON, `revision`, `editedAt`, `deletedAt`). Posting sets the subject
health in the same transaction. Deleting the latest update restores the previous
update's health, or `no-signal`. Editing never changes the snapshot.
`StatusUpdateComment`. `ResourcePin` (`kind: internal|external-link|attachment`,
target or URL, title, position, actor). Project-level `AttachmentLink` rows appear
in the list without being copied. `SavedView` (`subjectType: issue|project|initiative`,
`scopeType: tenant|project|initiative|team`, `scopeId`, filters validated by subject,
display, position, `visibility: personal|shared`, owner). Subject-delete cleanup.
MCP: `projects_read resource project_update`, `projects_write resource project_update action create`, `projects_read resource project_resource`,
`projects_write resource project_resource action create`.

### P3 Project shell UI
Overview at `/projects/[projectId]` as a coordination dashboard, not equal-weight
cards: header, inline status, lead, teams, members, dates with precision, priority,
labels, description. Latest Update, health flow through the Update composer, Update
history, Resources, progress summary with drilldown, Work graph, recent activity,
completion readiness panel. Mobile details sheet. Tabs: Overview, Work, Plan,
Context, Runs, Verification, Docs; overflow: Updates, Posts, Activity, Gantt, Time,
Settings. Health and status never by colour alone. No hover-only actions.

### P4 Project execution tabs and views
Work tab reuses the Issues list, board and filters with `SavedView` tabs, Team
filter, and defaults (My work, Blocked, Agent active, Needs verification). Context
from Software entities. Plan from Plans with primary, supporting and Issue plans
and lineage. Runs roll-up. Verification grouped evidence. Docs readiness. Unified
Activity over canonical events with no copied rows. Trace links
Context→Plan→Issue→Run→Verification→Docs. Workspace Project list: filters, display
properties, list, board and timeline (Gantt primitives), saved views.

### G1 Code domain foundations
New `src/server/modules/code` owns GitHub ingress, normalization, installation and
repository lifecycle, PR state, and identity. Move webhook code from
`external-work-items` without changing the route or behaviour, with characterization
tests first (including merged-PR reconciliation). Accept `installation`,
`installation_repositories`, `repository`, `pull_request_review`, `check_run`,
`check_suite`, `create`, `delete`, `deployment_status`, `issue_comment`.
Unknown events return 202 without a receipt.
Extend installation (`state`, `permissions`, `events`, `suspendedAt`, `removedAt`)
and repository connection (`defaultBranch`, `isPrivate`, `isArchived`, `enabled`,
`removedAt`). `CodePullRequest` (D9) with reviewers, review state, checks rollup,
stats and preview URLs (no review text). `GitHubUserLink` (D6). Reconcile endpoint
writing the same records. Receipt retention job. Repository removal keeps history.

### G2 Linking, magic words, automation
Parser per D11–D13 with resolver order: manual, 876-generated branch, branch, title,
closing/non-closing word in body, bare ID in body (relation only), commit with magic
word only. Suppression (D14). Configurable branch format, copy and create branch.
`development.*` triggers: branch created, branch copied, PR drafted, opened, ready,
review requested, approved, changes requested, ready for merge, checks passed,
checks failed, merged, closed. `AutomationRule` gets `mode: active|shadow`,
`priority`, `teamId`, and conditions on target branch (exact or regex), source
branch, repository, draft and a `no-action` outcome. Precedence: Project + exact
branch, Project + regex, Team + branch, Project-wide, Team-wide, tenant. Final-PR
gate (D7). Forward-only guard (D8). `AutomationRun` audit with the selected rule,
reason and skip reason, idempotent per delivery, rule and Issue. Assign on branch
creation or start through `GitHubUserLink`. `externally-merged` label. Opt-in:
canceled Issue closes PRs linked only to it; linkbacks (D20).

### G3 GitHub surfaces and notifications
Settings → Integrations → GitHub: connection, repositories, mappings, user links,
rules with shadow results, health. Issue Development panel hosts the G5 PR card, plus
target branch, stats, previews, changed files, copy and create branch, link, unlink,
reconcile. Project Code tab. Run provenance. Inbox: review requested,
changes requested, required checks failed, merged, integration disconnected, sync
conflict, with `dedupeKey` (D10) and preference categories. Checks become
`Verification` evidence with `external` provenance, never replacing it. MCP:
`projects_read resource code_pull_request`, `projects_read resource code_branch`, `projects_write resource code_branch action create`,
the `code.reconcile` workflow, `projects_read resource github_repository`.

### G5 Pull request delivery status and merge readiness
Implements `docs/implementation/github-pull-request-review-surface.md`, phases 1 to 4,
with these corrections from review:

| # | Defect in that plan | Fix |
|---|---|---|
| R1 | Proposes a new verification state on the Issue or PR | Derive from existing `Verification` (through Runs) and `IssueAcceptanceCriterion`. Add one flag, `requireVerificationForMerge`, to project policy, default off, which yields `not_required` |
| R2 | Readiness from GitHub-reported mergeability, but webhooks commonly carry `mergeable_state: unknown` | `unknown` is never ready. Issue view triggers a bounded reconcile when state is unknown or stale, and shows "GitHub is still computing" |
| R3 | Treats every failing check as a blocker while also saying not to infer requirements | `mergeable_state` is authoritative: `dirty`, `blocked`, `behind`, `draft` block; `unstable` (non-required check failing) is a warning. Readiness returns `blockers` and `warnings` |
| R4 | Merge via GitHub with "permission checks" | An installation token would let anyone with `projects.edit` merge without repo write access. Require a `GitHubUserLink` for the actor, and GitHub write permission for that login checked at merge time. Off by default per repository |
| R5 | Re-fetch before merge still races | Pass the reconciled head SHA as GitHub's expected `sha`. A moved head fails with a clear reason |
| R6 | GitHub check evidence could read as verification | External check evidence is displayed as evidence and never satisfies the 876 verification gate |
| R7 | Agents not addressed for merge | No MCP merge tool in this slice. Agents read readiness only |

Reads: `GET .../issues/:issue/pull-requests` returns `PullRequestSummary[]` with
`syncedAt`. Readiness is a pure tested function over the read model, covering the
whole matrix in the source plan, computed server-side and never trusted from a client.
UI: compact Issue PR card (state, checks, reviewers, verification, readiness,
Open in GitHub), expanded blockers, failing check names, reviewer states, comment
count and latest activity. Comment bodies are never stored. Stale-state indicator.
Merge action server-side, with audit through `ActivityEvent`. Phase 5 (global
Reviews inbox) and native diffs remain deferred by that plan's frozen decisions.

### G4 GitHub Issues import and sync
Importer as an `imports` mapper through `ImportJob`, with preview, idempotency and
report, Assignees by `GitHubUserLink`, milestones to Goals. Sync policy on
`GitHubProjectConfig`: `off` (default), `inbound`, `two-way` per repository. Fields:
title, description, status mapping, assignee, labels, sub-issues, comments, priority
label. `ExternalWorkItemLink` adds `syncDirection`, `lastInboundHash`,
`lastOutboundHash`, `conflictAt`. Comment mapping table for threads. Loop prevention
by hash and hidden marker. Per-field last-writer-wins by provider timestamp, with the
conflict recorded and surfaced. Provider deletion never hard-deletes. Safety per
D15 and D16. Satisfies PROJ-110. `projects-formal-github-issues.md` is updated: the
closure rule holds unless a repository's status mapping is explicitly enabled.

### I1 Initiatives server
`Initiative` (name, summary, description, `status: proposed|planned|active|completed|canceled`,
priority, health, owner, lead Team, start, target and precisions, `parentInitiativeId`,
position, `archivedAt`, revision). `InitiativeProject` many-to-many with position.
Hierarchy per D5. Rollup: deduplicated descendant Projects through the P1 service,
no-data never shown as 0%, unknown counted separately, 100% never completes, Active
Projects health rollup from each Project's latest Update (green, yellow, red, gray),
weekly completion rate per Project. Uses the existing Project read filter so no
restricted Project leaks; if no per-Project restriction exists today, a test records
that. Updates, resources and labels from P1 and P2. Saved views from P2. Activity
events. MCP: `projects_read resource initiative`, `projects_read resource initiative`, `projects_write resource initiative action create`,
`projects_write resource initiative action update`, `projects_write resource initiative action link`, `projects_write resource initiative action unlink`,
`projects_write resource initiative_update action create`. Agent context includes Initiative summary for the Project.

### I2 Initiatives UI
`/initiatives` list with saved views and filters, grouping, sort. Detail with header,
progress and health, Projects, sub-initiatives, Updates, Resources, Activity. Create
Project from an Initiative. Project overview shows its Initiatives. Mobile cards.
Timeline over existing Gantt primitives. Nav entry ships in this slice.

### E1 Jira development parity
`Release` per Project (name, status, start, release date, description) with
`Issue.releaseId` (Jira fix version) and a release page with its Issues, PRs and
deployments. `deployment_status` creates `kind: deployment` development links with
environment and status. Smart commits (`PROJ-1 #comment`, `#time`, `#done`), off by
default, only from linked GitHub users, through normal Issue services.
`{TEAM}-NEW` in PR text creates a linked Issue from the PR title when the repo enables it.

### E2 Portfolio and intelligence parity
`ProjectDependency` (blocked-by, Project to Project, cycle-safe, Jira cross-project
dependency and Linear project relation), shown on overview and timeline. Update
cadence (`off|weekly|biweekly|monthly`) with reminders through `Notification`, for
Projects and Initiatives, stale state derived. Evidence-backed update draft: an API
and MCP tool returning the evidence window (status changes, Runs, Verification,
merged PRs, docs, date moves) with record links. The agent writes the draft;
publishing stays explicit, with provenance. Project templates carry Update cadence,
pinned resources, default views and labels. Linear CSV import mapper.

## 4. Parity matrix additions beyond the source plans

| Feature | Source | Slice |
|---|---|---|
| Date precision (year to day) | Linear | P1 |
| Project priority and labels | Linear | P1 |
| Project graph | Linear | P3 |
| Update comments | Linear | P2 |
| Proposed initiative status, Active Projects health rollup, per-Project completion rate | Linear | I1 |
| Personal GitHub connection | Linear | G1 (admin mapping) |
| Three-tier magic words, skip/ignore | Linear | G2 |
| Final-PR gate, regex target-branch rules, no-action rules | Linear | G2 |
| Ready-for-merge trigger, copy-branch start, assign on start | Linear | G2 |
| `externally-merged`, cancel closes PR, linkbacks | Linear | G2 |
| Preview links, changed-file list | Linear | G1, G5 |
| PR delivery card, merge readiness, merge from Issue | Linear Reviews | G5 |
| Sub-issue and priority sync | Linear | G4 |
| `{TEAM}-NEW` | Linear | E1 |
| Development panel with builds and deployments | Jira | G3, E1 |
| Fix versions and Releases | Jira | E1 |
| Smart commits | Jira | E1 |
| Cross-project dependencies | Jira | E2 |

### Deferred, with reason

| Feature | Why not now |
|---|---|
| Label groups, single-select | Separate label-domain change; no dependency here |
| JQL-style query language | `SavedView` filters cover the need. A query language needs its own design |
| SLAs, Asks, customer requests | Different domain from this initiative |
| Project-level permission schemes, issue security levels | Requires Core's access catalog. Not a change to make from this repo alone |
| Project status configuration per lead Team | No lead Team on Projects by decision |
| Merge queue, GitHub Enterprise Server | Separate provider work |
| Reviews inbox, native diff renderer, inline review | Deferred by the frozen decisions in the review surface plan until Issue-level use proves the need |
| AI title and description for `{TEAM}-NEW` | The server has no LLM path. Agents can enrich afterward |

## 5. Owner-only actions after merge

These cannot be done from the repository:

1. GitHub App: subscribe to the events in G1, and grant `contents: write` (create
   branch, merge), `checks: read`, `issues: write`, `pull_requests: write` (linkback,
   cancel close, merge).
2. Apply migrations during deployment.
3. Map GitHub users in Settings before enabling assignment rules.
4. Review shadow-mode results before setting any automation rule to active.

## 6. Engineering rules for this initiative

- Search for the existing owner first. A new table needs a one-line justification in
  the migration commit body.
- Migrations are additive except D1's value change. `BigInt` Unix seconds. IDs through
  `generateId`. Tenant scoping on every query.
- Every server slice has tests for tenant isolation, authorization and idempotency.
- Stored provider text stays minimal. No secrets in logs.
- Follow `.agents/rules` indexes matching the task.
- Everything lives in `876-workspace/876-projects`. Add no runtime or implementation
  dependency on the 876 monorepo.
