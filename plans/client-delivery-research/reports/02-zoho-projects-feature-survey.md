# Zoho Projects feature survey against 876 Projects

Date: 2026-12-06
Issue: PROJ-425
Brief: `zoho-projects-feature-survey`

## Summary

This survey audits Zoho Projects feature by feature across 25 functional areas against the current 876 Projects codebase (`apps/api/src/modules/`, `src/app/(app)/`, `src/app/portal/`, `sdk/src/`) and the 876 Invoice time-and-billing plan summarized in [01-projects-client-delivery-research.md](01-projects-client-delivery-research.md).

Key findings:

- **Strong existing foundation in 876 Projects.** Projects already has core modules for Home/My Work, custom Dashboards, Projects (with Gantt critical path, schedule baselines, project dependencies, templates, cloning, and portfolios), Initiatives, Goals, Cycles, Task Lists, Boards, Issues (sub-issues, links, bulk updates, custom fields, custom layouts, work item types, workflow states, workflow blueprints, labels, comments, reactions, attachments), Team Triage, Calendar with recurring events, Discussions/Posts/Activity, Docs with Teamspaces and revisions, Custom Modules, 24 Report executors, Rule-based Automation, Webhooks, Imports (GitHub, Linear, CSV), Exports (CSV), a full `customers` agency delivery suite (engagements, scope baselines, change orders, approvals, agreements, deliverables, document register, handover, renewals, client changelog), `delivery-library`, local Time tracking, local Project Finance, and two client portals (`ClientGrant` and `ContactAccess`).
- **Primary gaps vs. Zoho Projects.** The highest-value gaps to close for client-delivery teams are:
  1. **Time and billing unification with 876 Invoice/Time/Billing** (live global shell timer with pause/resume, per-task charge types, deposit/progress/remaining fixed billing, project expenses, retainer hour banks, customer timesheet approval packets, planned-vs-actual cost and Earned Value Management).
  2. **Service-desk and operational cadence** (recurring tasks/issues, public web-to-issue intake forms, issue SLAs with business-hour calendars and multi-level breach escalation, email-to-task/issue aliases and reply-by-email).
  3. **Scheduling and resource depth** (interactive drag-and-drop Gantt rescheduling, portfolio cross-project Gantt, resource allocation heatmap and timeline, company holidays and leave/PTO calendars, work-hour business calendars that skip non-working days).
  4. **Workflow, collaboration, and portal polish** (blueprint after-transition actions and visual editor, custom project statuses, project groups/folders, unified white-labeled contact portal with custom domains and sender email, document folder hierarchy with file versioning, recycle bin/trash, workspace audit logs, full workspace backup export, and global cross-module search).
- **Status legend:** `has` (implemented in 876 Projects API and UI), `partial` (present with material gaps, split stacks, or missing UI/wiring), `missing` (absent from 876 Projects), `planned in Invoice` (specified in `plans/invoice-client-work-and-time` Release A or parked Invoice Issues `INV-314`–`INV-331`, not yet shipped in Projects).
- **Issue titles:** Proposed Issue titles follow `.agents/rules/projects/titles.md` (sentence case, plain capability name, no prefixes, no ticket keys, no outcome claims, at most ~80 characters). Rows marked `has` or deferred to **Not worth adding** carry `—` in the Proposed Issue title and Kind columns.

## Feature table grouped by area

### 1. Dashboard and home

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Dashboard and home | Portal home portfolio dashboard | Cross-project overview with KPI counters (tasks, issues, clients, project groups) and reorderable widgets. | https://help.zoho.com/portal/en/kb/projects/portal-home/portal-home | partial | Portfolio home dashboard with customizable cross-project widgets | feature inside a module |
| Dashboard and home | Portfolio timeline Gantt widget | Bird's-eye multi-project timeline Gantt on the portal home screen. | https://help.zoho.com/portal/en/kb/projects/portal-home/portal-home | missing | Cross-project portfolio timeline Gantt widget | feature inside a module |
| Dashboard and home | My Work personal summary | Personal home view showing assigned work items, overdue work, and recent activity. | https://help.zoho.com/portal/en/kb/projects/portal-home/portal-home | has | — | — |
| Dashboard and home | Project dashboard with KPI widgets | Per-project dashboard with progress charts, task/issue breakdowns, and customizable widget layout. | https://help.zoho.com/portal/en/kb/projects/projects/project-operations/articles/dashboard-projects | partial | Customizable per-project dashboard widgets and KPI cards | feature inside a module |
| Dashboard and home | Dashboard cloning and PDF export | Duplicate an existing dashboard layout or export a dashboard view to PDF. | https://help.zoho.com/portal/en/kb/projects/projects/project-operations/articles/dashboard-projects | missing | Dashboard cloning and PDF export | feature inside a module |
| Dashboard and home | Dashboard themes and backgrounds | Change visual background themes on individual dashboards. | https://help.zoho.com/portal/en/kb/projects/projects/project-operations/articles/dashboard-projects | missing | — | — |

### 2. Projects, project groups, project templates and custom project statuses

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Projects | Project CRUD and overview | Create, edit, archive, and view project metadata, lead, dates, description, and progress. | https://help.zoho.com/portal/en/kb/projects/projects/project-operations/articles/dashboard-projects | has | — | — |
| Projects | Project groups | Group and categorize multiple projects by client, department, or business unit for filtering and rollups. | https://help.zoho.com/portal/en/kb/projects/projects/project-operations/articles/project-groups | partial | Project groups for organizing and filtering portfolios | feature inside a module |
| Projects | Project and task ID prefixes | Configure custom alphanumeric prefix IDs per project for tasks and issues. | https://help.zoho.com/portal/en/kb/projects/projects/project-operations/articles/project-groups | has | — | — |
| Projects | Project templates | Reusable project blueprints capturing milestones/goals, task lists, tasks, dependencies, and structure. | https://www.zoho.com/projects/project-template.html | has | — | — |
| Projects | Project cloning | Duplicate an existing project with its structure into a new project. | https://www.zoho.com/projects/project-template.html | has | — | — |
| Projects | Custom project statuses | Define custom color-coded project lifecycle statuses beyond built-in defaults. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/customization/layouts-fields/articles/project-layouts-and-fields | missing | Custom color-coded project lifecycle statuses | setting |
| Projects | Project custom fields | Add custom text, number, date, and picklist fields to project records. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/customization/layouts-fields/articles/project-layouts-and-fields | has | — | — |
| Projects | Project form layouts | Customize project create/edit form sections, column structure, and conditional field visibility. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/customization/layouts-fields/articles/project-layouts-and-fields | has | — | — |
| Projects | Strict project date enforcement | Prevent tasks and milestones from falling outside the parent project's start and end dates. | unverified | missing | Strict project date boundary enforcement for child work items | setting |

