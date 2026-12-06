# Ideas and Research workspace

## Summary

This draft plan designs an Ideas and Research workspace in 876 Projects so the owner, team members, and agents can capture thoughts, gather research around them, and promote ready ideas into real work (an Issue, a Goal, or a Plan) with one click.

It fulfills Goal `ideas` ("Ideas separate from Issues"), Issue `PROJ-426` ("Idea records separate from Issues"), and Issue `PROJ-427` ("Research records linked to Ideas, Decisions and Plans"). It evolves the existing `captures` module (`apps/api/src/modules/captures/`) into Ideas, adds first-class Research records that stay out of Issue counts and worker queues, and wires full API, SDK, MCP, CLI, and UI support.

All Decisions in this plan are **proposed** for orchestrator and owner review before implementation begins.

## Problem and owner goals

Today, thoughts brainstormed with an agent either sit in chat transcripts, get filed as premature Issues that clutter open counts and worker queues, or land in the minimal `/inbox` Captures table (`projects_captures`), which supports only flat inbox items and a single `promotedIssueId` link. Meanwhile, research conducted by humans or workers (such as competitor audits of Linear, Notion, Zoho Projects, and Zoho Bigin) lives only as markdown files in `plans/<slug>/reports/` or free-text Execution Reports on a Run, so it cannot be discovered, attached to an unpromoted Idea, or reused across Decisions and Plans.

Owner goals:

- Capture an Idea with minimal friction (title, short brief, optional Project) from web, mobile, MCP, or CLI.
- Return later to browse all captured ideas, refine them, and attach research without them appearing in Issue counts, Goal progress, Cycle velocity, or worker execution queues.
- Gather Research (questions, scope, sources, findings, limitations, recommendations) next to Ideas, and attach worker research reports with unverified claims clearly marked.
- Promote an Idea with one click ("Work on this") into an Issue, a Goal, or a Plan, copying context and linking attached research while keeping the Idea intact.
- Turn proposed Issues inside a research report into real Issues in one step.

Seed ideas recorded on Goal `ideas` (`2026-12-01`) to validate the design:

- Agents talking to each other through the live view (requires security research first).
- Application-specific provisioning profiles per industry.
- Automatic recurring card payments.

## Existing code and overlap

The table below summarizes inspected code areas and how each overlaps with Ideas and Research.

