# 876 Projects MCP Agent Guide

## What the server is

The 876 Projects MCP server exposes the 876 Projects workspace over standard I/O (stdio) using the Model Context Protocol (MCP). It is the system of record for issue work and harness-neutral development execution. It preserves the existing Delivery resources and clients while adding sessions, issue plans and tasks, generalized runs, execution lineage, evidence, and compact context.

## Development execution protocol

For implementation work, keep the issue as the durable unit of work and the run as one execution attempt. Start by resolving the real issue with `issue_get` and reading its comments. Then:

1. Call `development_session_start` to create or resume the harness session. Include the authenticated user, harness key, client version, and a stable source reference when available. Session IDs identify the harness session; they do not contain transcript bodies.
2. Read `development_policy_get` for the project's tracking defaults. Record the implementation work in a run attached to the issue and session. Runs retain the Delivery lifecycle and can describe direct, delegated, parallel, continued, or mixed execution.
3. Use `development_context` for compact run context. It returns bounded issue, plan, phase, task-count, execution, and development-link summaries. Retrieve full issue comments, plan bodies, or evidence only when the task needs them.
4. Use `implementation_plan_get`, `implementation_plan_upsert`, and `implementation_plan_history` for the durable issue plan. A run may pin a plan page and revision; that reference does not make the plan run-owned. The plan body remains backed by the existing Wiki revision history.
5. Keep work breakdown concepts distinct: Project Phases and Task Lists are planning; Implementation Steps are run phases; Implementation Tasks are durable issue work; task attempts record progress on a particular run.
6. For native todo synchronization, check that `nativeTaskSync` is enabled in the project policy. Pass the harness session/key and native list identity. Supplied revisions must increase; older/conflicting revisions are rejected. Without source revisions, the server orders snapshots by commit and allocates revisions. Unchanged snapshots are idempotent. Set `authoritative: true` only for a complete list snapshot. Omission marks its link stale and can cancel the current attempt; canonical cancellation requires sole harness ownership without another active source/run. Projects/manual tasks remain under Projects ownership. Native identity links remain stored so a task can reappear without duplicating its Projects record.
7. Record delegated workers as child executions with parent lineage and actor attribution. Submit reports and verification evidence through Projects. The protocol does not capture transcript bodies or remotely control harnesses.

Existing Delivery run, step, brief, report, verification, event, and activity clients remain supported. Extend those resources rather than creating a parallel history. Project policy is filled from defaults on first read and controls opt-in behaviors such as native task sync.

## The reading protocol

- When a human names an issue (such as `CONSOLE-12` or "the invoice import issue"), resolve it with `issue_get` and **read the comment thread as well**. The comments carry the requester's own specification, added after the issue was filed, and they usually override or narrow the description.
- Read the labels and the linked project before proposing an approach; a label often names the app the work belongs to.
- `issue_events` is the history — reach for it when you need to know what already changed, not on every read.
- Never invent an issue identifier. List with `issues_list` and filter by project, status, or search query to find the real issue identifier.
- `issue_get` includes the full comment thread by default. Use `includeComments: false` only when a compact issue response is explicitly useful; use `issue_comments` when you only need the oldest-first thread.

## The writing protocol

- `issue_comment` is for reporting findings, asking a question, and recording a decision — write a comment when you make a design decision the issue does not record.
- Prefer updating an existing issue with `issue_update` over filing a near-duplicate.
- Comment and description bodies are **markdown**.
- Do not close or re-status an issue unless you were asked to.

## Tool reference table