### 3. Task lists, tasks, subtasks, custom fields, statuses, recurring tasks, templates, bulk edit and layouts

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Tasks | Task lists | Organize tasks into named groups within a project or phase. | https://www.zoho.com/projects/task-management/essential-features.html | has | — | — |
| Tasks | Tasks with dates, duration, priority and progress | Core work items with assignees, start/due dates, duration, priority, and percent complete. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/customization/layouts-fields/articles/task-layout-and-fields | partial | Percent complete and planned duration fields on issues | feature inside a module |
| Tasks | Subtasks | Break complex tasks into child subtasks with parent roll-up context. | https://www.zoho.com/projects/task-details.html | has | — | — |
| Tasks | Multi-level subtask nesting | Support nested subtasks beyond a single child level with roll-up progress. | unverified | partial | Multi-level sub-issue nesting with progress roll-up | feature inside a module |
| Tasks | Task custom fields | Add custom fields (text, number, date, picklist, user, multi-select) to tasks/issues. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/customization/layouts-fields/articles/task-layout-and-fields | has | — | — |
| Tasks | Custom task statuses | Define custom workflow statuses and colors for tasks. | https://www.zoho.com/projects/task-management/essential-features.html | has | — | — |
| Tasks | Recurring tasks | Automatically recreate tasks on daily, weekly, monthly, yearly, or after-completion schedules. | https://help.zoho.com/portal/en/kb/projects/tasks/tasks/task-operations/articles/manage-tasks | missing | Recurring issues and scheduled maintenance tasks | feature inside a module |
| Tasks | Task templates | Pre-populated single-task templates with default fields and descriptions. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/customization/task-templates/articles/task-templates | has | — | — |
| Tasks | Task list templates with date offsets | Reusable task list templates that compute task start/due dates from project start offsets. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/customization/task-templates/articles/task-templates | missing | Task list templates with relative start-date offsets | feature inside a module |
| Tasks | Bulk edit tasks | Select multiple tasks and update status, assignee, dates, priority, or custom fields at once. | https://www.zoho.com/projects/task-management/essential-features.html | has | — | — |
| Tasks | Task form layouts | Custom form layouts with sections, widths, visibility, and conditional rules per work type. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/customization/layouts-fields/articles/task-layout-and-fields | has | — | — |
| Tasks | Task followers / watchers | Subscribe users to updates and notifications on specific tasks. | https://www.zoho.com/projects/task-details.html | has | — | — |
| Tasks | Task tags / labels | Attach color-coded labels to tasks for grouping and filtering. | https://help.zoho.com/portal/en/community/topic/tags-are-now-supported-in-the-latest-version-of-the-zoho-projects-ios-mobile-app | has | — | — |
| Tasks | Task reminders | Set one-time or relative reminders before a task's due date. | https://www.zoho.com/projects/task-details.html | partial | Per-issue due-date reminders for assignees and followers | feature inside a module |

### 4. Dependencies

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Dependencies | Four dependency types (FS, SS, FF, SF) | Link predecessor and successor tasks with Finish-to-Start, Start-to-Start, Finish-to-Finish, and Start-to-Finish relations. | https://www.zoho.com/sites/zweb/images/projects/ebooks/visualize-your-project-timeline-with-gantt-charts-in-projects.pdf | partial | Full FS, SS, FF and SF issue dependency types with lag | feature inside a module |
| Dependencies | Automatic dependency rescheduling | Automatically shift successor task dates when a predecessor's schedule changes. | https://www.zoho.com/sites/zweb/images/projects/ebooks/visualize-your-project-timeline-with-gantt-charts-in-projects.pdf | partial | Automatic successor rescheduling on dependency date changes | feature inside a module |
| Dependencies | Cross-project dependencies | Define blocking relationships between projects or tasks across different projects. | https://www.zoho.com/sites/zweb/images/projects/ebooks/visualize-your-project-timeline-with-gantt-charts-in-projects.pdf | has | — | — |
| Dependencies | Hard vs. soft dependency enforcement | Choose whether dependent tasks are strictly blocked from starting early or only warn on conflict. | unverified | missing | Strict and advisory dependency conflict modes | setting |

### 5. Gantt chart, baselines, critical path and resource view

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Gantt chart | Project Gantt timeline view | Visual horizontal bar chart of phases/goals, task lists, tasks, and subtasks over day/week/month zoom levels. | https://www.zoho.com/sites/zweb/images/projects/ebooks/visualize-your-project-timeline-with-gantt-charts-in-projects.pdf | has | — | — |
| Gantt chart | Interactive drag-and-drop Gantt editing | Drag bars to reschedule dates, resize durations, and draw dependency connectors directly on the Gantt chart. | https://www.zoho.com/sites/zweb/images/projects/ebooks/visualize-your-project-timeline-with-gantt-charts-in-projects.pdf | partial | Interactive drag-and-drop scheduling on the project Gantt chart | feature inside a module |
| Gantt chart | Multiple schedule baselines and variance | Save multiple baseline snapshots and display gray benchmark bars, slippage, and end-date variance. | https://www.zoho.com/projects/critical-path-and-baseline.html | has | — | — |
| Gantt chart | Critical path highlighting and slack lines | Highlight the longest dependent chain in red and render dotted slack lines for non-critical tasks. | https://help.zoho.com/portal/en/kb/projects/tasks/tasks/task-operations/articles/critical-path-27-12-2023 | partial | Slack line visualization and critical path toggle on Gantt UI | feature inside a module |
| Gantt chart | Weekend and holiday shading on Gantt | Visually shade non-working weekends and company holidays on the Gantt timeline. | https://www.zoho.com/sites/zweb/images/projects/ebooks/visualize-your-project-timeline-with-gantt-charts-in-projects.pdf | missing | Weekend and holiday shading on the project Gantt chart | feature inside a module |
| Gantt chart | Milestone-only Gantt view | Collapse the Gantt chart to display only top-level milestones/goals and phase bars. | https://www.zoho.com/sites/zweb/images/projects/ebooks/visualize-your-project-timeline-with-gantt-charts-in-projects.pdf | missing | Milestone and goal summary view on the Gantt chart | feature inside a module |
| Gantt chart | Gantt PDF / image export and print | Export the rendered Gantt chart as PDF or printable image for client status decks. | unverified | missing | Project Gantt chart PDF and image export | feature inside a module |
| Gantt chart | Resource Gantt view | Timeline grouped by team member showing each person's scheduled bars and over-allocation. | https://help.zoho.com/portal/en/kb/projects/reports/workload-report/articles/workload-report | missing | Resource timeline Gantt view grouped by assignee | feature inside a module |

### 6. Milestones

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Milestones | Milestones / phases with dates and owners | Major project checkpoints with start/end dates, owner, status, and linked task lists. | https://www.zoho.com/sites/zweb/images/projects/ebooks/visualize-your-project-timeline-with-gantt-charts-in-projects.pdf | has | — | — |
| Milestones | Internal vs. external milestone visibility | Mark milestones as internal-only or visible to client users in the client portal. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/profiles-and-roles/articles/profiles-and-roles-projects | partial | Client visibility toggle on goals and project deliverables | feature inside a module |
| Milestones | Milestone-based budget and billing | Attach a fixed fee or hour budget to a specific milestone/phase and invoice on completion. | https://help.zoho.com/portal/en/kb/projects/budget/articles/project-budget | planned in Invoice | Goal and phase fixed-amount milestone billing | feature inside a module |

### 7. Blueprints

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Blueprints | Visual drag-and-drop workflow blueprint editor | Graph canvas for designing allowed status states and directional transitions. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/automation/task-automation/articles/blueprint-projects | partial | Visual graph editor for workflow blueprints | feature inside a module |
| Blueprints | Before-transition guards (who and criteria) | Restrict who can execute a transition by role/owner/team and require entry field criteria. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/automation/task-automation/articles/blueprint-projects | partial | Field-criteria guards on workflow blueprint transitions | feature inside a module |
| Blueprints | During-transition prompts and mandatory fields | Prompt the user for mandatory fields, comments, or guidance text while executing a transition. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/automation/task-automation/articles/blueprint-projects | partial | Transition guidance messages and modal forms in blueprints | feature inside a module |
| Blueprints | After-transition automated actions | Fire field updates, email alerts, webhooks, or follow-up tasks immediately after a transition completes. | https://help.zoho.com/portal/en/kb/desk/automation/blueprint/articles/blueprint-overview | missing | Automated after-transition actions in workflow blueprints | feature inside a module |
| Blueprints | Common transitions (from any state) | Define global transitions (e.g., Cancel or Block) reachable from any status in the blueprint. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/automation/task-automation/articles/blueprint-projects | has | — | — |