| Area | Inspected paths | What exists today | Overlap and reuse |
| --- | --- | --- | --- |
| Captures | `apps/api/prisma/schema/capture.prisma`, `apps/api/src/modules/captures/captures.routes.ts`, `apps/api/src/modules/captures/captures.schemas.ts`, `apps/api/src/modules/captures/captures.service.ts`, `apps/api/src/modules/captures/captures.repository.ts`, `sdk/src/resources/captures.ts`, `src/app/(app)/inbox/page.tsx` | Minimal inbox (`projects_captures`) with statuses `inbox`, `promoted`, `discarded`, sources `mcp`, `web`, `mobile`, `POST /:captureId/promote` (creates an Issue), and a stub `POST /:captureId/plan` that creates a Plan with hardcoded `{ title: 'Capture', body: 'Capture' }`. `/inbox` already labels the column `Idea`. | Direct predecessor. Proposed Decision `D01` evolves `captures` into `ideas` with compatibility aliases rather than running two parallel inbox systems. |
| Agent capture | `apps/api/src/modules/agent-capture/agent-capture.routes.ts` | Delivery artifact capture for worker transcripts and traces on a Run (`/delivery/agent-artifacts/captures`). | Name overlap only. Unrelated to Idea capture; do not touch. |
| Suggestions | `apps/api/src/modules/suggestions/suggestions.routes.ts`, `apps/api/src/modules/suggestions/suggestions.schemas.ts` | `GET /suggestions/next-issues` recommends the next Issue to work on. | Name overlap only. Unrelated to feature ideas; do not touch. |
| Plans and Plan Artifacts | `apps/api/prisma/schema/plans.prisma`, `apps/api/src/modules/plans/plans.schemas.ts`, `apps/api/src/modules/plans/plans.service.ts`, `apps/api/src/modules/plan-artifacts/plan-artifacts.schemas.ts` | `Plan` with `PlanRevision`, `PlanAssociation` (polymorphic `targetType`/`targetId`), `PlanDocument`, `Decision`, and versioned `plan-artifacts`. `plans.repository.ts` already resolves `Capture` titles for associations. | Reuse `PlanAssociation` to link promoted Plans back to Ideas and Research. Reuse `create` in `plans.service.ts` during promotion. |
| Issues | `apps/api/src/modules/issues/issues.schemas.ts` | `Issue` supports `typeKey` and `workKind` (including `investigation`), labels, custom fields, and `clientVisible`. | Target of Idea and Research promotion. Ideas and Research must remain outside `Issue` queries so Issue counts and worker queues stay clean. |
| Goals and Initiatives | `apps/api/src/modules/work-structure/index.ts`, `apps/api/src/modules/initiatives/initiatives.schemas.ts` | Goals live under `work-structure` (`goal-details`, `goal-planning`, `goal-list`); Initiatives live under `initiatives`. | Target of Idea promotion ("Work on this" -> Goal) and optional pre-promotion link. |
| Discussions and Comments | `apps/api/src/modules/discussions/discussions.schemas.ts`, `apps/api/src/modules/comments/comments.schemas.ts` | Project Discussions (`discussions` + `posts` with `markdown`/`richdoc` and `authorExecutionId`) and Issue Comments (`comments` bound to `issueRef`). | Reuse the `markdown`/`richdoc` content contract for Idea and Research comments without altering `Issue` comment foreign keys (`D07`). |
| Record Attachments and Reactions | `apps/api/src/modules/record-attachments/record-attachments.schemas.ts`, `apps/api/src/modules/reactions/reactions.schemas.ts` | Canonical Storage-backed attachments for `project`, `goal`, `task-list`, `issue`, `comment`; emoji reactions for `issue_comment`, `status_update`, `status_update_comment`, `discussion_post`. | Extend both enums with `idea` and `research` (`idea_comment` for reactions) instead of building separate upload or voting systems (`D07`). |
| Glossary and Knowledge | `apps/api/src/modules/glossary/glossary.routes.ts`, `GLOSSARY.md` | Organization glossary terms and Git-synced knowledge sources gated by `documentation` module. | Add `Idea` and `Research` terms to `GLOSSARY.md` once Decisions are accepted. |
| Module state and Agent config | `apps/api/src/modules/module-state/module-state.service.ts`, `sdk/src/settings-catalog.ts`, `sdk/src/product/modules.ts`, `apps/api/src/modules/agent-configuration/agent-configuration.service.ts`, `mcp/src/feature-policy.ts` | `PROJECTS_MODULES` defines toggleable modules; `agent-configuration` gates agent features (`captures: true` today). | Add optional `ideas` module to `PROJECTS_MODULES` and gate agent tools via `agent-configuration` (`D05`). |
| MCP and CLI | `mcp/src/operations/catalog.ts`, `cli/src/cli.ts`, `cli/src/integration/commands.ts` | MCP routes operations through `projects_read`, `projects_write`, and `projects_workflow` (already has `capture.create`, `capture.list`, `capture.promote`, `capture.develop_into_plan`). `eight76` CLI has integration and daemon commands. | Register `idea.*` and `research.*` MCP operations and add `eight76 idea` / `eight76 research` subcommands. |

### Unread areas

The following files were listed in scope or related to overlap but were **not read** during this draft; the implementing orchestrator should inspect them before writing Phase Briefs:

- `src/features/projects/components/captures-data.tsx` and other UI components under `src/features/` (outside scope).
- `apps/api/src/modules/templates/` and `apps/api/src/modules/custom-modules/` (directory listings checked; implementations unread).
- `apps/api/src/modules/custom-fields/` (directory listing checked; implementation unread).
- `apps/api/src/modules/work-structure/goal-details.service.ts` and `goal-planning.service.ts` (index checked; implementations unread).
- `apps/api/src/modules/plans/plans.service.ts` lines 101-1641 and `plans.repository.ts` (only lines 1-100 of `plans.service.ts` read).
- `mcp/src/handlers.ts` and `mcp/src/planning-tools.ts` (matched via grep; full files unread).
- `cli/src/cli.ts` lines 121-2851 (command dispatch unread).
- `apps/api/prisma/schema/issue.prisma`, `work-structure.prisma`, and `delivery.prisma` (unread).

## Concepts

### Idea

An **Idea** is a lightweight record of a possible feature, improvement, product direction, or bug thought that is not yet committed delivery work.

- Minimum required fields to capture: `title` and Organization context (`brief` and `projectId` optional at capture, though the UI encourages a short brief and Project hint).
- Never counted in open Issue metrics, Goal completion rollups, Cycle scope, or daemon worker queues.
- States and lifecycle:
  - `captured`: Newly logged thought from web, mobile, CLI, or an agent.
  - `exploring`: Actively being refined, discussed, or backed by Research.
  - `promoted`: Linked to at least one real Issue, Goal, or Plan via "Work on this". The Idea remains readable and linked.
  - `parked`: Intentionally set aside for later (or closed without promoting). Replaces `discarded` from `Capture`.
- Transitions: Any state can move to `exploring` or `parked`; `captured`, `exploring`, or `parked` can promote to `promoted`. Promoting an already-`promoted` Idea adds another promotion link without losing earlier links.

