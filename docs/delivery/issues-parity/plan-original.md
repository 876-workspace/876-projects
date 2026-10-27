# 876 Projects — Linear-Inspired Issues Parity Implementation Plan (as supplied)

> Original plan supplied by the user on 2026-10-25, with every section and item preserved (prose lightly condensed)
> for review. The refined plan is [plan.md](plan.md); the review is [review.md](review.md).

Status: Proposed implementation plan
Repository: 876-workspace/876-projects
Baseline branch: main
Audited baseline commit: 9338afd
Scope: Issues only — issue model, creation, editing, lists/boards, hierarchy, relations, collaboration, bulk actions, filters, Git/development objects, agent execution, and keyboard/command workflows
Approach: Clean-room product/behavior reimplementation. Use Linear's public product behavior as a benchmark, but do not copy Linear source code, proprietary assets, branded copy, or exact visual design.

## 1. Executive summary

876 Projects already has a much stronger Issues foundation than the current UI makes visible.

The current contracts and SDK already cover most of the core data model: project and team association; extensible workflow states; priority; work item type; work kind; project / goal / task list / cycle association; single human assignee; creator; parent issue; estimate; due date; planned dates and duration; labels; custom fields; comments; issue events / activity; relations; formal scheduling dependencies; reminders; development links; external work items; actor attribution for users, agents, and system activity; run/execution linkage; archive / restore / delete; cursor pagination; list filtering; automation triggers/actions; notifications.

The largest gap is not "missing issue tables." The largest gap is the interaction system around those capabilities.

Today, the issue list and board are primarily navigation surfaces. The detail page displays rich metadata, but most edits still flow through a dedicated edit route. Linear's strength comes from making issue manipulation nearly instantaneous everywhere: inline edits, keyboard commands, contextual menus, multi-select, bulk actions, fast hierarchy changes, direct relation management, and consistent actions across list, board, detail, and command menu.

This plan therefore does not rewrite the Issue domain. It evolves the existing foundation in-place and focuses on six goals:

1. Make every common issue property editable in context.
2. Give list, board, detail, and keyboard workflows the same command/action model.
3. Make multi-select and bulk operations first-class.
4. Make parent/sub-issues, relations, duplicates, and blocking behavior mature and predictable.
5. Turn comments, activity, reminders, Git objects, and agent runs into one coherent issue workspace.
6. Preserve 876-specific strengths — delivery runs, executions, scheduling dependencies, progressive documentation, custom work item types, and extensibility — instead of reducing the product to a Linear clone.

The result should feel as fast and mature as Linear for core issue work while remaining architecturally native to 876 Projects.

## 2. Product target

### 2.1 Target issue experience

A user should be able to create an issue, assign it, prioritize it, relate it, move it through workflow, attach development work, delegate execution to an agent, discuss it, and close it without ever needing a separate full-page edit form.

```
Issue
├── Identity: Identifier, Title, Summary, Description
├── Scope: Team, Project, Goal, Task list, Cycle
├── Workflow: Status, Priority, Type, Work kind, Assignee, Estimate, Due date
├── Structure: Parent, Sub-issues, Relations, Dependencies
├── Context: Labels, Custom fields, Attachments, Resources
├── Collaboration: Comments, Mentions, Followers, Reminders, Activity
├── Development: Branches, Pull requests, Commits, Deployments
└── AI delivery: Runs, Executions, Agent / harness / model, Progress, Verification
```

### 2.2 UX target

| Action             | Detail | List     | Board    | Context menu | Command menu | Bulk            |
| ------------------ | ------ | -------- | -------- | ------------ | ------------ | --------------- |
| Change status      | ✓      | ✓        | ✓        | ✓            | ✓            | ✓               |
| Change priority    | ✓      | ✓        | ✓        | ✓            | ✓            | ✓               |
| Assign / unassign  | ✓      | ✓        | ✓        | ✓            | ✓            | ✓               |
| Add/remove labels  | ✓      | ✓        | ✓        | ✓            | ✓            | ✓               |
| Move project       | ✓      | ✓        | ✓        | ✓            | ✓            | ✓               |
| Move team          | ✓      | ✓        | ✓        | ✓            | ✓            | ✓               |
| Set estimate       | ✓      | ✓        | ✓        | ✓            | ✓            | ✓               |
| Set due date       | ✓      | ✓        | ✓        | ✓            | ✓            | ✓               |
| Set parent         | ✓      | ✓        | ✓        | ✓            | ✓            | ✓               |
| Add relation       | ✓      | optional | optional | ✓            | ✓            | limited         |
| Mark duplicate     | ✓      | ✓        | ✓        | ✓            | ✓            | ✓               |
| Add reminder       | ✓      | optional | optional | ✓            | ✓            | no              |
| Copy ID/link       | ✓      | ✓        | ✓        | ✓            | ✓            | no              |
| Archive            | ✓      | ✓        | ✓        | ✓            | ✓            | ✓               |
| Start agent work   | ✓      | ✓        | ✓        | ✓            | ✓            | selected issues |
| Open linked PR/run | ✓      | ✓        | ✓        | optional     | ✓            | no              |

The exact visual treatment should be 876's own design. The behavioral consistency is the parity goal.

## 3. Clean-room implementation boundary

Allowed to reproduce: issue-management concepts; workflow patterns; keyboard-driven workflows; bulk-selection behavior; property editing patterns; relation semantics; hierarchy behaviors; filtering concepts; Git integration concepts; public behavior documented by Linear; generally established project-management interaction patterns.