### 8. Kanban and agile boards, sprints, backlog, epics and burndown

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Agile and boards | Kanban board view | Drag-and-drop cards grouped by status, priority, assignee, or task list. | https://www.zoho.com/projects/task-management/essential-features.html | has | — | — |
| Agile and boards | Kanban WIP limits | Set minimum and maximum Work-In-Progress limits per board column with visual warnings. | https://www.zoho.com/de/sprints/scrum-board.html | missing | Column work-in-progress limits on Kanban boards | setting |
| Agile and boards | Board swimlanes | Group board cards horizontally by epic/goal, assignee, priority, or work item type. | https://www.zoho.com/de/sprints/scrum-board.html | missing | Configurable horizontal swimlanes on Kanban boards | feature inside a module |
| Agile and boards | Sprints / iterative cycles | Time-boxed iterations with start/end dates, sprint goals, and completion rollover. | https://www.zoho.com/projects/integrations/zoho-sprints.html | has | — | — |
| Agile and boards | Backlog management and prioritization | Dedicated backlog view for grooming, estimating, and dragging items into active sprints/cycles. | https://www.zoho.com/de/sprints/scrum-board.html | partial | Dedicated sprint backlog planning and drag-to-cycle view | feature inside a module |
| Agile and boards | Epics / initiatives | Large cross-sprint work streams that group user stories and issues with roll-up progress. | https://www.zoho.com/de/sprints/scrum-board.html | has | — | — |
| Agile and boards | Burndown, burnup and velocity charts | Sprint burndown, burnup, velocity, and cumulative flow diagrams based on story points or issue count. | https://www.zoho.com/projects/integrations/zoho-sprints.html | missing | Cycle burndown, burnup and velocity charts | feature inside a module |
| Agile and boards | Estimation points / story points | Numeric story-point estimates on issues for sprint capacity and velocity tracking. | https://www.zoho.com/de/sprints/scrum-board.html | partial | Story point estimation and cycle capacity totals | feature inside a module |

### 9. Issue tracker, bugs, custom statuses, severity, classification, issue templates and web forms

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Issue tracker | Bug and issue tracking | Dedicated bug/issue lifecycle with reporter, assignee, reproduction details, and resolution. | https://www.zoho.com/projects/issue-tracking.html | has | — | — |
| Issue tracker | Custom issue statuses and workflows | User-defined issue states and allowed transitions per work item type. | https://www.zoho.com/projects/bug-tracking-software.html | has | — | — |
| Issue tracker | Issue severity and classification fields | Built-in or configurable severity (Show Stopper, Critical, Major, Minor) and classification (Bug, Crash, Performance, Security) fields. | https://www.zoho.com/projects/bug-tracking-software.html | partial | Built-in severity and classification fields for bug work items | feature inside a module |
| Issue tracker | Issue templates | Pre-filled templates for structured bug reports and intake requests. | https://www.zoho.com/projects/issue-tracking.html | has | — | — |
| Issue tracker | Public web forms (web-to-issue) | Embeddable or shareable public web forms that create issues or client requests with mapped custom fields. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/customization/customization-concept/articles/zoho-projects-web-forms | missing | Public intake forms for client requests and bug reports | module |
| Issue tracker | Issue SLA rules and multi-level escalation | Response and resolution SLA clocks with business-hour calendars and up to four escalation levels on breach. | https://help.zoho.com/portal/en/kb/bugtracker/settings/bug-settings/automation/articles/service-level-agreement-sla | missing | Issue SLA targets, business calendars and breach escalation | module |
| Issue tracker | Convert issue to task (or vice versa) | Change a bug/issue into a standard project task while preserving history and links. | unverified | has | — | — |

### 10. Timesheets, timers, approval, billing and invoices, budgets, expenses and retainers

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Time and billing | Live task timer (start, pause, resume, stop) | Run a real-time timer on any task with pause/resume, notes, and quick save from any screen. | https://www.zoho.com/invoice/help/timesheet/timesheet-logtime.html | partial | Global shell timer with pause, resume and quick entry | feature inside a module |
| Time and billing | Manual and bulk weekly time logging | Log time manually by duration or start/end time, or enter hours across tasks in a weekly grid. | https://www.zoho.com/invoice/help/timesheet/timesheet-logtime.html | partial | Weekly grid bulk time entry backed by Time service | feature inside a module |
| Time and billing | Billable vs. non-billable time entries | Mark each time entry as billable or non-billable and filter timesheets by billing status. | https://www.zoho.com/invoice/help/timesheet/timesheet-logtime.html | partial | Projects time tracking backed by Time service | module |
| Time and billing | Internal timesheet submission and approval | Submit timesheets for manager review with single or bulk approve/reject and recall. | https://www.zoho.com/us/billing/help/timesheet/timesheet-approvals.html | partial | Internal timesheet approval synced with Time and Billing | feature inside a module |
| Time and billing | Customer timesheet approval in portal | Send timesheet packets to clients in the portal for formal sign-off before invoicing. | https://www.zoho.com/billing/help/time-tracking/timesheet-approvals/customer-approval.html | planned in Invoice | Client timesheet approval packets in the contact portal | feature inside a module |
| Time and billing | Flexible billing methods (fixed, staff, task, project) | Bill projects by fixed cost, project hourly rate, staff hourly rate, or per-task charge type. | https://help.zoho.com/portal/en/kb/projects/budget/articles/project-budget | planned in Invoice | Per-task charge types and fixed-amount billing in Projects | feature inside a module |
| Time and billing | Invoice generation from approved time and milestones | Convert approved billable hours, fixed charges, and expenses into client invoices with human-readable lines and release-on-void. | https://www.zoho.com/om/books/accounting-software/manage-projects/ | planned in Invoice | Human-readable invoice lines and time release on void in Projects | feature inside a module |
| Time and billing | Project and phase budgets (hours and money) | Track overall project or per-phase hour and cost budgets with threshold alerts. | https://help.zoho.com/portal/en/kb/projects/budget/articles/project-budget | partial | Projects finance backed by Billing projects and charges | module |
| Time and billing | Staff cost rates and planned-vs-actual cost | Configure internal cost-per-hour per user and compare planned vs. actual labor cost and margin. | https://help.zoho.com/portal/en/kb/projects/reports/planned-vs-actual/articles/planned-vs-actual-hours-for-tasks | planned in Invoice | Planned-vs-actual hours, labor cost and margin report | feature inside a module |
| Time and billing | Project expense tracking and pass-through billing | Record project expenses (travel, software, vendors) with receipts and pass billable expenses onto invoices. | https://www.zoho.com/en-de/books/help/projects/functions.html | missing | Project expense tracking and pass-through invoicing | feature inside a module |
| Time and billing | Retainer invoices and recurring hour banks | Collect advance retainers or recurring monthly hour banks, draw down usage, and bill overages. | https://www.zoho.com/billing/help/retainer-invoice/retainer-project-create.html | planned in Invoice | Retainer hour banks with included hours and overage billing | feature inside a module |
| Time and billing | Customers module local billing resilience | Keep the Customers module functional or cleanly gated when hosted 876 Billing is not configured. | https://www.zoho.com/om/books/accounting-software/manage-projects/ | partial | Customers module fails when local billing provider is active | feature inside a module |