### Research

A **Research** record is a structured investigation (question, scope, sources, findings, limitations, recommendation) that gathers evidence before or during planning.

- Matches the Research template in `.agents/rules/projects/templates.md`.
- Lives alongside Ideas, not inside `Issue` counts or worker queues (`D02`).
- States and lifecycle:
  - `open`: Question defined, investigation not started.
  - `in-progress`: Active investigation by a human or worker.
  - `complete`: Findings and recommendation recorded.
  - `archived`: Superseded or no longer relevant.
- Can exist standalone (for example, a competitor analysis) or linked to one or more Ideas, Decisions, Plans, Goals, or Issues.
- Worker Execution Reports can attach to a Research record, storing structured findings with explicit verification status (`verified`, `unverified`, `contradicted`) and optional proposed Issues ready for one-click creation.

### How Idea and Research relate

- One Idea can link to zero, one, or many Research records (many-to-many).
- One Research record can inform multiple Ideas, Decisions, Plans, Goals, and Issues.
- When an Idea is promoted to an Issue, Goal, or Plan, its linked Research records are carried forward as links on the created record so evidence is never orphaned.

## Data model

All new tables use the `projects_` prefix, `tenantId` scoping, and `BigInt` Unix-second timestamps matching `apps/api/prisma/schema/capture.prisma` and `plans.prisma`.

### `projects_ideas` (`Idea`)

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `String @id` | Prefixed ID (`idea_...`) |
| `tenantId` | `String` | Organization tenant ID |
| `key` | `String` | Human-readable Organization key (for example `IDEA-42`), unique per `tenantId` |
| `projectId` | `String?` | Optional Project hint (`D03`) |
| `teamId` | `String?` | Optional Team hint |
| `title` | `String` | Plain sentence-case title, max 300 chars |
| `brief` | `String?` | Short description or markdown body, max 20,000 chars |
| `status` | `String` | `captured` \| `exploring` \| `promoted` \| `parked` |
| `source` | `String` | `web` \| `mobile` \| `mcp` \| `cli` \| `api` |
| `tags` | `String[]` | Free-form theme/tag slugs (or join table to Labels; see Open questions) |
| `priorityHint` | `String?` | Optional rough signal: `low` \| `medium` \| `high` (distinct from Issue priority) |
| `createdByUserId` | `String?` | Human author |
| `createdByExecutionId` | `String?` | Agent Execution that captured the Idea |
| `originIssueId` | `String?` | Optional Issue the agent was working on when the Idea arose |
| `originRunId` | `String?` | Optional Run where the Idea arose |
| `archivedAt` | `BigInt?` | Soft archive timestamp |
| `createdAt` | `BigInt` | Unix seconds |
| `updatedAt` | `BigInt` | Unix seconds |

Indexes: `(tenantId, status, updatedAt)`, `(tenantId, projectId, status)`, unique `(tenantId, key)`.

### `projects_idea_promotions` (`IdeaPromotion`)

Tracks every promotion target created from or linked to an Idea (`D04`).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `String @id` | Prefixed ID (`iprm_...`) |
| `tenantId` | `String` | Organization tenant ID |
| `ideaId` | `String` | FK to `projects_ideas.id` (`onDelete: Cascade`) |
| `targetType` | `String` | `issue` \| `goal` \| `plan` |
| `targetId` | `String` | Target Issue, Goal, or Plan ID |
| `promotedByUserId` | `String?` | Human who clicked "Work on this" |
| `promotedByExecutionId` | `String?` | Agent Execution if promoted via MCP/CLI |
| `createdAt` | `BigInt` | Unix seconds |

Constraints and indexes: unique `(ideaId, targetType, targetId)`, index `(tenantId, targetType, targetId)`.

### `projects_research` (`Research`)

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `String @id` | Prefixed ID (`rsch_...`) |
| `tenantId` | `String` | Organization tenant ID |
| `key` | `String` | Human-readable key (for example `RES-12`), unique per `tenantId` |
| `projectId` | `String?` | Optional Project scope (`D03`) |
| `title` | `String` | Question or topic title, max 300 chars |
| `status` | `String` | `open` \| `in-progress` \| `complete` \| `archived` |
| `topic` | `String?` | Short topic slug or category (for example `competitors`, `security`, `pricing`) |
| `question` | `String?` | Core question being investigated |
| `scope` | `String?` | Boundaries of the research |
| `sourcesJson` | `Json?` | Structured list of `{ title, url?, ref?, note? }` |
| `findingsMarkdown` | `String?` | Summary narrative of findings |
| `findingsJson` | `Json?` | Structured claims: `[{ id, claim, verificationState: 'verified' \| 'unverified' \| 'contradicted', evidence? }]` |
| `limitations` | `String?` | Gaps, assumptions, and what was not checked |
| `recommendation` | `String?` | Recommended path forward |
| `ownerUserId` | `String?` | Human owner |
| `createdByUserId` | `String?` | Human creator |
| `createdByExecutionId` | `String?` | Agent Execution creator |
| `createdAt` | `BigInt` | Unix seconds |
| `updatedAt` | `BigInt` | Unix seconds |