<!-- prettier-ignore -->
| Tool                   | Use it when                                                                                                                 | Arguments                                                                                                                                                                                                                                                                                                                                                                                                                         | Required        |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| `workspace_get`        | Discovering workspace orientation, tenant status, and all available project keys with open-issue counts.                    | None (`{}`)                                                                                                                                                                                                                                                                                                                                                                                                                       | None            |
| `projects_list`        | Listing or filtering projects by status, lead user ID, name query, or archive status.                                       | `status` (`planned`, `active`, `paused`, `completed`, `canceled`), `lead` (string), `q` (string), `includeArchived` (boolean), `limit` (number, 1–100)                                                                                                                                                                                                                                                                            | None            |
| `project_get`          | Retrieving full metadata, status, health, lead user, and dates for a single project by ID or key.                           | `project` (string: `prj_...` ID or key like `CONSOLE`)                                                                                                                                                                                                                                                                                                                                                                            | `project`       |
| `project_create`       | Creating a new project workspace.                                                                                           | `name` (string), `key` (string), `description` (string), `leadUserId` (string), `status` (`planned`, `active`, `paused`, `completed`, `canceled`), `health` (`on-track`, `at-risk`, `off-track`), `targetDate` (Unix timestamp seconds or ISO-8601 string)                                                                                                                                                                        | `name`          |
| `project_update`       | Updating an existing project's name, key, description, lead user ID, status, health, or target date.                        | `project` (string: `prj_...` ID or key), `name` (string), `key` (string), `description` (string), `leadUserId` (string), `status` (`planned`, `active`, `paused`, `completed`, `canceled`), `health` (`on-track`, `at-risk`, `off-track`), `targetDate` (Unix timestamp seconds or ISO-8601 string)                                                                                                                               | `project`       |
| `issues_list`          | Listing and filtering issues by project, status, priority, assignee, label, parent, search text, or update timestamp.       | `project` (string: ID or key), `status` (string or array: `backlog`, `todo`, `in-progress`, `in-review`, `done`, `canceled`), `priority` (string or array: `none`, `low`, `medium`, `high`, `urgent`), `assignee` (string), `label` (string or array), `parent` (string), `q` (string), `updatedSince` (Unix timestamp seconds or ISO-8601 string), `order` (`manual`, `updated`, `created`, `priority`), `limit` (number, 1–100) | None            |
| `issue_get`            | Retrieving detailed specifications, status, priority, labels, timestamps, description, and the comment thread for an issue. | `issue` (string: `iss_...` ID or identifier like `CONSOLE-12`), `includeComments` (boolean; default `true`)                                                                                                                                                                                                                                                                                                                       | `issue`         |
| `issue_dependencies_list` | Listing normalized predecessor and successor dependencies for an issue.                                                     | `issue` (string: ID or identifier)                                                                                                                                                                                                                                                                                                                                                                                               | `issue`         |
| `issue_dependency_create` | Creating a normalized dependency between two existing issues.                                                               | `issue` (string: endpoint issue ID or identifier), `predecessorIssueId`, `successorIssueId` (string: IDs or identifiers), `type` (`finish-to-start`, `start-to-start`, `finish-to-finish`, `start-to-finish`), `lagMinutes` (integer)                                                                                                                                                                                              | `issue`, endpoints |
| `issue_create`         | Filing a new issue in a specific project or Triage.                                                                         | `title` (string), `project` (string: ID or key; omits to file in Triage), `description` (string), `status` (`backlog`, `todo`, `in-progress`, `in-review`, `done`, `canceled`), `priority` (`none`, `low`, `medium`, `high`, `urgent`), `assigneeUserId` (string), `parentIssue` (string), `estimate` (number, 0–100), `dueDate` (Unix timestamp seconds or ISO-8601 string), `labels` (array of strings)                         | `title`         |
| `issue_update`         | Updating fields, moving project, reassigning, or retagging an existing issue.                                               | `issue` (string: `iss_...` ID or identifier), `title` (string), `project` (string: ID or key), `description` (string), `status` (`backlog`, `todo`, `in-progress`, `in-review`, `done`, `canceled`), `priority` (`none`, `low`, `medium`, `high`, `urgent`), `assigneeUserId` (string), `parentIssue` (string), `estimate` (number), `dueDate` (Unix timestamp seconds or ISO-8601 string), `labels` (array of strings)           | `issue`         |
| `issue_comment`        | Adding a new comment to record decisions, share progress, or ask questions on an issue.                                     | `issue` (string: ID or identifier), `body` (string: markdown)                                                                                                                                                                                                                                                                                                                                                                     | `issue`, `body` |
| `issue_comments`       | Reading a complete comment thread oldest first.                                                                             | `issue` (string: ID or identifier), `limit` (number, 1–100)                                                                                                                                                                                                                                                                                                                                                                       | `issue`         |
| `issue_events`         | Retrieving chronological lifecycle audit history and state transitions for an issue.                                        | `issue` (string: ID or identifier)                                                                                                                                                                                                                                                                                                                                                                                                | `issue`         |
| `labels_list`          | Listing all configured workspace issue labels, hex color codes, and descriptions.                                           | None (`{}`)                                                                                                                                                                                                                                                                                                                                                                                                                       | None            |
| `label_create`         | Creating a new issue classification label.                                                                                  | `name` (string), `color` (string: hex code), `description` (string)                                                                                                                                                                                                                                                                                                                                                               | `name`          |
| `work_item_types_list` | Discovering valid active work item type keys before assigning an issue type.                                                | None (`{}`)                                                                                                                                                                                                                                                                                                                                                                                                                       | None            |
| `workflow_states_list` | Discovering valid active workflow state keys before assigning an issue state.                                               | None (`{}`)                                                                                                                                                                                                                                                                                                                                                                                                                       | None            |
| `milestones_list`      | Listing a project's milestones, optionally narrowed by lifecycle status.                                                    | `projectId` (string: `prj_...`), `status` (`open`, `completed`, `canceled`)                                                                                                                                                                                                                                                                                                                                                       | `projectId`     |