### 11. Resource utilization, workload, leave, holidays and work hours

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Resource management | Resource utilization chart and heatmap | Color-coded bar, heatmap, and timeline views showing under-, optimal-, and over-allocated staff. | https://help.zoho.com/portal/en/kb/projects/reports/workload-report/articles/workload-report | partial | Resource allocation timeline and utilization heatmap | feature inside a module |
| Resource management | Cross-project global workload report | Aggregate each team member's allocated hours across every active project in the organization. | https://help.zoho.com/portal/es/community/topic/cross-project-resource-capacity-planning-view-for-all-users | partial | Cross-project resource capacity and workload view | feature inside a module |
| Resource management | Over-allocation warnings during assignment | Display real-time availability warnings when assigning a task to an overbooked user. | https://help.zoho.com/portal/en/kb/projects/reports/workload-report/articles/workload-report | missing | Assignee capacity and over-allocation warnings on issues | feature inside a module |
| Resource management | Organization business hours and work weeks | Configure standard working days and daily hours per organization or project for scheduling and capacity. | https://help.zoho.com/portal/en/community/topic/business-hours-skip-weekends-and-holidays | missing | Organization and project business-hours calendar settings | setting |
| Resource management | Company holidays and weekend skipping | Define portal holidays and automatically skip weekends/holidays when scheduling tasks and dependencies. | https://help.zoho.com/portal/en/community/topic/business-hours-skip-weekends-and-holidays | missing | Organization holiday calendar with non-working day scheduling | setting |
| Resource management | Team member leave and PTO calendar | Record individual vacations, sick leave, and time off so capacity and scheduling exclude unavailable days. | https://help.zoho.com/portal/en/community/topic/how-can-i-sync-or-setup-holiday-or-pto-of-users-on-zoho-projects | missing | Member leave and time-off records in capacity planning | feature inside a module |

### 12. Documents, folders, versions, file attachments and cloud storage

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Documents and files | Project document folders | Organize uploaded project files into nested folders inside a dedicated Files/Documents tab. | https://help.zoho.com/portal/en/kb/projects/documents/articles/upload-files | partial | Folder hierarchy for project document register and files | feature inside a module |
| Documents and files | File versioning and revision history | Upload new versions of a file while preserving prior versions and version notes. | https://help.zoho.com/portal/en/kb/projects/documents/articles/upload-files | partial | File version history on project document attachments | feature inside a module |
| Documents and files | Work item file attachments | Attach files directly to tasks, issues, comments, and discussions. | https://help.zoho.com/portal/en/kb/projects/documents/articles/upload-files | has | — | — |
| Documents and files | Wiki / project pages | Collaborative rich-text documentation pages and knowledge bases scoped to a project. | https://help.zoho.com/portal/en/kb/projects/projects/project-operations/articles/pages-27-12-2023 | has | — | — |
| Documents and files | External cloud storage file picker (Google Drive, OneDrive, Dropbox) | Browse and link files from Google Drive or other cloud drives directly onto tasks and projects. | https://help.zoho.com/portal/en/kb/projects/extensions/collaboration/articles/google-drive-for-zoho-projects | missing | Cloud storage file picker for Google Drive and OneDrive | feature inside a module |
| Documents and files | Automatic project cloud folder sync (WorkDrive style) | Automatically provision a synced cloud team folder per project with mirrored permissions. | https://help.zoho.com/portal/en/community/topic/zoho-project-%E2%80%93-workdrive-integration | missing | — | — |

### 13. Forums, feeds, chat and status updates, announcements and notes

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Collaboration | Project forums / threaded discussions | Long-form categorized discussion threads with file attachments and replies. | https://help.zoho.com/portal/en/kb/projects/projects/project-operations/articles/create-a-forum | has | — | — |
| Collaboration | Sticky forum posts and project announcements | Pin key topics to the top of discussions and broadcast announcements via email to project members and clients. | https://help.zoho.com/portal/en/kb/projects/faqs/forums/articles/forums-8-2-2024 | partial | Pinned discussions and project broadcast announcements | feature inside a module |
| Collaboration | Project activity feed | Chronological social-style feed showing task completions, comments, uploads, and member changes. | https://help.zoho.com/portal/en/kb/projects/collaboration/feeds-1/articles/zoho-projects-feed | has | — | — |
| Collaboration | Quick team status updates / check-ins | Post short status check-ins directly to the project feed to share daily progress. | https://help.zoho.com/portal/en/kb/projects/collaboration/feeds-1/articles/zoho-projects-feed | has | — | — |
| Collaboration | Comments, reactions and @mentions | Nested comments with attachments, emoji reactions, and `@user` or `@team` mentions. | https://help.zoho.com/portal/en/kb/projects/collaboration/feeds-1/articles/zoho-projects-feed | has | — | — |
| Collaboration | Built-in project chat channels (Cliq style) | Real-time chat rooms scoped to a project with message-to-task conversion and audio/video calls. | https://help.zoho.com/portal/en/kb/projects/collaboration/discuss-1/articles/chat-22-11-2024 | missing | — | — |
| Collaboration | Quick task and meeting notes (Notebook style) | Lightweight personal or shared notes linked directly to tasks, issues, or timer sessions. | https://help.zoho.com/portal/en/kb/notebook/integrations-1/zoho-ecosystem-1/articles/notebook-extension-in-zoho-projects-zoho | missing | Lightweight notes attached to issues and timer entries | feature inside a module |

### 14. Calendar and events

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Calendar and events | Project and workspace calendar view | Month/week/day calendar showing scheduled events, milestones/goals, and task due dates. | https://help.zoho.com/portal/en/kb/projects/collaboration/calendar/articles/sync-with-calendars | has | — | — |
| Calendar and events | Recurring calendar events | Create repeating meetings and project events with recurrence rules. | https://help.zoho.com/portal/en/kb/projects/collaboration/calendar/articles/sync-with-calendars | has | — | — |
| Calendar and events | Event reminders | Configure advance reminder notifications before scheduled calendar events. | https://help.zoho.com/portal/en/kb/projects/extensions/meeting-calendar-sync/articles/google-calendar-for-zoho-projects | partial | Configurable advance reminders for calendar events | feature inside a module |
| Calendar and events | Read-only iCalendar (.ics) subscription feed | Generate a tokenized `.ics` feed URL so users can subscribe to project dates in Apple, Google, or Outlook Calendar. | https://help.zoho.com/portal/en/kb/projects/collaboration/calendar/articles/sync-with-calendars | missing | Tokenized iCalendar subscription feeds for project schedules | feature inside a module |
| Calendar and events | Two-way Google Calendar / Outlook sync | Create, edit, and sync calendar events bidirectionally with Google Calendar or Microsoft Outlook. | https://help.zoho.com/portal/en/kb/projects/extensions/meeting-calendar-sync/articles/google-calendar-for-zoho-projects | missing | Two-way Google Calendar and Outlook event sync | feature inside a module |