Indexes: `(tenantId, status, updatedAt)`, `(tenantId, projectId, status)`, `(tenantId, topic)`, unique `(tenantId, key)`.

### `projects_research_links` (`ResearchLink`)

Polymorphic link table connecting Research to Ideas, Decisions, Plans, Goals, and Issues.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `String @id` | Prefixed ID (`rlnk_...`) |
| `tenantId` | `String` | Organization tenant ID |
| `researchId` | `String` | FK to `projects_research.id` (`onDelete: Cascade`) |
| `targetType` | `String` | `idea` \| `decision` \| `plan` \| `goal` \| `issue` |
| `targetId` | `String` | ID of the linked record |
| `relation` | `String` | `supports` \| `informs` \| `blocks` \| `spawned` |
| `createdAt` | `BigInt` | Unix seconds |

Constraints and indexes: unique `(researchId, targetType, targetId, relation)`, index `(tenantId, targetType, targetId)`.

### `projects_research_reports` (`ResearchReport`)

Attaches worker research reports to a Research record (`D06`).

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `String @id` | Prefixed ID (`rrpt_...`) |
| `tenantId` | `String` | Organization tenant ID |
| `researchId` | `String` | FK to `projects_research.id` (`onDelete: Cascade`) |
| `runId` | `String?` | Optional Run ID |
| `executionId` | `String?` | Optional worker Execution ID |
| `executionReportId` | `String?` | Optional Execution Report ID |
| `title` | `String` | Report title |
| `bodyMarkdown` | `String` | Full markdown report |
| `claimsJson` | `Json?` | Extracted claims with `verificationState` |
| `proposedIssuesJson` | `Json?` | `[{ id, title, summary, typeKey?, promotedIssueId? }]` |
| `createdAt` | `BigInt` | Unix seconds |

### `projects_idea_comments` (`IdeaComment`)

Lightweight comment thread for both `idea` and `research` targets (`D07`), reusing the `markdown`/`richdoc` contract from `apps/api/src/modules/comments/comments.schemas.ts`.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | `String @id` | Prefixed ID (`icmt_...`) |
| `tenantId` | `String` | Organization tenant ID |
| `targetType` | `String` | `idea` \| `research` |
| `targetId` | `String` | Idea or Research ID |
| `body` | `String` | Markdown body |
| `contentFormat` | `String` | `markdown` \| `richdoc` |
| `contentJson` | `Json?` | Optional richdoc payload |
| `authorUserId` | `String?` | Human author |
| `authorExecutionId` | `String?` | Agent Execution author |
| `createdAt` | `BigInt` | Unix seconds |
| `updatedAt` | `BigInt` | Unix seconds |

Attachments and reactions reuse `record-attachments` (adding `idea` and `research`) and `reactions` (adding `idea` and `idea_comment`) per `D07`.

## Screens

All routes follow the existing `src/app/(app)/` layout patterns (`Page`, `ResourceToolbar`, `ViewHeading`, `DataTableSkeleton` as seen in `src/app/(app)/inbox/page.tsx`).

1. **Ideas list (`/ideas` and `/projects/[projectId]/ideas`)**
   - Default view: filter tabs by state (`Captured`, `Exploring`, `Promoted`, `Parked`, `All`), Project filter, tag/theme filter, source badge (`web`, `mobile`, `agent`), search input, and saved views.
   - Columns: Key + Title, State badge, Project hint, Research count, Reactions/votes count, Promoted links (chips to Issue/Goal/Plan), Updated date.
   - Inline "Work on this" quick action on row hover and a primary "New idea" button.
   - Existing `/inbox` redirects to `/ideas?status=captured` (`D01`).

2. **Ideas board by state (`/ideas?view=board`)**
   - Four columns: `Captured`, `Exploring`, `Promoted`, `Parked`.
   - Drag-and-drop between `Captured`, `Exploring`, and `Parked`. Dropping onto `Promoted` opens the promotion dialog instead of silently mutating status without a target.
   - Cards show title, Project pill, research count badge, reaction count, and agent-captured indicator when `createdByExecutionId` is present.

3. **Quick capture modal and mobile quick add (`/ideas/new` and global shortcut)**
   - Triggered from global top-bar button, keyboard shortcut, or mobile bottom action bar.
   - Minimal form: Title (required), Brief (optional textarea), Project selector (optional, pre-filled when inside a Project), and optional "Needs research" toggle (sets initial state to `exploring` and offers to open a linked Research stub).
   - Mobile layout: single-column sticky-bottom sheet with large touch targets, voice-dictation friendly textarea, and instant submit that stays in capture mode for rapid brainstorming.

