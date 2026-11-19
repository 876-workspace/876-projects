---
title: 876 Projects overview
summary: Work tracking, scheduling, attachments, permissions, and service boundaries in 876 Projects.
layer: guides
kind: overview
sources:
  - apps/api/src/http/routes.ts
  - sdk/src/product/permissions.ts
  - src/lib/modules/catalog.ts
  - package.json
replaces:
  - /root/projects/876-projects/docs/876-projects.md
---

# 876 Projects overview

## In plain words

876 Projects is the workspace where an organization plans, schedules, and tracks work. It uses one configurable work-item model rather than separate hard-coded Task, Bug, and Story tables. Each organization defines its own work-item types and workflow states while individual records use the durable `Issue` contract.

## What it does

### Work hierarchy

| Level | Durable name | What it holds |
| --- | --- | --- |
| Project | `Project` | Goals, Task Lists, work items, Cycles, events, and baselines |
| Goal | `Goal` | Optional grouping above Task Lists and work items with owner, dates, and derived progress |
| Task List | `TaskList` | Optional grouping inside a project (optionally under one Goal) with owner, dates, and order |
| Work item | `Issue` | The schedulable unit with configurable type, workflow state, priority, assignee, dates, labels, and custom fields |
| Sub-item | `Issue` with parent | A child work item nested under a parent work item in Gantt and breakdown views |
| Cycle | `Cycle` | A cross-cutting time-box that groups work items by explicit assignment |

Work items connect to Goals, Task Lists, Cycles, and parent items through nullable links. Moving a work item into a Task List that belongs to a Goal automatically adopts that Goal; moving it into a Task List without a Goal leaves its Goal unchanged. Work items join and leave Cycles only through Cycle assignment actions.

### Core capabilities

- **Work items and views:** List and board views support URL-backed filtering by search text, project, workflow state, priority, assignee, label, and ordering. Views group by workflow state, project, priority, assignee, type, or Goal. Blocked state derives at read time from incomplete predecessors and blockers.
- **Goals and Task Lists:** Goals carry dedicated custom-field definitions separate from work-item fields. Cloning a Goal copies configuration and resets lifecycle to `open` without copying work items, comments, or activity. Task Lists support archiving and restoration and feed the project work breakdown view.
- **Cycles:** Cycle status (`upcoming`, `active`, or `completed`) derives from dates and is never stored. Detail views report item counts, estimate points, and throughput completed inside the cycle window.
- **Relationships, dependencies, Gantt, and baselines:** Non-scheduling links (`relates-to`, `duplicates`, `blocks`) stay separate from scheduling dependencies (`finish-to-start`, `start-to-start`, `finish-to-finish`, `start-to-finish` with optional lag or lead). The server computes the Gantt hierarchy, critical path (zero total float), advisory schedule suggestions, and variance against immutable baselines.
- **Calendar, events, reminders, and My Work:** Calendar aggregates project, Goal, work-item, and event dates without duplicating rows. Events and meetings share one model, and recurrence rules expand on read (capped at 1,000 occurrences, skipping non-existent dates like Feb 29 without consuming count). Reminders belong privately to their creator, and My Work combines assigned open items, upcoming events, and due reminders in one view.
- **Attachments:** 876 Storage owns all file bytes and upload sessions. Projects stores only resource links (`project`, `goal`, `task-list`, `issue`, or `comment`) uploaded directly from the browser under a 12-type documents-and-images allowlist (25 MB maximum, no SVG). Unlinking removes the link without deleting the underlying file.
- **Work presets:** Organizations can seed work-item types and workflow states from `software-development`, `business-operations`, or `general` presets. Presets fill missing entries without overwriting tenant customizations.

## What it is made of

Workspace permissions are declared once in the canonical product permission catalog:

| Surface | Actions |
| --- | --- |
| `dashboard` | `view` |
| `projects` | `view`, `create`, `edit`, `delete`, `archive` |
| `issues` | `view`, `create`, `edit`, `delete` |
| `delivery` | `view`, `transcripts`, `download-archives`, `manage`, `execute`, `verify` |
| `releases` | `manage`, `publish` |
| `deployments` | `record`, `promote` |
| `comments` | `view`, `create`, `edit`, `delete` |
| `labels` | `view`, `create`, `edit`, `delete` |
| `members` | `view`, `create`, `edit`, `delete` |
| `teams` | `view`, `create`, `edit`, `claim-ownership`, `manage-hierarchy` |
| `reports` | `view` |
| `docs` | `maintain` |
| `settings` | `view`, `edit` |

Goals, Task Lists, Cycles, dependencies, Gantt edits, baseline captures, and calendar events reuse `projects.*` and `issues.*` permissions. Agent mutations to Goals also require the `goal.manage` agent capability.

## Boundaries

- **Time tracking and project finance:** In hosted deployments, time entries, timers, and timesheet approvals belong to the 876 Time service (`time.view`, `time.log`, `time.view-team`, `time.approve`, `time.manage`). Billing rates and invoices belong to 876 Billing, while Projects supplies work context and hour budgets only.
- **Reminders and calendar:** Reminders record intent and appear in My Work. No background scheduler delivers external push notifications, and there is no external calendar sync.
- **Advisory scheduling:** Schedule suggestions never auto-reschedule other work items. Dragging a bar on the Gantt updates only the moved work item.
- **Attachment URLs:** Signed download URLs expire after 300 seconds by default, and attachment lists are not paginated.
- **Permissions and surfaces:** Reports remain marked unavailable in the web surface catalog while delivery, releases, deployments, teams, and documentation are active.

{% under-the-hood title="Under the hood" targetEntity="application:876-projects" %}
The standalone repository runs the Next.js web app (`src/app`), Express API (`apps/api/src`), SDK (`sdk/src`), MCP server (`mcp/src`), and CLI/daemon (`cli/src`). Local development starts via `pnpm dev`, `pnpm dev:web`, `pnpm dev:api`, and `pnpm dev:mcp`, with Prisma migrations applied via `pnpm db:deploy`. Browser mutations go through same-origin `/api/*` BFF routes calling the server-only `@876/projects` client.

{% source path="apps/api/src/http/routes.ts" symbol="buildRoutes" role="owner" /%}
{% source path="sdk/src/product/permissions.ts" symbol="PROJECTS_PERMISSION_CATALOG" role="owner" /%}
{% source path="src/lib/modules/catalog.ts" symbol="PROJECTS_SURFACES" role="owner" /%}
{% source path="package.json" role="owner" /%}
{% /under-the-hood %}