### 15. Reports, dashboards, custom views and filters

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Reports and views | Pre-built task, issue, time and budget reports | Standard operational reports covering overdue issues, aging, cycle time, workload, time summary, and budget variance. | https://www.zoho.com/de/projects/reports-integration.html | has | — | — |
| Reports and views | Earned Value Management (EVM) report | Calculate PV, EV, AC, CV, SV, CPI, SPI, and typical/atypical forecasted completion cost on project dashboards. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/portal-configuration/articles/earned-value-management | missing | Earned value management metrics and forecast report | feature inside a module |
| Reports and views | Saved custom views and filter presets | Save complex filter and sort combinations as named personal or shared custom views across lists and boards. | https://www.zoho.com/de/projects/reports-integration.html | partial | Saved personal and shared custom views for issues and projects | feature inside a module |
| Reports and views | Dynamic viewer filters on dashboards | Allow dashboard viewers to slice charts by project, date range, team, or owner without editing the dashboard. | https://www.zoho.com/de/projects/reports-integration.html | partial | Interactive runtime filters on custom dashboards | feature inside a module |
| Reports and views | Scheduled report email delivery | Automatically generate and email PDF/CSV reports to stakeholders on a weekly or monthly cadence. | unverified | missing | Scheduled email delivery for project and executive reports | feature inside a module |
| Reports and views | Drag-and-drop ad-hoc BI report builder (Zoho Analytics style) | Cross-module drag-and-drop pivot/chart builder for arbitrary custom reporting. | https://www.zoho.com/de/projects/reports-integration.html | partial | Custom cross-module report builder with chart and pivot views | feature inside a module |
| Reports and views | AI execution cost and margin roll-up per engagement | Combine human time/billing with AI agent runtime and token spend per client engagement. | unverified | partial | AI execution cost and margin roll-up per engagement | feature inside a module |

### 16. Automation, workflow rules, webhooks, custom functions, schedules and SLAs

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Automation | Event-driven workflow rules | Trigger automated actions when projects, tasks, issues, or custom records are created, edited, or change status. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/automation/project-automation/articles/workflow-rules-for-projects | has | — | — |
| Automation | Layout-scoped workflow rules | Bind workflow rules to specific form layouts as well as globally across all layouts. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/automation/project-automation/articles/workflow-rules-for-projects | missing | Layout-scoped conditions on automation workflow rules | feature inside a module |
| Automation | Relative time-based workflow actions | Schedule actions relative to a record's date field (e.g., 2 days before due date or 24 hours after creation). | https://www.zoho.com/billing/help/settings/automation.html | partial | Relative date-offset triggers in automation rules | feature inside a module |
| Automation | Automated field updates | Automatically modify standard or custom fields on a matching record when a rule fires. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/automation/project-automation/articles/workflow-rules-for-projects | has | — | — |
| Automation | Automated email alerts with merge templates | Send templated emails with dynamic record merge fields to assignees, owners, or clients from workflow rules. | https://help.zoho.com/portal/pt/community/topic/project-automation-in-zoho-projects-8-5-2023 | partial | Templated email alerts with merge fields in automation rules | feature inside a module |
| Automation | Outbound webhooks | Send signed HTTP POST/GET JSON payloads to external endpoints on workspace events or workflow triggers. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/automation/project-automation/articles/webhooks-for-projects | has | — | — |
| Automation | Recurring scheduled automation jobs | Run an automation rule or script on a recurring cron/calendar schedule without requiring a record edit. | https://help.zoho.com/portal/en/community/topic/power-of-automation-automatically-notify-project-owners-via-email-when-a-project-is-overdue | missing | Cron-scheduled workspace automation rules | feature inside a module |
| Automation | Custom serverless functions (Deluge scripting) | Author and execute custom inline server scripts connected via OAuth to transform records or call external APIs. | https://help.zoho.com/portal/pt/community/topic/project-automation-in-zoho-projects-8-5-2023 | missing | — | — |
| Automation | SLA escalation automation | Trigger automated reassignment, priority bump, and multi-tier alerts when an SLA clock breaches. | https://help.zoho.com/portal/en/kb/bugtracker/settings/bug-settings/automation/articles/service-level-agreement-sla | missing | SLA breach escalation actions in automation rules | feature inside a module |

### 17. Client users, portal, roles, permissions and profiles

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Portal and access | Client users and unified client portal | External client accounts with isolated visibility into shared projects, deliverables, requests, approvals, and invoices. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/profiles-and-roles/articles/profiles-and-roles-projects | partial | Unified contact client portal retiring legacy client grants | module |
| Portal and access | External visibility flag across modules | Mark individual tasks, milestones, documents, and discussions as internal-only vs. client-visible. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/profiles-and-roles/articles/profiles-and-roles-projects | partial | Consistent client visibility controls across portal modules | feature inside a module |
| Portal and access | Hierarchical organizational roles | Define reporting roles (e.g., Manager, Team Lead, Client Stakeholder) that govern record visibility hierarchy. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/profiles-and-roles/articles/profiles-and-roles-projects | partial | Hierarchical organization roles for scoped record visibility | setting |
| Portal and access | Custom permission profiles and cloneable client profiles | Clone default internal or client profiles to create granular view/add/edit/delete/export permission sets per module. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/profiles-and-roles/articles/profiles-projects | partial | Custom cloneable permission profiles for members and clients | setting |
| Portal and access | Three-tier permission matrix (portal, project, module) | Control privileges independently at organization, project, and module levels. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/profiles-and-roles/articles/permission-sets-projects | partial | Module-level CRUD and export permission matrix | setting |
| Portal and access | Custom domain mapping for client portal | Serve the client portal on a custom CNAME domain (e.g., `portal.agency.com`) instead of the platform host. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/portal-configuration/articles/custom-domain-mapping | missing | Custom domain CNAME mapping for the client portal | setting |
| Portal and access | White-label portal branding and custom sender email | Replace platform logo/name with agency branding and send portal emails from a verified custom sender domain. | https://help.zoho.com/portal/en/community/topic/zoho-projects-company-branding | missing | White-label client portal branding and verified sender email | setting |

### 18. Notifications and email integration

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Notifications and email | In-app notification center and per-event preferences | Inbox and notification bell with user-configurable channel preferences per event type. | https://www.zoho.com/de/projects/email-collaboration.html | has | — | — |
| Notifications and email | Project and task-list email aliases (email-to-task) | Forward or send emails to a unique project or task-list address to create tasks with subject priority markers and attachments. | https://help.zoho.com/portal/en/kb/projects/zoho-projects-overview/articles/email-project-management-in-zoho-projects | missing | Inbound email aliases to create issues and client requests | feature inside a module |
| Notifications and email | Reply by email to add comments | Reply directly to notification emails (or send to a task comment alias) to append comments to an issue thread. | https://www.zoho.com/de/projects/email-collaboration.html | missing | Reply-by-email threading onto issue and request comments | feature inside a module |
| Notifications and email | Custom notification email templates | Customize HTML/text notification email templates with merge placeholders for assignments, updates, and SLA alerts. | https://www.zoho.com/de/projects/email-collaboration.html | missing | Custom organization email templates with merge placeholders | setting |
| Notifications and email | Daily / weekly email digest summaries | Bundle non-urgent notifications into a scheduled daily or weekly summary email. | unverified | missing | Daily and weekly email notification digests | setting |