Do not copy: Linear application source code; proprietary implementation details; proprietary assets, icons, illustrations, or animations; exact branded copy; exact pixel-level visual composition; private/internal APIs; undocumented code discovered through reverse engineering.

Engineering rule, for each parity feature:

1. Define the user behavior in 876 terms.
2. Define the domain invariant independently.
3. Implement against existing 876 contracts/services.
4. Use 876 design-system primitives.
5. Add 876-specific behavior where it improves the model.
6. Test the behavior, not resemblance to Linear internals.

## 4. Current 876 Projects baseline (audit point: main@9338afd)

### 4.1 Existing issue contract

`packages/projects/src/types.ts` already exposes an Issue with: id, tenantId, projectId, teamId, projectKey, number, identifier, title, summary, description, status, typeKey, workKind, expanded type, expanded workflow state, goal, taskListId, cycleId, custom field values, priority, assigneeUserId, creatorUserId, parentIssueId, estimate, dueDate, planned start / finish / duration, blocked, relation count, dependency count, manual position, labels, comment count, sub-issue count, started / completed / canceled / archived timestamps, creator actor type / ID, timestamps, optional external work items. This should be treated as the existing canonical Issue contract and evolved additively.

### 4.2 Existing SDK/resource surfaces

Already present: `packages/projects/src/resources/issues.ts`, `issue-relations.ts`, `issue-dependencies.ts`, `comments.ts`, `reminders.ts`, `development-links.ts`, follower resources, workflow state resources, label resources, attachment resources, activity resources, issue→delivery projection resources, formal-issue resources.

The Issues resource already supports: list, create, retrieve, update, archive, restore, delete, event listing, cursor pagination, search, project/team filtering, status filtering, priority filtering, assignee filtering, creator filtering, labels, parent, GitHub linkage state, work kind, archived/deleted state, updated-since, ordering.

### 4.3 Existing issue UI

Current issue surfaces include `packages/projects-ui/src/issue-list.tsx`, `issue-board.tsx`, `issue-detail.tsx`, `issue-grouping.ts`, status and priority presentation components, collaboration/activity components, mention components, rich document/editor components, automation UI, template UI.

Current UX gap — the list and board behave primarily as read/navigation surfaces: rows/cards open the issue; fields are rendered, not editable inline; no shared row/card selection model; no mature multi-select; no common issue context menu; no unified command registry; no bulk action bar; no universal keyboard issue navigation/action model. The detail surface is richer but primarily displays metadata and links to an Edit route for broader editing.

Conclusion: the next Issues phase should be interaction-first, not schema-first.

## 5. Linear behavior benchmark