`issue_get` includes comments by default. `issue_comments` returns just the thread when an agent has already loaded the issue metadata.

## Work structure discovery

Before creating or updating an issue, call `work_item_types_list` and `workflow_states_list` to use valid active keys. To inspect milestones for a project, call `milestones_list`, for example `{ "projectId": "prj_console", "status": "open" }`.

## Issue hierarchy and dependencies

An Epic is a configured `WorkItemType` on a normal Issue. Keep hierarchy in
`parentIssue` relationships and use Milestones as the product-facing Phase
grouping. Do not create a separate Epic or Phase model for presentation needs.

`IssueDependency` edges are the canonical dependency graph. Keep prose for
objective, scope, rationale, constraints and decisions. When converting a plan
such as `A: 01 → 02 → 03` into structured work, resolve each sequence label to
an existing child Issue first, then create real edges with
`issue_dependency_create`; never guess identifiers from the labels. Set a
Milestone only when the child belongs to a real planning Phase. Use
`issue_dependencies_list` to inspect the resulting predecessor/successor edges.

Use the normalized issue fields and relationships for type, status, priority,
parent/children, Phase, assignee and dependencies. Avoid duplicating those
values in description text. Rich narrative belongs in Issue sections or
Markdown descriptions.

## A copy-paste block

### Before implementation

Every codebase change (source, tests, configuration, styles, rules, CI, or
infrastructure) must resolve to one coherent 876 Projects Issue. Search first;
reuse same-scope work or create a small Issue. Before the first implementation
edit, start/resume the harness session, create/resume the Issue-scoped Run, set
`executionPattern`, and register the executing `AgentExecution`.

Choose the real topology: `direct` for one implementer, `orchestrated` for a
coordinator with delegated children, `parallel` for peer workers, `continued`
for a genuine continuation, or `mixed` when behavior combines or changes.
Record the real harness independently (`cursor`, `codex-cli`, `claude-code`,
and so on). Cursor can be a direct implementer or a delegated worker; it is not
a model provider, and its model identity remains a separate field.
Direct work uses role `implementer` and has no fake orchestrator. Register
orchestrators before dispatch and child executions before dispatch with their
parent, current Step, and Brief. Keep `strategy` for compatibility; topology UI
uses `executionPattern`.

Create Steps only for real phases and update each Step at its boundary. Submit
the report and verification before Run completion. Do not issue routine model
heartbeat calls: meaningful development writes refresh presence, a harness
adapter may touch presence outside the LLM turn, and stale presence is allowed
to expire. `Live now` requires fresh execution/session evidence; a nonterminal
Run alone never proves that an agent is executing. Presence expiry never
rewrites historical Run or Execution status.

### Keeping Projects live without wasting model usage

- Reuse Issue, Run, session, execution, and current Step IDs after the initial
  bounded context read.
- Update Projects at real lifecycle transitions, not with narrative heartbeat
  spam.
- Task progress comes from actual task-attempt transitions; never submit a
  guessed percentage.
- Prefer harness lifecycle hooks or adapters for presence touches outside the
  model reasoning turn. Add a minimal explicit touch only if existing writes do
  not maintain fresh evidence.
- If no fresh evidence exists, let the execution stop appearing in Live Now;
  do not keep it live because its Run remains implementing.

```markdown
- When assigned an issue (e.g. CONSOLE-12), resolve it with `issue_get` and inspect comments — comments contain the active specification and override the description.
- Read labels and the linked project before proposing changes; labels identify the target app.
- Never invent issue identifiers; search existing items with `issues_list`.
- Reach for `issue_events` only when diagnosing state history or prior changes.
- Record design decisions, progress, and questions with `issue_comment`.
- Use Markdown for all issue descriptions and comment bodies.
- Prefer updating an existing issue (`issue_update`) over filing duplicates.
- Never close or change an issue's status unless explicitly asked.
```

## Connecting the server

| Variable                   | Required | Purpose                                                                             |
| -------------------------- | -------- | ----------------------------------------------------------------------------------- |
| `PROJECTS_API_URL`         | Yes      | HTTP origin of the `@876/projects-api` data service (e.g. `http://localhost:4030`). |
| `PROJECTS_INTERNAL_KEY`    | Yes      | Operator authentication key sent in the `x-internal-key` header.                    |
| `PROJECTS_ORGANIZATION_ID` | Yes      | Scoped organization ID (`org_...`) for all operations.                              |
| `PROJECTS_DEFAULT_USER_ID` | No       | Author user ID (`usr_...`) attached when creating issues or comments if omitted.    |