### 19. Integrations and marketplace

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Integrations | GitHub integration (issues, PRs, commits) | Sync GitHub issues, link commits and pull requests via issue keys, and track development status. | https://help.zoho.com/portal/en/kb/projects/integration/other-apps/articles/bitbucket-integration-projects | has | — | — |
| Integrations | GitLab and Bitbucket repository integration | Link GitLab and Bitbucket commits, branches, and merge/pull requests to issues via webhooks. | https://help.zoho.com/portal/en/kb/projects/integration/other-apps/articles/projects-gitlab-integration | missing | GitLab and Bitbucket commit and pull request integration | feature inside a module |
| Integrations | Slack integration | Post real-time project updates, issue notifications, and status alerts into Slack channels and create issues from Slack. | https://help.zoho.com/portal/en/kb/projects/integration/other-apps/articles/slack-integration | missing | Slack channel notifications and slash-command issue creation | feature inside a module |
| Integrations | Microsoft Teams integration | Embed project boards/lists inside Teams channels, update assignees, and receive channel notifications. | https://help.zoho.com/portal/en/kb/projects/integration/microsoft/articles/microsoft-integrations | missing | Microsoft Teams channel notifications and embedded tab | feature inside a module |
| Integrations | Google Workspace / Gmail add-on | Convert Gmail threads into issues and import Google Workspace users. | https://help.zoho.com/portal/en/kb/projects/extensions/collaboration/articles/google-drive-for-zoho-projects | missing | Gmail add-on to convert emails into project issues | feature inside a module |
| Integrations | CRM deal-to-project handoff (Zoho CRM style) | Convert a won CRM deal or accepted quote directly into a provisioned project from a template. | https://help.zoho.com/portal/en/kb/crm/integrations/zoho/zoho-projects/articles/overview-zoho-projects-crm-integration | partial | Automatic project creation from accepted Billing quotes | feature inside a module |
| Integrations | Support desk ticket-to-issue bridge (Zoho Desk style) | Escalate customer support tickets into linked engineering issues and sync status back to support. | https://www.zoho.com/projects/issue-tracking.html | partial | Two-way bridge between client requests and engineering issues | feature inside a module |
| Integrations | Accounting / invoicing sync (Zoho Books / Invoice style) | Sync projects, tasks, approved timesheets, expenses, and milestones with 876 Billing and Invoice. | https://www.zoho.com/om/books/accounting-software/manage-projects/ | planned in Invoice | Bidirectional project and task link with 876 Billing | feature inside a module |
| Integrations | Third-party extension marketplace | Public app store allowing third-party developers to package and install custom widgets and connectors. | https://help.zoho.com/portal/en/kb/projects/extensions/meeting-calendar-sync/articles/google-calendar-for-zoho-projects | missing | — | — |

### 20. Import and export

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Import and export | CSV and Excel (XLS/XLSX) task import with field mapping | Upload spreadsheets (up to multi-thousand rows) with interactive column, status, date, and user mapping. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/import-data/articles/import-tasks-from-files | partial | Generic CSV and Excel issue importer with column mapping | feature inside a module |
| Import and export | Microsoft Project (MPP / MPX) import | Import Microsoft Project `.mpp` / `.mpx` schedules including tasks, dates, durations, and dependencies. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/import-data/articles/import-tasks-from-files | missing | Microsoft Project MPP and MPX schedule importer | feature inside a module |
| Import and export | Jira Cloud and Server direct migration | Migrate projects, issues, custom fields, statuses, comments, and attachments directly from Jira. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/import-data/articles/import-jira-projects | missing | Jira Cloud and Server project migration importer | feature inside a module |
| Import and export | Basecamp direct migration | Migrate Basecamp projects, discussions, documents, feeds, and calendar events. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/import-data/articles/import-basecamp | missing | — | — |
| Import and export | GitHub and Linear importers | Import issues, people, attachments, and comments from GitHub and Linear. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/import-data/articles/import-jira-projects | has | — | — |
| Import and export | CSV / Excel export for issues, goals and timesheets | Export filtered work items, goals, and time logs to CSV or Excel spreadsheets. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/data-administration/articles/projects-data-administration | partial | Excel XLSX and filtered PDF export for issues and timesheets | feature inside a module |

### 21. Search

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Search | Global cross-module search | Single search bar querying across projects, issues, goals, comments, docs, discussions, and attachments with project/module filters. | https://help.zoho.com/portal/en/community/topic/global-search-functionality-is-now-made-available-in-zoho-projects-android-mobile-app | partial | Global cross-module full-text search with faceted filters | feature inside a module |
| Search | Tag directory and cross-project tag filter | Browse all workspace tags/labels from one directory and filter projects, issues, and discussions by tag. | https://help.zoho.com/portal/en/community/topic/tags-are-now-supported-in-the-latest-version-of-the-zoho-projects-ios-mobile-app | has | — | — |
| Search | Natural-language conversational search (Zia Search) | Query workspace records using plain English questions (e.g., "overdue high-priority issues for Acme"). | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/portal-configuration/articles/zia-projects | missing | Natural-language semantic search across projects and issues | feature inside a module |

### 22. Mobile apps

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Mobile apps | Native iOS and Android apps | Dedicated mobile clients for browsing tasks, updating status, commenting, push notifications, and running timers. | https://play.google.com/store/apps/details?id=com.zoho.projects&hl=en | missing | Responsive mobile PWA with push notifications and mobile timer | module |
| Mobile apps | Offline view and queued time/task capture | View cached tasks and log time entries offline, syncing automatically once back online. | https://play.google.com/store/apps/details?id=com.zoho.projects&hl=en | missing | Offline cache and queued time logging in mobile PWA | feature inside a module |
| Mobile apps | Apple Watch companion app and iOS Lock Screen widgets | Wrist timers, task notifications, and iOS Control Center / Lock Screen search widgets. | https://apps.apple.com/in/app/zoho-projects-work-management/id511887920 | missing | — | — |

### 23. API and SDKs

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| API and SDKs | Versioned REST API with pagination and ISO-8601 dates | Public REST API (`/v1/...`) covering projects, issues, goals, time, webhooks, and custom records. | https://projects.zoho.com/api-docs | has | — | — |
| API and SDKs | OAuth 2.0 app registration and scoped tokens | Self-serve developer console to register OAuth 2.0 clients with granular scopes and refresh tokens. | https://help.zoho.com/portal/en/kb/projects/faqs/oauth-2-0/articles/oauth-2-0 | partial | Self-serve OAuth 2.0 application credentials and scoped API tokens | feature inside a module |
| API and SDKs | TypeScript SDK and MCP server | Typed client SDK (`sdk/src/`) and Model Context Protocol server (`mcp/`) for programmatic and AI-agent access. | https://projects.zoho.com/api-docs | has | — | — |
| API and SDKs | Public interactive OpenAPI / API docs portal | Browsable interactive API reference for external developers and integrators. | https://projects.zoho.com/api-docs | partial | Public interactive OpenAPI reference for the Projects API | feature inside a module |

### 24. Security, audit logs and data backup

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| Security and compliance | Workspace audit logs (user and automated actions) | Filterable, exportable audit trail of all direct user actions and automated rule/blueprint changes. | https://help.zoho.com/portal/en/kb/projects/security-compliance-zohoprojects/articles/audit-logs-in-zoho-projects | partial | Organization audit log viewer and CSV export | feature inside a module |
| Security and compliance | Full workspace data backup export | On-demand (daily-throttled) full organization backup packaged as CSV/ZIP with expiring download link. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/data-administration/articles/projects-data-administration | missing | On-demand full workspace data backup ZIP export | setting |
| Security and compliance | Recycle bin (soft-delete trash and restore) | Move deleted projects, goals, task lists, issues, time logs, and templates to a recoverable trash bin with role-scoped restore. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/data-administration/articles/recycle-bin-9-3-2025 | partial | Organization recycle bin for restoring deleted projects and records | feature inside a module |
| Security and compliance | SSO / SAML and MFA authentication policies | Enterprise SAML SSO and multi-factor authentication enforcement for organization sign-in. | https://help.zoho.com/portal/en/kb/projects/integration/microsoft/articles/microsoft-integrations | has | — | — |
| Security and compliance | IP address allowlist restrictions | Restrict organization sign-in and API access to approved corporate CIDR / IP ranges. | unverified | missing | Organization IP allowlist access restrictions | setting |

### 25. AI assistant (Zia / AI Hub)

