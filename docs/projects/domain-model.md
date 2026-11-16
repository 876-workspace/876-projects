# Projects domain model

A Project owns Issues, Goals and Cycles. A Goal groups Issues toward an observable result and is stored as the Goal entity. Goal is not an Issue type. A Cycle schedules work. An Issue is the durable work record; an Issue Plan records intent.

A Run is an attempt at an Issue. Executions identify agents participating in a Run. Agent sessions are Executions with session metadata and optional `nativeRef` (`<harness>:<nativeSessionId>[#<agentId>]`). Lineage (`parentExecutionId`) is independent of Run membership: a child defaults to its Brief's Run or parent's Run, or may belong to a sub-Issue's Run in the same tenant while keeping its parent link. RunTasks record semantic plan progress. Briefs assign bounded work; multiple Executions may attempt the same Brief sequentially, chained via `continuationOfExecutionId` with derived attempt numbers (`1..N`). Reports record results (including `recovery` reports written by 876 when a worker ends without a report), and verification records establish evidence.

Progressive Docs describe existing software through source-anchored units on the Software map. The map has fifteen entity kinds in five families; a Project, Goal, Issue or Plan is work and never a Software Entity. Business Rule is a kind for a policy or calculation; Module means a code boundary, and a product module declared in a catalog is a Product Area. A Software relation may point to an entity in another Project of the same organization. A Plan has documents (runbook, guidance, research, verification and reference files) stored with it, and a Decision may cite one as background with a `supports` reference. Agent-session state (`active | idle | stale | ended`) trusts process lifecycle (`ExecutionRuntimeBinding.runtimeStatus` and `heartbeatAt`) when a binding is present, and falls back to server activity timestamps when unbound; telemetry does not imply semantic completion. See [Agent delegation architecture](../architecture/agent-delegation.md) for execution lifecycle, lineage resolution, and delegation details.

## Decision: Goals serve as milestones

A Goal serves as the milestone for this workflow. It groups Issues toward an observable result and carries an optional target date. Do not introduce a parallel milestone model for this purpose.

Sub-issue hierarchy uses work-item type levels: Subtask (0), Task and Bug (1), Feature (2). Feature is seeded for every tenant so a Task can have a parent.

## Decision: Project lead, members and collaborators

A Project has one lead. The canonical lead is `Project.leadMembershipId`, a Core Membership, backed by the `ProjectCollaborator` row with role `lead`. `Project.leadUserId` and the `ProjectMember` row with role `lead` are User-keyed mirrors kept for list filters, MCP and older clients.

`applyProjectLead` in `src/server/modules/projects/project-lead.ts` is the only writer. Every lead change (PATCH `leadUserId`, adding a lead collaborator, adding a lead member) goes through it in one transaction, which also demotes the previous lead in all three places, bumps `revision` and records `project.lead_changed`. Setting `leadUserId` resolves the Membership through Core; an inactive or unassigned User is rejected with 422, and an unreachable directory fails with 503 rather than leaving the mirrors out of step. The lead cannot be removed as a collaborator or member.

`ProjectMember` is the legacy User roster (`lead|member|viewer`); `ProjectCollaborator` is the Membership roster (`lead|editor|...`). New code that needs "who works on this Project" reads collaborators; Teams attached through `ProjectTeam` express group ownership and do not imply either roster.

## Decision: Project health, revision and progress

`Project.health` is `no-signal|on-track|at-risk|off-track` and defaults to `no-signal`. It changes only by explicit write, never from inference. `Project.revision` increments on every user-editable change; send `expectedRevision` on PATCH to get 409 `projects/project-revision-conflict` instead of a lost update.

Progress is derived by `getProjectProgress` and `getProjectProgressMany` (`project-progress.service.ts`) and never stored. Its contract is `ProjectProgress` with `schemaVersion: 1` in `@876/projects/project-progress`. Work excludes canceled and deleted Issues; a ratio is `null` when there is nothing to measure. Runs count active (proposed through blocked), completed and failed; canceled Runs are excluded everywhere. Verification counts Run checks (passed or waived is verified, skipped is separate) and acceptance criteria on non-canceled Issues. Documentation counts fulfilled obligations and verified docs units as current, and pending or rejected obligations and stub, draft, stale or unset docs units as pending.

Project events (`status_changed`, `health_changed`, `lead_changed`, `dates_changed`, `team_added`, `team_removed`, `member_added`, `member_removed`, `archived`, `restored`) are written to `ActivityEvent` with `entityType: project` in the same transaction as the change. A Team cannot be removed from a Project while it owns non-terminal Issues there; the 409 carries the counts.

## Preferences, Decisions, Briefs and Reviews

- **Preference revisions.** A preference value at a scope (organization, project, user) carries a revision. A write sends the revision it read and gets `projects/preference-revision-conflict` when the setting changed. `projects_read resource preference` returns the effective profile.
- **Decision revisions and references.** A Decision is an entity with a plan-scoped number, an immutable revision per edit and typed references to other records. Superseding a Decision marks linked docs stale.
- **Brief size and parents.** A Brief has a size (small, medium, large) and an optional parent Brief (`parentBriefId`, `parentSections`) for chunks. The Brief keeps the context snapshot taken when it was written or last edited before work started.
- **UsageObservation.** One recorded usage reading for an Execution, deduplicated on `(tenant, source, sourceEventId)` and rolled up into `ExecutionUsage`. Cost is an estimate and stays null while any observation is unpriced.
- **AgentLimitSnapshot.** The latest reported limit state of a host and harness, unique per host, harness and model scope (a null model is one key).
- **Execution Review and Finding.** An Execution Review is a verdict (`accepted`, `changes_requested`, `blocked`, `inconclusive`) on one Execution. A Finding belongs to a Review, has a creation-order `position` and an API `label` (`F01`, `F02`), a status (`open`, `addressed`, `verified`, `dismissed`), and records who last updated it (`updatedByUserId` or `updatedByExecutionId`). A Review written by `recordEscapedDefect` has `escaped = true` and never counts as a verdict on the work. Machine findings carry a `machineKey` unique per Review. A Correction is a `correction` RunTask that addresses findings through remediations.