4. **Idea detail (`/ideas/[ideaId]`)**
   - Header: editable Title, State selector, Project/Team selector, Tags, Priority hint, Reactions bar, and primary **"Work on this"** button.
   - Main column: editable Brief (markdown/richdoc), **Linked Research** section (inline cards showing status, verified/unverified finding counts, and "Add research" / "Link existing research" actions), **Attachments** (files and screenshots), and **Comments** thread (showing human and agent comments).
   - Sidebar: **Promoted work** (live status chips for every linked Issue, Goal, or Plan), Origin metadata (captured by user or agent Execution, origin Issue/Run link if captured mid-work), Created/Updated timestamps.

5. **Promotion dialog ("Work on this")**
   - Opens from Idea detail or list row.
   - Target picker: **Issue** (default), **Goal**, or **Plan**.
   - Pre-fills Title and Brief from the Idea; lets the user pick Target Project (required for Issue/Plan if Idea had none), Issue type/status/priority/Goal (for Issue), or Plan kind (for Plan).
   - Checkbox (on by default): **Link attached Research records** (and copy a summary of findings into the new Issue/Plan description).
   - Checkbox (on by default): **Keep Idea linked and mark Promoted**.
   - Confirm creates the target, records `IdeaPromotion`, links Research, and offers a direct link ("Open PROJ-512") or stay on the Idea.

6. **Research list and detail (`/research`, `/projects/[projectId]/research`, `/research/[researchId]`)**
   - List: filters by `status`, `topic`, `projectId`, and linked record type, plus saved views (matching `PROJ-427`).
   - Detail: structured sections matching the Research template (Question, Scope, Sources, Findings with verified/unverified/contradicted badges, Limitations, Recommendation), **Linked records** (Ideas, Decisions, Plans, Goals, Issues), **Attached worker reports** (expandable markdown with one-click **"Create Issue"** buttons next to each proposed Issue), Attachments, and Comments.

## SDK, API, MCP and CLI surface

### REST API (`apps/api/src/modules/ideas/`)

Mounted under `/v1/organizations/:organizationId` in `apps/api/src/http/routes.ts`, gated by `requireModules('ideas')`:

- **Ideas**
  - `GET /ideas` (query: `status`, `projectId`, `tag`, `source`, `q`, `limit`, `starting_after`)
  - `POST /ideas`
  - `GET /ideas/:ideaRef` (accepts `idea_...` or `IDEA-N`)
  - `PATCH /ideas/:ideaRef`
  - `POST /ideas/:ideaRef/promote` (body: `{ targetType: 'issue' | 'goal' | 'plan', projectId?, title?, body?, typeKey?, status?, goalId?, linkResearch?: boolean, copyResearchSummary?: boolean }`)
  - `POST /ideas/:ideaRef/park`
  - `DELETE /ideas/:ideaRef` (archive or hard delete)
  - `GET /ideas/:ideaRef/comments`, `POST /ideas/:ideaRef/comments`
- **Research**
  - `GET /research` (query: `status`, `topic`, `projectId`, `targetType`, `targetId`, `q`, `limit`, `starting_after`)
  - `POST /research`
  - `GET /research/:researchRef` (accepts `rsch_...` or `RES-N`)
  - `PATCH /research/:researchRef`
  - `POST /research/:researchRef/links` and `DELETE /research/:researchRef/links/:linkId`
  - `POST /research/:researchRef/reports` (attach worker research report)
  - `POST /research/:researchRef/reports/:reportId/proposed-issues/:proposedId/promote` (create Issue in one step)
  - `GET /research/:researchRef/comments`, `POST /research/:researchRef/comments`
- **Compatibility aliases** (`D01`): keep `/captures` routes forwarding to the Ideas service for one release cycle.

### SDK (`sdk/src/resources/ideas.ts`, `sdk/src/resources/research.ts`)

- Add `client.ideas` (`list`, `get`, `create`, `update`, `promote`, `park`, `remove`, `listComments`, `createComment`) and `client.research` (`list`, `get`, `create`, `update`, `link`, `unlink`, `attachReport`, `promoteProposedIssue`) to `sdk/src/client.ts`.
- Keep `client.captures` (`sdk/src/resources/captures.ts`) as a deprecated alias during transition.
- Export Zod schemas and types from `sdk/src/contracts.ts` (or dedicated `sdk/src/ideas.ts` and `sdk/src/research.ts`).

### MCP (`mcp/src/operations/catalog.ts`, `mcp/src/handlers.ts`)