| Area | Feature | What it does | Source URL | 876 Projects status | Proposed Issue title | Kind |
| --- | --- | --- | --- | --- | --- | --- |
| AI assistant | Multi-LLM AI Hub and model routing | Configure and switch between multiple AI model providers with organization-level governance. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/portal-configuration/articles/zia-projects | has | — | — |
| AI assistant | AI-generated task and breakdown drafts | Generate preliminary task lists and issue checklists from a project brief or milestone description. | https://www.zoho.com/projects/ai.html | partial | AI task and checklist generation from project and goal briefs | feature inside a module |
| AI assistant | AI issue and thread summarization | Condense long issue descriptions, comment threads, and project updates into short executive summaries. | https://www.zoho.com/projects/ai.html | missing | One-click AI summary for long issue threads and project updates | feature inside a module |
| AI assistant | AI comment and brief translation | Translate issue descriptions, comments, and client messages across languages for distributed teams and clients. | https://www.zoho.com/projects/ai.html | missing | Inline AI translation for issues, comments and portal messages | feature inside a module |
| AI assistant | AI-powered report insights | Surface automated bottleneck, delay-risk, and resource-imbalance callouts on report pages. | https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/portal-configuration/articles/zia-projects | missing | Automated AI bottleneck and risk insights on project reports | feature inside a module |

## Not worth adding

These Zoho Projects capabilities are either Zoho-ecosystem artifacts, low-ROI maintenance burdens, or poor fits for 876 Projects' architecture:

1. **Built-in real-time chat and audio/video calling (Zoho Cliq style):** Agencies and engineering teams already standardize on Slack, Microsoft Teams, Discord, or Google Meet. Maintaining a full real-time chat and WebRTC stack inside Projects duplicates those tools without winning deals; tight Slack/Teams integrations deliver far more value.
2. **Proprietary serverless scripting language (Deluge custom functions):** Building, sandboxing, and maintaining a bespoke scripting runtime is high-risk and unnecessary when 876 Projects already offers typed REST/SDK APIs, outbound webhooks, automation rules, and AI agent runs.
3. **Public third-party extension marketplace (Zoho Marketplace style):** Premature until 876 Projects has stable public OAuth 2.0 apps and a large external developer ecosystem. First-party integrations (GitHub, GitLab, Slack, Teams, Google Calendar/Drive, Billing/Time) cover 95% of demand first.
4. **Automatic Zoho WorkDrive-style cloud team folder mirroring:** Tightly coupled to Zoho's proprietary office suite (`Writer/Sheet/Show`). A lightweight file picker for Google Drive/OneDrive plus 876's canonical Storage-backed Document Register is cleaner and avoids two-way folder permission drift.
5. **Apple Watch companion app and iOS Lock Screen widgets:** Very narrow usage relative to the cost of maintaining native watchOS/iOS widget targets. A fast, responsive mobile PWA with push notifications and a quick timer covers mobile needs at a fraction of the cost.
6. **Direct Basecamp 3 API migrator:** Low demand compared to Jira, Linear, GitHub, and generic CSV/Excel import; Basecamp exports can be imported through the generic CSV/Excel mapper.
7. **Cosmetic dashboard background themes:** Pure visual chrome that adds UI maintenance and accessibility contrast risk without helping delivery or billing workflows.

## Unverified claims

The following items could not be confirmed directly from public Zoho Projects help pages in this session and are marked `unverified` in the table above:

- **Strict project date enforcement:** Zoho Projects' strict-project toggle preventing child task/milestone dates outside project dates is commonly referenced in community discussions, but no canonical `help.zoho.com` article was retrieved directly in this session.
- **Multi-level subtask nesting:** Subtasks are verified on `zoho.com/projects/task-details.html`, but exact nesting depth limits (e.g., whether subtasks nest beyond one level) were not confirmed from a retrieved help page.
- **Hard vs. soft dependency enforcement:** Dependency types (FS, SS, FF, SF) and auto-rescheduling are verified, but the exact Zoho Projects UI setting distinguishing hard vs. soft dependency enforcement was not confirmed from a retrieved help page.
- **Gantt PDF / image export and print:** Dashboard PDF export is verified, but direct Gantt chart PDF/PNG export options were not confirmed from a retrieved help page.
- **Convert issue to task (or vice versa):** Conversion between Zoho Projects BugTracker issues and project tasks was not confirmed from a retrieved help page (note: in 876 Projects both are unified `Issue` records with a `workItemType`, so status is `has`).
- **Scheduled report email delivery:** Report export is verified, but recurring scheduled email delivery of native Zoho Projects reports (outside Zoho Analytics) was not confirmed from a retrieved help page.
- **Daily / weekly email digest summaries:** Email notifications and custom templates are verified, but native digest bundling cadence in Zoho Projects was not confirmed from a retrieved help page.
- **IP address allowlist restrictions:** Managed centrally via Zoho Directory / Zoho Accounts rather than directly inside Zoho Projects settings; no Zoho Projects-specific IP allowlist help URL was retrieved.
- **AI execution cost and margin roll-up per engagement:** Included as an 876 differentiator from report 01 (`PROJ-333`), not a verified Zoho Projects feature.

## Sources

### Public Zoho Projects and Zoho ecosystem documentation