Public references: creating-issues, issue-properties-home, parent-and-sub-issues, select-issues, filters, display-options, board-layout, assigning-issues, github-integration, issue-templates, triage (all under https://linear.app/docs/).

Parity behaviors worth adopting: title-first quick issue creation; direct title/description editing; immediate property editing; issue highlighting and keyboard navigation; single and multi-selection; Shift-range selection; select-all within the current result set; right-click contextual actions; command-menu actions; bulk property updates; manual ordering; list/board behavioral parity; configurable visible properties; parent/sub-issue creation and conversion; relation management; explicit duplicate handling; advanced AND/OR filters; URL-reflected filters; saved-view-ready filter state; Git branch/PR/commit linking; Git-driven status automation. 876 should implement these through its own architecture.

## 6. Key architecture decisions

### 6.1 Keep one human owner

Keep `assigneeUserId` as the single canonical human owner. Do not turn it into many-to-many. Separate concepts: owner = assigneeUserId; followers/subscribers = existing follower model; agent execution = run/execution association; collaborators/watchers = followers; future roles = separate participation model (`issue_participants`) if ever needed.

### 6.2 Preserve 876's formal dependency engine

Lightweight relations (relates-to, duplicates, blocks) and formal scheduling dependencies (FS/SS/FF/SF, lag, schedule suggestions, Gantt) must not be merged. Relation "blocks" is conceptual; dependency finish-to-start constrains schedule. A user may choose to convert/link a blocking relation into a dependency, but creating `blocks` should not silently mutate schedule calculations.

### 6.3 Make blocked derived

`blocked = has unresolved incoming "blocks" relation OR has unsatisfied formal predecessor dependency`. If persisted, retain as a cached projection updated transactionally from canonical relation/dependency changes.

### 6.4 Do not re-key issue identifiers

Preserve URLs and identifiers; no renumbering; Teams project may revisit identifier ownership later.

### 6.5 Team should become a stronger invariant without blocking migration

1. Introduce/confirm a default team where teams are enabled. 2. Require teamId for new issues once the workspace has a valid team configuration. 3. Backfill legacy issues. 4. Keep API compatibility during migration. 5. Never infer team from project on read; store canonical issue team. Project remains optional.

### 6.6 One command system, many UI surfaces

No independent logic in row menus, board card menus, detail controls, keyboard handlers, command palette, bulk toolbar, MCP. Common action vocabulary:

```ts
type IssueCommand =
  | { type: 'set-status'; status: string }
  | { type: 'set-priority'; priority: IssuePriority }
  | { type: 'assign'; userId: string | null }
  | { type: 'set-project'; projectId: string | null }
  | { type: 'set-team'; teamId: string }
  | { type: 'set-estimate'; estimate: number | null }
  | { type: 'set-due-date'; dueDate: number | null }
  | { type: 'add-label'; labelId: string }
  | { type: 'remove-label'; labelId: string }
  | { type: 'set-parent'; parentIssueId: string | null }
  | { type: 'mark-duplicate'; canonicalIssueId: string }
  | { type: 'archive' }
```

Business rules live below the UI.

## 7. Target feature matrix

Legend: Retain (exists; preserve), Expose (capability exists; needs first-class UI), Extend (needs additional behavior), Build (materially new).

| Feature               | Current state                | Target                                         | Work   |
| --------------------- | ---------------------------- | ---------------------------------------------- | ------ |
| Title                 | Exists                       | direct inline edit                             | Extend |
| Description           | Exists                       | rich inline edit + history later               | Extend |
| Team                  | Exists, optional             | first-class property                           | Extend |
| Status                | Exists, extensible           | instant inline edit everywhere                 | Expose |
| Priority              | Exists                       | instant inline edit everywhere                 | Expose |
| Assignee              | Single owner exists          | fast picker + self-assign                      | Expose |
| Project               | Exists                       | fast move/set                                  | Expose |
| Goal                  | Exists                       | picker/filter/display                          | Expose |
| Task list             | Exists                       | picker/filter/display                          | Expose |
| Cycle                 | Exists                       | picker/filter/display                          | Expose |
| Parent                | Exists                       | mature reparent UX                             | Extend |
| Sub-issues            | Exists structurally          | create/reorder/convert/bulk                    | Extend |
| Relations             | Exists                       | picker + inverse presentation                  | Extend |
| Duplicate             | Relation exists              | canonical duplicate workflow                   | Extend |
| Blocking              | Exists                       | mature blocked state UX                        | Extend |
| Formal dependencies   | Exists                       | remain separate, link from relation UI         | Retain |
| Labels                | Exists                       | inline picker/bulk                             | Expose |
| Estimate              | Exists                       | inline picker/bulk                             | Expose |
| Due date              | Exists                       | date picker/bulk/filter                        | Expose |
| Planned dates         | Exists                       | retain for planning/Gantt                      | Retain |
| Attachments           | Exists                       | issue-native surface                           | Expose |
| Resources/links       | Partial                      | generic linked resources                       | Extend |
| Comments              | Exists                       | unified issue activity stream                  | Extend |
| Mentions              | Components exist             | comments + notification integration            | Extend |
| Followers             | Exists                       | follow/subscription UX                         | Expose |
| Activity              | Exists                       | richer normalized event rendering              | Extend |
| Reminders             | Exists                       | "Remind me" issue action                       | Expose |
| GitHub objects        | Development links exist      | provider-aware Git surface                     | Extend |
| Agent executions      | Run/execution linkage exists | issue-native agent surface                     | Extend |
| Search                | Exists                       | better issue picker/search                     | Extend |
| Multi-select          | Missing UX                   | list + board                                   | Build  |
| Bulk edit             | Missing mature UX/API        | first-class                                    | Build  |
| Context menus         | Not unified                  | shared actions                                 | Build  |
| Keyboard actions      | Partial/general              | issue navigation/actions                       | Build  |
| Advanced filters      | Flat query today             | nested AND/OR AST                              | Build  |
| Display properties    | Fixed UI                     | configurable                                   | Build  |
| Saved view readiness  | Partial elsewhere            | reusable view state                            | Extend |
| Manual reorder        | position exists              | drag/keyboard + bulk                           | Extend |
| Draft issue creation  | Not parity                   | local draft first, server draft optional later | Build  |
| Duplicate suggestions | Not mature                   | search-based first; AI later                   | Build  |

## 8. Issue mutation architecture

### 8.1 Add a domain-level issue mutation service

Keep generic update; introduce a server/domain mutation layer all issue mutations pass through. Responsibilities: permission checks; tenant scope validation; team/project compatibility; workflow transition validation; parent-cycle prevention; label validation; custom-field validation; event generation; follower notification generation; blocked projection refresh; automation event publication; optimistic-concurrency checks; audit actor attribution.

```
updateIssue(context, issueId, patch)
bulkUpdateIssues(context, selection, operations)
setIssueParent(context, issueId, parentId)
createIssueRelation(context, sourceId, targetId, type)
markIssueDuplicate(context, duplicateId, canonicalId)
reorderIssues(context, move)
```

REST/API and MCP call this service rather than duplicating rules.

### 8.2 Add revision/concurrency protection

Introduce `revision: number`. Update via `If-Match: "17"` or `{ "expectedRevision": 17, ... }`. On conflict: return current revision; client refetches; preserve unsaved text; simple property changes can offer retry; never silently overwrite longer text edits. Important because humans and agents may edit the same issue.

## 9. Unified issue command registry

Suggested location `packages/projects-ui/src/issues/commands/` (issue-command-registry.ts, issue-command-context.tsx, issue-command-menu.tsx, issue-context-menu.tsx, issue-shortcuts.ts). If moving files would create churn, add the registry beside current files first.

```ts
type IssueCommandDefinition = {
  id: string
  label: string
  shortcut?: string[]
  visible(ctx): boolean
  enabled(ctx): boolean
  execute(ctx): Promise<void>
  bulk?: boolean
}
```

Initial commands: open issue; edit title; edit description; set status; set priority; assign; assign to me; unassign; set team; set project; set goal; set task list; set cycle; set estimate; set due date; add/remove label; set parent; remove parent; create sub-issue; add relation; mark duplicate; add reminder; follow/unfollow; copy identifier; copy link; copy branch name; start agent work; archive; restore; delete (permission-gated).

A command does not implement persistence itself; it invokes a mutation/action hook backed by the canonical API/domain layer.

## 10. Keyboard interaction model

| Key              | Behavior                                      |
| ---------------- | --------------------------------------------- |
| C                | create issue                                  |
| ↑ / ↓, J / K     | move highlight                                |
| Enter            | open highlighted issue                        |
| Space            | peek/open preview if implemented              |
| X                | select/unselect highlighted                   |
| Shift + click    | range selection                               |
| Shift + arrows   | extend range                                  |
| Cmd/Ctrl+A       | select all visible when list/board owns focus |
| Esc              | clear selection / close picker                |
| Cmd/Ctrl+K       | command menu                                  |
| A / P / S / L    | assignee / priority / status / labels         |
| D / E            | due date / estimate, if not conflicting       |
| Cmd/Ctrl+Shift+P | set parent, if available                      |
| Cmd/Ctrl+Shift+O | create sub-issue, if available                |

Check against global 876 shortcuts before shipping. Keyboard safety: no shortcuts while typing in inputs/editors; respect rich editor keybindings; expose shortcuts in menus/tooltips; every keyboard action has pointer/touch equivalent; mobile must not depend on keyboard.

## 11. Selection and multi-select

### 11.1 Selection model

Reusable `IssueSelectionProvider`:

```ts
type IssueSelectionState = {
  highlightedId: string | null
  selectedIds: Set<string>
  anchorId: string | null
}
```

Checkbox select; X toggles highlighted; Shift-click range; Shift-arrow extend; select all visible; Escape clears; selection preserved while context menu opens; works in list and board; resets on incompatible view/query; never includes items that left the result set without an explicit "select all results" flow.

### 11.2 Bulk action bar

Count; status; priority; assignee; labels; project; team; cycle; estimate; due date; parent; mark duplicate (only when valid); archive; start agent execution (if allowed); overflow. Works on desktop and mobile.

### 11.3 Bulk API

No N independent requests. `PATCH /v1/organizations/:organizationId/issues/bulk` with `{ issueIds, operations }`.

```ts
type BulkIssueOperation =
  | { type: 'set-status'; value: string }
  | { type: 'set-priority'; value: IssuePriority }
  | { type: 'set-assignee'; userId: string | null }
  | { type: 'set-team'; teamId: string }
  | { type: 'set-project'; projectId: string | null }
  | { type: 'set-cycle'; cycleId: string | null }
  | { type: 'set-estimate'; estimate: number | null }
  | { type: 'set-due-date'; dueDate: number | null }
  | { type: 'add-label'; labelId: string }
  | { type: 'remove-label'; labelId: string }
  | { type: 'set-parent'; parentIssueId: string | null }
  | { type: 'archive' }

type BulkIssueMutationResult = {
  succeeded: Issue[]
  failed: Array<{ issueId: string; code: string; message: string }>
}
```

Offer an atomic mode where partial success would be surprising; default documented and consistent.

## 12. Inline issue property editing

Components under `issues/properties/`: status, priority, assignee, team, project, label, estimate, due-date, parent, cycle pickers. Requirements: optimistic update for scalars; rollback on failure; saving state only when useful; no page reload; identical picker logic across detail/list/board; keyboard-searchable; permission-aware disabled states; mobile sheet/popover; virtualize large sets.

12.1 Detail page: replace static metadata rows with interactive property buttons; restrained density. 12.2 List: status, priority, assignee, labels, optional due date interactive; title/body still opens issue. 12.3 Board: compact controls; context menu; command menu; drag/reorder where enabled — not every pixel a button.

## 13. Issue creation

13.1 Quick-create modal: title-first; team/status default from context; optional description, status, priority, assignee, project, labels, estimate, due date, parent, template; no dedicated page required.
13.2 Context inheritance: prefill from filters/group (project filter, board column status, assignee group, parent → sub-issue). Do not inherit filters not representable as a single value.
13.3 Drafts: Phase 1 local client draft scoped by org/user/context with explicit discard; later persistent cross-device drafts with expiry.
13.4 Create multiple: paste newline titles → preview → shared properties → atomic or per-row failures.
13.5 Templates: reuse existing 876 template system (title/description, type, status, priority, assignee, project, labels, estimate, custom fields, sub-issues if supported). No second template system.

## 14. Parent and sub-issues

14.1 Invariants (server-side): not own parent; no cycles; archived/deleted parents handled predictably; same tenant; explicit team/project mismatch policy; reparent preserves identity; removing parent never deletes child; atomic bulk reparent validates before mutating.
14.2 Scope compatibility: child inherits team and project at creation; may later move project if policy permits; reject cross-team parent/child initially.
14.3 Detail UI: sub-issue list with progress (e.g. 3 / 5 complete), inline create, create multiple, open child, inline status/assignee, drag reorder, context menu, hide completed, remove parent, move to another parent.
14.4 List/board display options: parents and sub-issues; top-level only; sub-issues only; issues with children; nest sub-issues; hide sub-issues.
14.5 Parent status automation via existing automation framework, configurable, off by default: all sub-issues complete → complete parent; parent completes → complete remaining children; parent cancels → optionally cancel children.

## 15. Relations and duplicate handling

15.1 Stored `{ sourceIssueId, targetIssueId, type: 'relates-to' | 'duplicates' | 'blocks' }`. Display: relates-to symmetric; blocks → "Blocks X" / "Blocked by Y"; duplicates → "Duplicate of X" / "Duplicated by Y".
15.2 Hardening: no self-relations; no exact duplicates; normalize symmetric relates-to; one canonical duplicate target per duplicate issue; efficient inverse lookup; events for add/remove.
15.3 Relation picker: Related to / Blocks / Blocked by / Duplicate of; search by identifier, title, project/team context, recent; exclude current; indicate already-related.
15.4 `markIssueDuplicate(duplicateIssueId, canonicalIssueId)`: validate; create/update duplicates relation; move duplicate to configured canceled/duplicate terminal state; preserve comments/activity/history; retain backlink; optionally transfer selected attachments but never silently destroy provenance; notify followers; emit `issue.duplicate_marked`; allow undo/reopen with explicit relation removal. Never delete duplicates.
15.5 Duplicate suggestions: Phase 1 title similarity, same project/team, open/recent weighted, keyword matching; later semantic/embedding with AI explanation. Advisory only.

## 16. Formal dependencies

Keep as own surface; detail shows Blocked by / Blocks with type and lag. Relation UI may offer "Also add as a scheduling dependency". When an upstream blocker resolves: recompute downstream blocked projection; publish update event; refresh views; optionally notify.

## 17. Comments, mentions, and activity

17.1 Unified chronological stream projecting events and comments (domain records may stay separate).
17.2 Normalized event taxonomy: issue.created, issue.title_changed, issue.description_changed, issue.status_changed, issue.priority_changed, issue.assignee_changed, issue.team_changed, issue.project_changed, issue.labels_changed, issue.estimate_changed, issue.due_date_changed, issue.parent_changed, issue.reordered, issue.relation_added, issue.relation_removed, issue.duplicate_marked, issue.archived, issue.restored; comment.created/updated/deleted; reminder.created/completed/deleted; development.linked/state_changed/unlinked; delivery.run_linked, delivery.execution_started/completed/failed, delivery.verification_completed. Structured metadata, not data in event names.
17.3 Actor presentation: user / agent / system; agent events show agent/harness, model, execution role, run/execution link. Never "System" when execution identity is known.
17.4 Mentions: comment creation, notifications, follower behavior, issue/user links, eventually agent mentions.
17.5 Reactions: optional follow-up, not required for first release.

## 18. Followers/subscriptions

Existing follower model. Assignee auto-follows; creator may; commenter may by preference; mentioned users notified without becoming permanent followers; explicit Follow/Unfollow; notifications per settings.

## 19. Reminders

Existing backend; issue actions: later today, tomorrow, next week, custom, relative to due date, remove. Display upcoming personal reminder subtly. Deliver through existing notification/inbox. No second reminder model.

## 20. Attachments and resources

20.1 Separate: attachments (uploaded files), resources (URLs/first-class references — design, document, dashboard, external ticket, customer request, other object), development links (branch, PR, commit, deploy). Don't overload one table unless the existing resource model supports it cleanly.
20.2 Compact resources section: drag/drop upload, paste URL, link preview, open/remove, permission checks, provenance for agent-added resources.

## 21. GitHub/development objects

Build on development-links; no GitHub-only FK cluster on Issue.
21.1 Provider-neutral naming (DevelopmentProvider, Repository, DevelopmentLink); GitHub first; GitLab/Bitbucket/self-hosted later.
21.2 Development panel: branch, PR (state, approvals, CI), commits, deployment.
21.3 Auto-linking from branch names, PR title/body, commit message, magic syntax, webhook metadata. Process integration events and persist normalized state; never scrape GitHub on read.
21.4 Git status automation via existing automation engine (branch created → assign/In Progress; PR opened → In Review; merged → Done; deploy → shipped), configurable per team/repository/branch.
21.5 Extend development-link metadata only as needed (provider, repo, branch, PR number, title, author, review state, checks summary, target branch, merge state, timestamps). Store the subset; deep-link to GitHub.

## 22. Agent executions as an issue-native capability

22.1 Human owner = assigneeUserId; agent delegate = delivery run + execution identity.
22.2 "Start work with agent": choose provisioned agent profile; issue context becomes execution input; create delivery/run association; show execution on issue; surface Live View/presence; structured activity; link resulting branch/PR/deploy; record verification; status automation only per policy.
22.3 Panel: compact running/completed summaries with Live View / delivery links.
22.4 Attribution: actorType = agent, actor/session identity, run ID, execution ID, request/correlation ID.
22.5 MCP parity: list/search, retrieve, create, update, labels, set parent, create sub-issue, relations, mark duplicate, comment, follow, reminder, development link — never bypass domain invariants.

## 23. Filters

23.1 Filter AST:

```ts
type IssueFilter =
  | {
      kind: 'condition'
      field: IssueFilterField
      operator: IssueFilterOperator
      value?: unknown
    }
  | { kind: 'group'; operator: 'and' | 'or'; children: IssueFilter[] }
```

23.2 Fields — core: team, status, priority, assignee, creator, project, goal, task list, cycle, type, work kind, labels, estimate, due/created/updated/completed date, parent/sub-issue state, has relations, relation type, blocked, archived. 876-specific: has development link, PR state, has active execution, agent/harness/model, delivery/run status, verification state, custom fields.
23.3 Operators: is, is not, is any of, is none of, contains any, contains all, is empty, is not empty, before, after, on, between, greater than, less than.
23.4 URL state: simple filters in URL; complex nested filters as compact serialized state or saved view ID.
23.5 Legacy params (status, priority, assignee, label, parent, project, team_id, q) keep working; translate server-side into the filter model.

## 24. Display options

```ts
type IssueDisplayOptions = {
  layout: 'list' | 'board'
  groupBy: ...
  subGroupBy?: ...
  orderBy: ...
  direction: ...
  showSubIssues: boolean
  showEmptyGroups: boolean
  properties: IssueDisplayProperty[]
}
```

Properties: identifier, status, priority, assignee, project, due date, estimate, labels, parent, sub-issue progress, development, agent execution, updated date. Persist per-user preference now; shared defaults for saved views later. Do not entangle with server filter semantics.

## 25. List view redesign

25.1 Row: checkbox, status, identifier, title, priority, assignee, due, PR; highlight; keyboard nav; checkbox on hover/focus; Shift range; right-click menu; inline property buttons; title opens; drag handle only in manual order.
25.2 Split detail: selection remains; up/down moves adjacent; filter state in URL; closing returns to same state; edits update both panes optimistically.
25.3 Mobile: title, identifier, status, one or two properties; long-press/overflow actions; explicit selection mode; bottom sheets.

## 26. Board view redesign

Same selection model, context menu, property actions as list; configurable properties; drag within group to reorder; drag across groups to update grouped field (status, priority); swimlanes later; create in column prefilled. Never infer a mutation from drag on non-editable/ambiguous grouping.

## 27. Issue detail redesign

Header (identifier/breadcrumbs, editable title, primary actions, overflow); Main (editable description, sub-issues, resources / development / agent work, activity + comments); Right rail / mobile sheet (status, priority, assignee, team, project, goal/task list/cycle, labels, estimate, due date, custom fields, parent). No giant edit form for routine edits; keep advanced edit route temporarily; in-place text; picker scalars; every mutation updates activity; mobile uses a details sheet.

## 28. Context menu

Open / Open in new tab / Copy link / Copy identifier; Set status / priority / Assign / labels / project / due date / estimate; Set parent / Create sub-issue / Add relation / Mark duplicate; Add reminder / Follow; Start work with agent / Copy branch name; Archive / Delete…. Bulk menus show only commands valid for all selected, or explain partial applicability.

## 29. Search and issue picker

Server-backed picker search. Ranking: exact identifier, identifier prefix, exact title, title prefix, fuzzy title, recently opened, same project/team boost. Results show identifier, title, status, project/team, optional assignee. Never load the whole workspace issue set for pickers.

## 30. Manual ordering

Formalize `position`: stable sortable key (fractional/lexicographic rank) rather than renumbering; move one or a block; list and board; keyboard reorder; server validates scope; concurrent reorders converge; compaction only when rank space exhausted. Manual order scope must be explicit (tenant + view grouping context or another canonical scope). If current position is global, audit before adding drag reorder.

## 31. Status/workflow handling

Workflow states are tenant-extensible; do not build new UI on the legacy fixed `ISSUE_STATUSES` enum. Team moves may invalidate status, type, labels, custom fields, project, automations — server-side team-move planner:

```ts
type TeamMovePreview = {
  targetTeamId: string
  mappedStatus?: string
  mappedType?: string
  removedLabelIds: string[]
  invalidCustomFields: string[]
  warnings: string[]
}
```

UI shows material changes before applying when data would be lost.

## 32. Activity, notifications, and automations

One canonical domain event per mutation; consumers: activity, notifications, automations, webhooks, analytics, progressive documentation, Git integration, agent orchestration. UI never creates activity records. Flow: UI/MCP/integration → domain mutation → DB transaction (issue change + activity event + outbox event) → async consumers. Use any existing outbox; no second event bus.

## 33. Undo

Phase 1 client-side undo for reversible scalars (priority, status, assignee, labels, estimate, due date, project when lossless, parent) via stored inverse mutation for a short window. Later server action receipts. No undo for delete, lossy team move, external Git mutations, propagated automation side effects.

## 34. API additions

```
PATCH  /v1/organizations/:org/issues/bulk
GET    /v1/organizations/:org/issues/search
GET    /v1/organizations/:org/issues/:issue/sub-issues
POST   /v1/organizations/:org/issues/:issue/sub-issues
POST   /v1/organizations/:org/issues/:issue/reorder
POST   /v1/organizations/:org/issues/:issue/mark-duplicate
GET    /v1/organizations/:org/issues/:issue/relations
POST   /v1/organizations/:org/issues/:issue/relations
DELETE /v1/organizations/:org/issues/:issue/relations/:id
GET    /v1/organizations/:org/issues/:issue/activity
```

Only add endpoints when generic ones cannot express the behavior safely (e.g. parent can stay on PATCH if invariants are enforced there).

## 35. SDK additions

`issues.bulkUpdate`, `issues.search`, `issues.markDuplicate`, `issues.reorder`; keep create/retrieve/update/list/archive/restore/delete/events.list; enhance issueRelations, issueDependencies, comments, reminders, developmentLinks. SDK mirrors the server API, not UI concepts.

## 36. API/MCP contract parity

| Capability       | Web | SDK          | MCP               | Webhook/integration |
| ---------------- | --- | ------------ | ----------------- | ------------------- |
| Create issue     | ✓   | ✓            | ✓                 | optional            |
| Update property  | ✓   | ✓            | ✓                 | ✓                   |
| Bulk update      | ✓   | ✓            | carefully scoped  | no                  |
| Set parent       | ✓   | ✓            | ✓                 | optional            |
| Relations        | ✓   | ✓            | ✓                 | optional            |
| Mark duplicate   | ✓   | ✓            | ✓                 | optional            |
| Comment          | ✓   | ✓            | ✓                 | ✓                   |
| Reminder         | ✓   | ✓            | optional          | no                  |
| Git link         | ✓   | ✓            | permission scoped | ✓                   |
| Start agent work | ✓   | internal SDK | MCP policy based  | no                  |

No MCP tool mutates storage directly.

## 37. Permissions

Vocabulary: issue.view, issue.create, issue.update, issue.assign, issue.move_team, issue.move_project, issue.relate, issue.mark_duplicate, issue.comment, issue.manage_followers, issue.archive, issue.delete, issue.start_agent, issue.link_development. Evaluated server-side for web, API, MCP, automations, integrations.

## 38. Database/migration strategy

Mostly additive. Likely: issue revision; picker/search/filter indexes; normalized event type constants; development-link provider metadata; possibly description revisions; saved views later. Avoid: recreating issue table, replacing identifiers, merging relation/dependency tables, replacing reminders/comments/development links, parallel label/workflow systems, switching storage. Indexes to audit: tenant+identifier; tenant+team+status; tenant+project+status; tenant+assignee+status; tenant+priority; tenant+parent_issue_id+position; tenant+updated_at; tenant+due_date; relation source/target; dependency predecessor/successor; development link work_item_id; comment issue_id+created_at; event issue_id+created_at. Use query plans before adding indexes.

## 39. Description history

Later phase: `issue_description_revisions(id, issue_id, revision, content, content_format, actor_type, actor_id, created_at)`; list/diff/restore with attribution. Reuse rich-document revision infrastructure if it exists.

## 40. Performance requirements

Cached picker metadata; instantaneous optimistic mutations; no full navigation on filter change; debounced server-backed picker; no N+1 per row; one-call bulk; lazy panels; cursor pagination; normalized shared list/board cache; narrow invalidation. TanStack Query keys if used: issues.list(filter), issues.detail(id), issues.subIssues(id), issues.relations(id), issues.activity(id), issues.development(id), issues.agentWork(id).

## 41. Accessibility requirements

WCAG 2.2 AA: full keyboard; visible focus; no traps; semantic selection; aria-selected; menu roles; labeled pickers; screen-reader announcements after inline mutation; touch targets; nothing hover-only; color not sole indicator; keyboard alternative to drag; selection count announced; errors associated with controls.

## 42. Testing strategy

42.1 Domain/unit: parent cycles, self-parent, relation direction, duplicate semantics, blocked projection, team move mapping, bulk validation, permissions, events, attribution, concurrency, automation publication.
42.2 Contract per endpoint: auth, tenant isolation, success, validation, permission errors, stale revision, pagination, filter compatibility, bulk partial/atomic.
42.3 UI components: issue-list, issue-board, issue-detail plus pickers, command registry, context menu, selection provider, bulk bar, keyboard nav, sub-issue list, relation picker, duplicate dialog, reminder picker, development panel, agent panel, filter builder, display options.
42.4 Browser/integration flows (20): create from anywhere; inline status; inline assignee; multi-select 3 and bulk-prioritize; shift range; keyboard-only update; create sub-issue; reparent; prevent cyclic parent; mark duplicate; add/remove blocker; reminder; comment + mention; link PR; Git event updates status; start agent work; execution in activity; split view next item; filters survive detail open/close; mobile selection/bulk.
42.5 Cross-surface parity tests: same command from detail, list, board, bulk, command menu, MCP.

## 43. Telemetry

Events: issue_created, issue_property_changed, issue_bulk_updated, issue_selected, issue_command_invoked, issue_subissue_created, issue_reparented, issue_relation_created, issue_marked_duplicate, issue_reminder_created, issue_development_linked, issue_agent_started, issue_filter_applied, issue_view_changed. Never send description, comment, attachment content, transcripts, or secrets.

## 44. Implementation sequence

- **Phase 0 — Baseline, invariants, parity spec.** Re-check main; map Issue API/schema; DB tables/indexes; route handlers in apps/projects-api; MCP tools in apps/projects-mcp; data-fetching in apps/projects; permissions; event/outbox; follower/attachment/activity; legacy status usages; position semantics; team/project invariants; feature flags; one parity matrix. Deliverable `docs/issues/linear-parity-baseline.md`. Acceptance: every feature marked existing/partial/missing; no new table duplicates a capability.
- **Phase 1 — Mutation core and concurrency.** Centralize validation; revision; normalized events; attribution; automation publication; blocked refresh; compatibility validation; SDK revision + expected revision; UI mutation hooks and optimistic rollback. Acceptance: two clients or human + agent cannot silently overwrite.
- **Phase 2 — Shared commands and property pickers.** Registry, context, all pickers; detail rail first, then list, then board; Edit route remains. Acceptance: all common scalars editable in context.
- **Phase 3 — Selection, context menus, bulk.** Highlight, provider, checkboxes, Shift, keyboard selection, select visible, context menu, bulk toolbar, bulk API, SDK bulk. Acceptance: from a 100-item filtered list, bulk-change status/priority/assignee/labels/project/estimate/due date.
- **Phase 4 — Parent/sub-issue maturity.** Cycle prevention, validation, child listing, stable reorder, compatibility rules, events; UI create/create multiple/inline edit/progress/hide completed/reparent/remove/bulk parent/nesting; optional auto-close automations.
- **Phase 5 — Relations, blocking, duplicates.** Hardening, inverse queries, duplicate action, blocked rules, events; relation section/picker/rendering, duplicate banner, backlink, suggestions.
- **Phase 6 — Advanced filtering and display.** AST, legacy translation, new filters, index audit; filter builder, nested AND/OR, URL state, display properties, grouping, ordering, sub-issue visibility, empty groups. Acceptance: "Open Platform issues assigned to me where priority is urgent OR due within seven days, excluding sub-issues with active agent executions" shareable.
- **Phase 7 — Creation workflow and templates.** Global create, modal, context defaults, local drafts, create multiple, template picker, sub-issue composer, duplicate suggestions while typing.
- **Phase 8 — Comments, activity, followers, reminders, resources.** Projected timeline, actor rendering, mentions, follow, notifications, reminder action, attachments/resources, agent/Git entries, event taxonomy.
- **Phase 9 — GitHub/development parity.** Provider-neutral panel, webhook normalization, linking, auto-linking, PR state/review/checks, repository/branch automation, copy branch name, open PR/deploy.
- **Phase 10 — Agent execution integration.** Start work command, issue→run linking, execution summary, Live View link, harness/model/role, verification, Git links, activity, status policy, MCP parity.
- **Phase 11 — Ordering, keyboard polish, undo, performance.** Rank semantics, drag/keyboard reorder, undo, shortcut help, cache optimization, virtualization, picker performance, a11y, mobile.
- **Phase 12 — Saved views readiness and cleanup.** Serialize filter/display state; versioned view query schema; remove obsolete Edit-route deps; deprecate shims; remove duplicate UI logic; docs; final matrix review.

## 45. Recommended PR breakdown

1. Issue parity baseline and invariants
2. Issue revisions and mutation service
3. Shared issue commands and property controls
4. Inline editing on issue detail
5. Inline editing on issue lists and boards
6. Issue selection and keyboard navigation
7. Bulk issue mutation API and toolbar
8. Sub-issue hierarchy hardening
9. Sub-issue creation, reparenting, and ordering UI
10. Relations and duplicate workflow
11. Advanced issue filter model
12. Issue filter/display controls
13. Fast issue creation and drafts
14. Issue activity/collaboration consolidation
15. Issue reminders/followers/resources
16. Development object integration
17. GitHub workflow automations
18. Issue-native agent execution
19. MCP parity and agent-safe issue actions
20. Keyboard, undo, performance, accessibility polish
21. Compatibility cleanup and docs

Combine where small; keep domain changes separate from broad visual rewrites.

## 46. Exact current files likely to evolve

Contracts/SDK: `packages/projects/src/types.ts`, `packages/projects/src/resources/{issues,issue-relations,issue-dependencies,comments,reminders,development-links}.ts`, plus follower, attachment, activity, workflow, automation, issue-delivery resources. UI: `packages/projects-ui/src/{issue-list.tsx,issue-board.tsx,issue-detail.tsx,issue-grouping.ts,status-options.ts,status-badges.tsx,priority-badges.tsx}`, `collaboration/*`, `richdoc/*`, `automation/*`, `templates/*`. App surfaces: `apps/projects`, `apps/projects-api`, `apps/projects-mcp` — Phase 0 resolves precise route/tool files at the current commit; do not rely on old monorepo paths.

## 47. Acceptance criteria for the entire initiative

- Core editing: title, description, status, priority, assignee, team/project, labels, estimate, due date inline; custom fields remain supported.
- List/board: highlight/navigation; single, multi, Shift range, select visible; context menu; bulk; board/list core action parity; manual reorder where enabled; mobile equivalent.
- Hierarchy: create sub-issue; create multiple; reparent; remove parent; reorder siblings; bulk set parent; no cycles; parent progress; parent/sub-issue filters.
- Relations: related-to; blocks/blocked-by; duplicate-of; duplicate preserves provenance; trustworthy blocked; dependencies separate.
- Collaboration: comments first-class; mentions notify; follow/unfollow; remind-me; attachments/resources visible; human/agent/system distinguishable; development activity coherent.
- Git/development: branches, PRs, commits, deployments link; Git activity drives configured workflow; no N+1 external fetches.
- Agents: start from issue; run/execution linked; harness/model shown; Live View reachable; PR result; verification; attribution; MCP observes same invariants.
- Filtering/display: AND/OR; flat URLs compatible; shareable state; configurable properties; grouping; ordering; sub-issue visibility; Saved Views ready.
- Engineering quality: no unnecessary parallel model; no duplicate reminders/comments/labels/workflow; concurrency-safe; bulk not N client mutations; server-enforced permissions; normalized events; a11y passes; web/API/MCP parity tests; acceptable performance.

## 48. Explicitly out of scope

Full Triage; full Saved Views; Initiatives/Goals redesign; Cycles redesign; milestone vocabulary redesign; GitHub code-review clone; customer request CRM; project updates; progressive documentation redesign; Teams redesign beyond Issue requirements; notifications/inbox redesign beyond Issue integration; global agent provisioning redesign.

## 49. Product choices to lock (recommended defaults)

1. Multiple human assignees? No — one owner; followers and agent delegation separate.
2. Team required? Yes for new issues after backfill/defaults; legacy compatibility during migration.
3. Does `blocks` create a schedule dependency? No; explicit conversion.
4. Marking duplicate? Terminal/canceled state + duplicate relation; never delete.
5. Move duplicate attachments? Not silently in first implementation.
6. Cross-team sub-issues? No initially.
7. Sub-issue inheritance? Team, project, priority, optionally active cycle at creation; labels only via template/default.
8. Remove Edit route? Not initially.
9. Atomic bulk? Atomic by default for homogeneous property updates; structured failures across integration boundaries.
10. Agents auto-change status? Only through explicit automation/policy.

## 50. First implementation slice

Slice A: revision/concurrency; common mutation service; shared commands; status/priority/assignee/labels/due-date/estimate pickers; inline detail editing; normalized activity events.
Slice B: list highlight/selection; context menu; inline list edits; bulk API; bulk toolbar; keyboard navigation.

## 51. Definition of done

Users manage issues with Linear-class speed, composability and maturity — direct manipulation, keyboard control, bulk operations, hierarchy, relations, filters, collaboration, development context — while 876 keeps its own architecture and extends the model with first-class agent execution and delivery provenance. Fewer duplicated concepts, not more. "Linear-grade issue management as the work-management foundation beneath 876's agent-native delivery system."