All required variables are validated on startup; missing variables cause the process to log to `stderr` and exit with code 1. The organization must already have a tenant provisioned (`POST /v1/tenants/ensure`).

| Mode        | Command                                                          | Notes                                                                          |
| ----------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Development | `pnpm --filter @876/projects-mcp --silent dev`                   | Runs `tsx -C react-server --env-file-if-exists=.env src/index.ts`.             |
| Production  | `node --conditions=react-server apps/projects-mcp/dist/index.js` | Runs pre-built ESM bundle (built via `pnpm --filter @876/projects-mcp build`). |

MCP client configuration (`.mcp.json` / Claude Code):

```json
{
  "mcpServers": {
    "876-projects": {
      "type": "stdio",
      "command": "pnpm",
      "args": ["--filter", "@876/projects-mcp", "--silent", "dev"],
      "env": {
        "PROJECTS_API_URL": "http://localhost:4030",
        "PROJECTS_INTERNAL_KEY": "your-internal-key",
        "PROJECTS_ORGANIZATION_ID": "org_your_org_id",
        "PROJECTS_DEFAULT_USER_ID": "usr_your_user_id"
      }
    }
  }
}
```

Codex configuration (`.codex/config.toml`):

```toml
[mcp_servers.876-projects]
command = "pnpm"
args = ["--filter", "@876/projects-mcp", "--silent", "dev"]
env_vars = [
  "PROJECTS_API_URL",
  "PROJECTS_INTERNAL_KEY",
  "PROJECTS_ORGANIZATION_ID",
  "PROJECTS_DEFAULT_USER_ID",
]
default_tools_approval_mode = "writes"
```

## Selective formal GitHub publication

Every meaningful implementation change must remain tracked in 876 Projects.
GitHub Issues are a selected formal repository-facing subset, never a required
Delivery stage. Not every Projects work item should have a GitHub issue.

A formal GitHub issue represents independently meaningful repository work that
another developer can understand months later without implementation history.
Ask whether it describes a durable problem, capability, or substantial technical
objective; whether someone would search the Issues tab for it; whether it stands
alone outside a run; and whether discussion is useful beyond this session.
Use explicit reasons, never a numerical worthiness score.

Use Bug for a meaningful defect in existing behavior, Feature for a meaningful
new capability, and Task for a substantial engineering or operational objective.
An internal type alone does not imply publication. Tiny fixes, typos, lint,
formatting, imports, generated updates, small tests/refactors, incidental indexes,
routine dependency updates, implementation steps, briefs, agent assignments,
verification follow-ups and internal orchestration normally remain 876-only.
Only promote initiative children with standalone formal value.

Default publication policy is `suggest`: recommend separately from creation.
`manual` requires explicit user action; `disabled` prevents publication;
`automatic` is opt-in and must never be enabled globally by default. Do not
bulk-publish historical work. Search existing open and closed GitHub issues
before creation and prefer linking the same work over duplicating it.

GitHub describes WHAT, WHY, expected behavior, scope and completion criteria.
Projects Delivery owns HOW, order, files, agents, plans, decisions, briefs,
reports, execution provenance, test commands and verification evidence. Never
copy a complete Projects description or implementation plan blindly. Publish
only reviewed formal content and appropriate requirement-level criteria; keep
security-sensitive work, credentials and private customer/incident data internal.

Use a reviewed preview before publication unless publication content was already
explicitly approved. Discover actual repositories and types; never invent IDs or
issue numbers. Use explicit mappings for custom internal types, labels and fields.
Repository selection comes from configured associations, never from a title.

GitHub open/closed state is an independent external snapshot. Closing GitHub does
not complete a Projects issue or run; Projects completion does not automatically
close GitHub. Do not close/reopen remotely without a request or an intentional
linked-PR workflow. Unlink removes only the relationship. External work items,
development links and Delivery remain separate concepts.

For a PR targeting the default branch that fully resolves a linked formal issue,
use `Fixes #243` (or `Fixes owner/repository#243`). Partial/intermediate PRs use
`Refs #243`. Reference multiple formal issues intentionally. Continue recording
PRs as Projects development links; an internal issue does not imply a GitHub
closing reference.

The durable hierarchy is Projects work/Delivery records; gitignored
`.876/delivery/` execution scratch; temporary `docs/delivery/<feature>/` PR
review projections; durable `docs/architecture/**`; selected formal GitHub
Issues; and actual implementation review in GitHub PRs. `plans/**` is a
read-only historical archive, not a destination for new planning.

The formal domain standard is available at `@876/projects/formal-issue`.
The Projects MCP tool catalog includes the GitHub publication and relationship
tools described above; use those tools instead of bypassing Projects policy with
raw GitHub API calls.