- Portal Home & Portfolio Dashboard: https://help.zoho.com/portal/en/kb/projects/portal-home/portal-home
- Project Dashboard: https://help.zoho.com/portal/en/kb/projects/projects/project-operations/articles/dashboard-projects
- Project Groups: https://help.zoho.com/portal/en/kb/projects/projects/project-operations/articles/project-groups
- Project Templates: https://www.zoho.com/projects/project-template.html
- Project Layouts, Custom Fields & Statuses: https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/customization/layouts-fields/articles/project-layouts-and-fields
- Essential Task Management Features: https://www.zoho.com/projects/task-management/essential-features.html
- Task Details & Subtasks: https://www.zoho.com/projects/task-details.html
- Task Layouts & Custom Fields: https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/customization/layouts-fields/articles/task-layout-and-fields
- Manage Tasks & Recurring Tasks: https://help.zoho.com/portal/en/kb/projects/tasks/tasks/task-operations/articles/manage-tasks
- Task Templates: https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/customization/task-templates/articles/task-templates
- Gantt Charts & Dependencies eBook: https://www.zoho.com/sites/zweb/images/projects/ebooks/visualize-your-project-timeline-with-gantt-charts-in-projects.pdf
- Critical Path: https://help.zoho.com/portal/en/kb/projects/tasks/tasks/task-operations/articles/critical-path-27-12-2023
- Critical Path and Baselines: https://www.zoho.com/projects/critical-path-and-baseline.html
- Blueprints in Zoho Projects: https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/automation/task-automation/articles/blueprint-projects
- Blueprint Overview (Before / During / After): https://help.zoho.com/portal/en/kb/desk/automation/blueprint/articles/blueprint-overview
- Zoho Sprints Integration & Agile: https://www.zoho.com/projects/integrations/zoho-sprints.html
- Scrum Board, Backlog, Epics & WIP Limits: https://www.zoho.com/de/sprints/scrum-board.html
- Issue Tracking Overview: https://www.zoho.com/projects/issue-tracking.html
- Bug Tracking Software (Severity, Classification, Statuses): https://www.zoho.com/projects/bug-tracking-software.html
- Web Forms (Web-to-Issues): https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/customization/customization-concept/articles/zoho-projects-web-forms
- Service Level Agreements (SLAs): https://help.zoho.com/portal/en/kb/bugtracker/settings/bug-settings/automation/articles/service-level-agreement-sla
- Timesheets & Timers: https://www.zoho.com/invoice/help/timesheet/timesheet-logtime.html
- Timesheet Approvals (Internal): https://www.zoho.com/us/billing/help/timesheet/timesheet-approvals.html
- Timesheet Approvals (Customer): https://www.zoho.com/billing/help/time-tracking/timesheet-approvals/customer-approval.html
- Project Budget & Billing Methods: https://help.zoho.com/portal/en/kb/projects/budget/articles/project-budget
- Project Accounting & Invoicing (Zoho Books): https://www.zoho.com/om/books/accounting-software/manage-projects/
- Project Expenses & Cost Tracking: https://www.zoho.com/en-de/books/help/projects/functions.html
- Retainer Invoices for Projects: https://www.zoho.com/billing/help/retainer-invoice/retainer-project-create.html
- Planned vs. Actual Hours & Cost Report: https://help.zoho.com/portal/en/kb/projects/reports/planned-vs-actual/articles/planned-vs-actual-hours-for-tasks
- Workload Report & Resource Utilization: https://help.zoho.com/portal/en/kb/projects/reports/workload-report/articles/workload-report
- Cross-Project Resource Capacity Planning: https://help.zoho.com/portal/es/community/topic/cross-project-resource-capacity-planning-view-for-all-users
- Business Hours, Weekends & Holidays: https://help.zoho.com/portal/en/community/topic/business-hours-skip-weekends-and-holidays
- Leave & PTO Sync (Zoho People): https://help.zoho.com/portal/en/community/topic/how-can-i-sync-or-setup-holiday-or-pto-of-users-on-zoho-projects
- Documents & File Uploads: https://help.zoho.com/portal/en/kb/projects/documents/articles/upload-files
- WorkDrive Integration: https://help.zoho.com/portal/en/community/topic/zoho-project-%E2%80%93-workdrive-integration
- Google Drive Extension: https://help.zoho.com/portal/en/kb/projects/extensions/collaboration/articles/google-drive-for-zoho-projects
- Project Pages (Wikis): https://help.zoho.com/portal/en/kb/projects/projects/project-operations/articles/pages-27-12-2023
- Forums: https://help.zoho.com/portal/en/kb/projects/projects/project-operations/articles/create-a-forum
- Forums, Sticky Posts & Announcements: https://help.zoho.com/portal/en/kb/projects/faqs/forums/articles/forums-8-2-2024
- Feeds & Status Updates: https://help.zoho.com/portal/en/kb/projects/collaboration/feeds-1/articles/zoho-projects-feed
- Chat Integration (Zoho Cliq): https://help.zoho.com/portal/en/kb/projects/collaboration/discuss-1/articles/chat-22-11-2024
- Notebook Extension: https://help.zoho.com/portal/en/kb/notebook/integrations-1/zoho-ecosystem-1/articles/notebook-extension-in-zoho-projects-zoho
- Calendar Sync (iCal / Google Calendar): https://help.zoho.com/portal/en/kb/projects/collaboration/calendar/articles/sync-with-calendars
- Google Calendar Extension: https://help.zoho.com/portal/en/kb/projects/extensions/meeting-calendar-sync/articles/google-calendar-for-zoho-projects
- Earned Value Management (EVM): https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/portal-configuration/articles/earned-value-management
- Reports & Zoho Analytics Integration: https://www.zoho.com/de/projects/reports-integration.html
- Workflow Rules for Projects: https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/automation/project-automation/articles/workflow-rules-for-projects
- Time-Based Automation Actions: https://www.zoho.com/billing/help/settings/automation.html
- Custom Functions & Project Automation: https://help.zoho.com/portal/pt/community/topic/project-automation-in-zoho-projects-8-5-2023
- Scheduled Functions: https://help.zoho.com/portal/en/community/topic/power-of-automation-automatically-notify-project-owners-via-email-when-a-project-is-overdue
- Webhooks for Projects: https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/automation/project-automation/articles/webhooks-for-projects
- Profiles and Roles: https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/profiles-and-roles/articles/profiles-and-roles-projects
- Custom Profiles & Client Profiles: https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/profiles-and-roles/articles/profiles-projects
- Permission Sets: https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/profiles-and-roles/articles/permission-sets-projects
- Custom Domain Mapping: https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/portal-configuration/articles/custom-domain-mapping
- Company Branding & Sender Email: https://help.zoho.com/portal/en/community/topic/zoho-projects-company-branding
- Email Aliases & Add Task by Email: https://help.zoho.com/portal/en/kb/projects/zoho-projects-overview/articles/email-project-management-in-zoho-projects
- Email Collaboration & Templates: https://www.zoho.com/de/projects/email-collaboration.html
- Zoho CRM Integration: https://help.zoho.com/portal/en/kb/crm/integrations/zoho/zoho-projects/articles/overview-zoho-projects-crm-integration
- Slack Integration: https://help.zoho.com/portal/en/kb/projects/integration/other-apps/articles/slack-integration
- Microsoft Teams & Microsoft 365 Integrations: https://help.zoho.com/portal/en/kb/projects/integration/microsoft/articles/microsoft-integrations
- GitLab Integration: https://help.zoho.com/portal/en/kb/projects/integration/other-apps/articles/projects-gitlab-integration
- Bitbucket / GitHub Integration: https://help.zoho.com/portal/en/kb/projects/integration/other-apps/articles/bitbucket-integration-projects
- File Import (MPP, MPX, XLS, XLSX, CSV, JSON): https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/import-data/articles/import-tasks-from-files
- Jira Migration: https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/import-data/articles/import-jira-projects
- Basecamp Migration: https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/import-data/articles/import-basecamp
- Global Search: https://help.zoho.com/portal/en/community/topic/global-search-functionality-is-now-made-available-in-zoho-projects-android-mobile-app
- Tags Directory & Filtering: https://help.zoho.com/portal/en/community/topic/tags-are-now-supported-in-the-latest-version-of-the-zoho-projects-ios-mobile-app
- Mobile Apps (iOS / Apple Watch & Android): https://apps.apple.com/in/app/zoho-projects-work-management/id511887920 and https://play.google.com/store/apps/details?id=com.zoho.projects&hl=en
- REST API v3 Docs: https://projects.zoho.com/api-docs
- OAuth 2.0 Guide: https://help.zoho.com/portal/en/kb/projects/faqs/oauth-2-0/articles/oauth-2-0
- Audit Logs: https://help.zoho.com/portal/en/kb/projects/security-compliance-zohoprojects/articles/audit-logs-in-zoho-projects
- Data Administration & Backup: https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/data-administration/articles/projects-data-administration
- Recycle Bin (Trash): https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/data-administration/articles/recycle-bin-9-3-2025
- Zia AI & AI Hub: https://help.zoho.com/portal/en/kb/projects/settings-in-zoho-projects/portal-configuration/articles/zia-projects and https://www.zoho.com/projects/ai.html

### Internal 876 Projects sources

- [01-projects-client-delivery-research.md](01-projects-client-delivery-research.md)
- `apps/api/src/modules/` (all 60 API modules, including `automation`, `calendar`, `collaboration`, `custom-fields`, `custom-modules`, `customers`, `delivery-library`, `discussions`, `docs`, `exports`, `external-work-items`, `finance`, `home-dashboard`, `imports`, `initiatives`, `integration`, `issues`, `labels`, `layouts`, `local-access`, `portal`, `projects`, `record-attachments`, `releases`, `reports`, `teams`, `templates`, `time`, `webhooks`, `work-structure`, `workflows`)
- `src/app/(app)/` and `src/app/portal/`
- `sdk/src/`