Register under the existing consolidated MCP tools (`projects_read`, `projects_write`, `projects_workflow`):

- `projects_read`:
  - `resource: "idea"` (`get`, `list`, `search`)
  - `resource: "research"` (`get`, `list`, `search`)
- `projects_write`:
  - `resource: "idea"` (`create`, `update`, `park`, `comment`)
  - `resource: "research"` (`create`, `update`, `link`, `unlink`, `attach_report`, `comment`)
- `projects_workflow`:
  - `idea.promote` (supports `dryRun`, creates Issue/Goal/Plan, links Research)
  - `research.promote_issue` (turns a proposed Issue from a research report into a real Issue)
- Keep `capture.create`, `capture.list`, `capture.promote`, and `capture.develop_into_plan` mapped to `idea.*` until callers migrate.

### CLI (`cli/src/`)

Add lightweight commands to `eight76`:

- `eight76 idea add "<title>" [--brief "<text>"] [--project <key>] [--tag <tag>]`
- `eight76 idea list [--status captured|exploring|promoted|parked] [--project <key>]`
- `eight76 idea promote <idea-ref> --to issue|goal|plan [--project <key>]`
- `eight76 research add "<title>" [--question "<text>"] [--idea <idea-ref>] [--project <key>]`
- `eight76 research list [--status open|in-progress|complete] [--topic <slug>]`
- `eight76 research attach-report <research-ref> --file <path>`

## Promotion flow

When a user clicks **Work on this** (or calls `idea.promote`):

1. **Validate permissions and target module**: verify `ideas.promote` plus the target module (`issues`, `goals`, or `plans`) and write permission (`issues.create`, `goals.create`, or `plans.write`) and Project write scope (`resolveProjectScope`) when a Project is specified.
2. **Compose target content**:
   - Title defaults to `idea.title` (editable in dialog).
   - Body starts with `idea.brief`. When `copyResearchSummary` is enabled and linked Research records exist, append a `## Linked research` section listing each Research key, title, and recommendation (marking any unverified findings clearly).
3. **Create target record**:
   - `issue`: calls `issues.create(...)` (`apps/api/src/modules/issues/index.ts`), passing `projectId`, `typeKey`, `status`, `goalId`, and `creatorUserId`.
   - `goal`: calls the Goals create service in `apps/api/src/modules/work-structure/`, passing `projectId` (optional) and description.
   - `plan`: calls `plans.create(...)` (`apps/api/src/modules/plans/index.ts`), replacing the stub `{ title: 'Capture', body: 'Capture' }` handler in `captures.routes.ts`.
4. **Link and preserve**:
   - Insert `IdeaPromotion(ideaId, targetType, targetId)`.
   - If `linkResearch` is true, insert `ResearchLink(researchId, targetType, targetId, 'informs')` for each Research record linked to the Idea.
   - For Plans, also write a `PlanAssociation` pointing back to `ideaId`.
   - Update `idea.status = 'promoted'` (never delete or archive the Idea).
5. **Return result**: return both the created target record (with key and URL) and the updated Idea with its `promotions` list.

## Agent behaviour

Agents frequently notice follow-up ideas, architectural improvements, or product possibilities in the middle of implementing an unrelated Issue or brainstorming with the owner.

- **Capture without polluting Issues**: when an agent is brainstorming or spots an out-of-scope product idea during a Run, it calls `projects_write(resource: "idea", action: "create", ...)` instead of creating a premature Issue.
- **Automatic provenance**: MCP automatically attaches the calling session's `executionId` (`createdByExecutionId`), and optionally `originIssueId` and `originRunId` from the active session context, so the owner can see which session sparked the idea.
- **No self-promotion by workers**: delegated workers may create Ideas and attach Research reports (`research.attach_report`), but cannot run `idea.promote` unless explicitly granted promotion authority. Only the owner or an authorized orchestrator promotes an Idea into real work.
- **Guidance update**: once implemented, update `projects/work-management` guidance so agents know when to create an Idea vs. an Issue (Rule of thumb: durable scoped work for an active delivery -> Issue; exploratory thought or future capability -> Idea; investigation before commitment -> Research).

## Permissions and organization controls

- **Module toggle (`D05`)**: `ideas` is an optional module in `PROJECTS_MODULES` (`sdk/src/product/modules.ts`), enabled by default. Disabling `ideas` in `/settings/modules` hides `/ideas`, `/research`, and Project sub-tabs and returns module-disabled errors from `/v1/organizations/:organizationId/ideas` and `/research`.
- **RBAC permissions**:
  - `ideas.view`: read Ideas and comments (default for all Organization members).
  - `ideas.create`: capture new Ideas and add comments (default for members).
  - `ideas.edit`: edit, park, tag, and delete Ideas (default for members/admins).
  - `ideas.promote`: run "Work on this" promotion (requires target write permission too).
  - `research.view` / `research.write`: read and author Research records, links, and attached reports.
- **Project access**: Ideas or Research with `projectId` set enforce `resolveProjectScope` (`read` or `write`) matching `apps/api/src/modules/captures/captures.routes.ts`. Organization-wide items (`projectId: null`) require Organization membership.
- **Agent controls**: `agent-configuration` (`apps/api/src/modules/agent-configuration/agent-configuration.service.ts`) and `mcp/src/feature-policy.ts` expose `ideas` (default `true`, reading legacy `captures` as fallback) so Organizations can allow or disable agent Idea capture independently of human UI use.
- **Client Portal (`D08`)**: internal-only by default; Client Portal users have no access to Ideas or Research until a dedicated client-board feature is built.

## Suggested extra features and niceties

Each item below is a proposed standalone Issue title (following `.agents/rules/projects/titles.md`), one capability per Issue, for backlog triage after core delivery:

- `Idea tags and theme grouping`
- `Idea upvote counts and priority hints`
- `Duplicate detection against existing Issues and Ideas`
- `Stale Idea review queue and reminders`
- `Competitor research report templates and comparison views`
- `File and screenshot attachments on Ideas and Research`
- `Email-to-Idea and mobile share-sheet capture`
- `Merge duplicate Ideas and combine their Research`
- `Weekly Idea digest notification for Project owners`
- `Rough cost and effort estimate fields on Ideas`
- `AI summary of long Idea comment threads and Research`
- `Link Ideas to Goals before promotion`
- `Bulk promote selected Ideas into a Goal or Plan`
- `Public roadmap and client Idea board`
- `Saved views for Ideas and Research lists`
- `Convert a Discussion thread into an Idea`

## Decisions

All Decisions below are **proposed** (`OPEN:`). Detailed records live in `plans/ideas-research-plan/decisions/`.

| ID | Proposed decision | Main alternative | File |
| --- | --- | --- | --- |
| D01 | Evolve `captures` into Ideas with compatibility aliases | Keep `captures` as a separate raw inbox alongside Ideas | [D01-evolve-captures-into-ideas.md](decisions/D01-evolve-captures-into-ideas.md) |
| D02 | Model Research as a first-class record separate from Issue | Use an Issue with `typeKey: "research"` | [D02-research-as-first-class-record.md](decisions/D02-research-as-first-class-record.md) |
| D03 | Scope Ideas and Research to the Organization with optional Project | Require `projectId` on every Idea and Research record | [D03-organization-scope-with-optional-project.md](decisions/D03-organization-scope-with-optional-project.md) |
| D04 | Track promotions in a many-to-many `projects_idea_promotions` table | Store nullable `promotedIssueId`/`GoalId`/`PlanId` columns | [D04-promotion-links-table.md](decisions/D04-promotion-links-table.md) |
| D05 | Gate Ideas and Research behind an optional `ideas` module | Gate everything under the required `issues` module | [D05-optional-ideas-module-and-permissions.md](decisions/D05-optional-ideas-module-and-permissions.md) |
| D06 | Attach worker reports to Research with explicit claim verification | Store reports only as untyped file attachments | [D06-worker-research-report-attachment.md](decisions/D06-worker-research-report-attachment.md) |
| D07 | Reuse `record-attachments` and `reactions`; add lightweight Idea comments | Build bespoke upload, voting, and comment subsystems | [D07-reuse-attachments-and-reactions.md](decisions/D07-reuse-attachments-and-reactions.md) |
| D08 | Keep Ideas and Research internal-only by default | Ship `clientVisible` and Client Portal routes in Phase 1 | [D08-internal-only-visibility-by-default.md](decisions/D08-internal-only-visibility-by-default.md) |

## Open questions for the owner

1. **Captures migration (`D01`)**: Confirm whether `/inbox` should redirect directly to `/ideas?status=captured` or stay as a separate nav entry for personal notifications/triage.
2. **Tags vs. Project Labels**: Should Idea tags be lightweight free-form Organization strings, or should Ideas reuse existing Project/Organization Labels (`apps/api/src/modules/labels/`)?
3. **Key format**: Should Ideas and Research have Organization-scoped keys (`IDEA-1`, `RES-1`) or Project-prefixed keys when assigned to a Project?
4. **Promotion default**: Should "Work on this" default to creating an **Issue** (fastest for small ideas) or offer a three-button choice (Issue / Goal / Plan) with no pre-selected default?
5. **Existing research files**: Should Phase 3 or a follow-up script import the existing competitor research reports (Linear, Notion, Zoho Projects, Zoho Bigin) into Research records so the workspace launches with real data?
6. **Delegated worker promotion**: Confirm that delegated workers should never promote Ideas on their own, and only capture Ideas and attach Research reports.

## Phases

| Phase | Workstream | Scope | Size | Dependencies |
| --- | --- | --- | --- | --- |
| Phase 1 | Ideas schema, API, and Captures migration | Prisma schema (`projects_ideas`, `projects_idea_promotions`, `projects_idea_comments`), data migration from `projects_captures`, `apps/api/src/modules/ideas/`, compatibility aliases on `/captures`, `ideas` module registration in `PROJECTS_MODULES`, and promotion to Issue, Goal, and Plan. | Medium | Decisions D01, D03, D04, D05 |
| Phase 2 | Research schema, API, and worker report attachment | Prisma schema (`projects_research`, `projects_research_links`, `projects_research_reports`), `apps/api/src/modules/ideas/` research routes, claim verification fields, one-step Issue creation from proposed Issues, and promotion carry-over of Research links. | Medium | Phase 1, Decisions D02, D06 |
| Phase 3 | SDK, MCP, CLI, and agent guidance | `sdk/src/resources/ideas.ts` and `research.ts`, MCP `projects_read` / `projects_write` / `projects_workflow` operations, `agent-configuration` toggle, `eight76 idea` and `eight76 research` CLI commands, `GLOSSARY.md` update, and `projects/work-management` guidance update. | Medium | Phase 1, Phase 2 |
| Phase 4 | Ideas and Research web and mobile UI | `/ideas` list and board by state, `/ideas/[ideaId]` detail, quick capture modal and mobile quick-add sheet, "Work on this" promotion dialog, `/research` list and `/research/[researchId]` detail with worker reports and one-step Issue creation, `/projects/[projectId]/ideas` and `/research` tabs, and `/inbox` redirect. | Large | Phase 1, Phase 2, Phase 3 |
| Phase 5 | Attachments, reactions, and polish | Extend `record-attachments` and `reactions` for `idea` and `research` (`D07`), seed the three Goal `ideas` items, add saved views and keyboard shortcuts, and retire legacy `/captures` aliases once callers migrate. | Small | Phase 4, Decision D07 |

## Risks

- **Split-brain if `captures` is not migrated cleanly**: leaving `/inbox` and `/ideas` writing to different tables would break agent captures and confuse users. Mitigation: migrate `projects_captures` in Phase 1 and route `/captures` aliases to the `ideas` service.
- **Accidental inclusion in Issue metrics or worker queues**: a shared query helper or rollup could accidentally count Ideas or Research. Mitigation: separate tables (`projects_ideas`, `projects_research`), explicit regression tests asserting Issue counts, Goal progress, and daemon queues exclude Ideas and Research.
- **Unverified agent research treated as fact**: worker research reports can contain unverified web or code claims. Mitigation: store `verificationState` per claim (`D06`), default worker-submitted claims to `unverified` unless backed by verified evidence, and surface unverified badges prominently in the UI and copied promotion summaries.
- **Core entitlement coupling for new optional module**: adding `ideas` to `PROJECTS_MODULES` requires Core entitlement alignment so existing Organizations do not lose access to `/inbox` captures. Mitigation: verify Core entitlement defaults in Phase 1 before switching `requireModules('issues')` to `requireModules('ideas')`.
- **Over-scoping Phase 1 with niceties**: adding voting engines, duplicate detection, and client roadmaps up front will delay the core brainstorm-to-promotion loop. Mitigation: keep niceties in the backlog list above and ship Phases 1 through 4 first.

## Verification

Verification for this draft plan:

| Check | Result |
| --- | --- |
| Every required section present in `plans/ideas-research-plan/plan.md` | Verified before reporting |
| Proposed Decision files created in `plans/ideas-research-plan/decisions/D01-*.md` through `D08-*.md` | Verified before reporting |
| Every cited repository file path exists on disk | Verified before reporting |
| App, tests, and builds | Not run: prohibited by Brief constraints |

Acceptance criteria for the eventual implementation (across Phases 1-5):

- [ ] Capturing an Idea requires only a title (with optional brief and Project) from UI, mobile quick add, SDK, MCP, and CLI.
- [ ] Ideas and Research never appear in Issue counts, Goal progress rollups, Cycle velocity, or worker execution queues.
- [ ] "Work on this" promotes an Idea into an Issue, Goal, or Plan, links attached Research, and keeps the Idea intact with links to all promoted targets.
- [ ] Research records store Question, Scope, Sources, Findings (with verified/unverified states), Limitations, and Recommendation, and link to Ideas, Decisions, Plans, Goals, and Issues.
- [ ] Worker research reports attach to Research records and allow one-step creation of real Issues from proposed Issues.
- [ ] Existing `projects_captures` rows are preserved and accessible as Ideas without data loss.
