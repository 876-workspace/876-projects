# 876 Projects — phases and issue summary

This document summarizes the feature-expansion phases tracked in the **876 Projects** project (`PROJ`). Issue titles, identifiers, workflow status, and labels come from the Projects tracker; summaries condense each issue's description. Snapshot date: 2026-10-08.

## Phase index

| Phase | Issue | Project | Issue title | Tags | Tracker status | Summary |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | [PROJ-260](#proj-260) | 876 Projects (`PROJ`) | 876 Projects Phase 1 Foundation | None | Done | Surface and complete capabilities already present in Projects contracts and APIs before adding new project-management models. |
| 2 | [PROJ-261](#proj-261) | 876 Projects (`PROJ`) | 876 Projects Phase 2 — First-class Phases | None | Done | Make Phases a first-class product surface while preserving the Milestone API/database model; add phase detail, derived progress, custom fields, comments, activity, and configuration-only cloning. |
| 3 | [PROJ-262](#proj-262) | 876 Projects (`PROJ`) | 876 Projects Phase 3 — Task Lists, WBS, Cycles | None | Done | Add project Task Lists, a server work-breakdown view, and fuller Cycle support with derived progress and throughput. |
| 4 | [PROJ-263](#proj-263) | 876 Projects (`PROJ`) | 876 Projects Phase 4 — Relationships & Dependencies | None | Done | Separate non-scheduling issue relations from scheduling dependencies; validate links, reject dependency cycles, and provide advisory schedule suggestions. |
| 5 | [PROJ-264](#proj-264) | 876 Projects (`PROJ`) | plans/sep/15-projects-phase-5 | None | Done | Deliver a server-backed Gantt read model, critical-path calculation, editable planned dates, and immutable project schedule baselines. |
| 6 | [PROJ-265](#proj-265) | 876 Projects (`PROJ`) | 876 Projects Phase 6 — Calendar, Events, Reminders, My Work | None | Done | Build calendar and My Work read models; add project events/meetings, recurrence, and reminders that report due intent without claiming delivery. |
| 7 | [PROJ-266](#proj-266) | 876 Projects (`PROJ`) | 876 Projects Phase 7 — Files & Attachments | None | Done | Integrate attachments through 876 Storage resource links and signed uploads; Projects stores references only and never file bytes. |
| 8 | [PROJ-267](#proj-267) | 876 Projects (`PROJ`) | 876 Projects Phase 8 — Time Tracking & Timesheets | None | Done | Add time entries, running timers, timesheet submission and approval, with server-owned duration and audited transitions; billable time does not calculate money here. |
| 9 | [PROJ-268](#proj-268) | 876 Projects (`PROJ`) | 876 Projects Phase 9 — Budgets & Billing Integration | None | Done | Add project billing configuration, budgets, and rates while keeping financial records and invoicing in Billing; derive actuals from time entries. |
| 10 | [PROJ-271](#proj-271) | 876 Projects (`PROJ`) | 876 Projects Phase 10 — Reports & Resource Planning | None | Done | Add tenant-scoped work, health, time, and budget reports, member capacity planning, and guarded CSV export using existing financial calculations. |
| 11 | [PROJ-272](#proj-272) | 876 Projects (`PROJ`) | 876 Projects Phase 11 — Templates & Cloning | None | Done | Add immutable, versioned project templates and a shared materializer for creating projects from templates and cloning projects. |
| 12 | [PROJ-273](#proj-273) | 876 Projects (`PROJ`) | 876 Projects Phase 12 — Custom Fields & Layouts | None | Done | Extend custom fields to projects and introduce configurable project, phase, and work-item layouts with declarative rules and shared value validation. |
| 13 | [PROJ-274](#proj-274) | 876 Projects (`PROJ`) | 876 Projects Phase 13 — Workflow Automation & Blueprints | None | Done | Add configurable workflow transitions and asynchronous automation rules driven by durable project events. |
| 14 | [PROJ-275](#proj-275) | 876 Projects (`PROJ`) | 876 Projects Phase 14 — Collaboration & Client Experience | None | Done | Add followers, mentions, a combined activity feed, discussions, versioned wiki pages, and a grant-filtered client portal. |
| 15 | [PROJ-276](#proj-276) | 876 Projects (`PROJ`) | 876 Projects Phase 15 — Custom Modules | None | Done | Let organizations define custom record modules with reusable fields/layouts, statuses, relationships, reports, automation, and dashboard widgets. |
| 16 | [PROJ-277](#proj-277) | 876 Projects (`PROJ`) | 876 Projects Phase 16 — External Platform | None | Done | Add scoped integration APIs, webhooks, guarded CSV import/export, normalized third-party importers, and scoped read/write MCP tools. |

## Issue details

### PROJ-260

- **Project:** 876 Projects (`PROJ`)
- **Title:** 876 Projects Phase 1 Foundation
- **Tags:** None assigned
- **Status:** Done
- **Summary:** Implement the first feature-expansion phase by finishing and surfacing capabilities already available in Projects contracts and APIs, before introducing additional project-management domain models.

### PROJ-261

- **Project:** 876 Projects (`PROJ`)
- **Title:** 876 Projects Phase 2 — First-class Phases
- **Tags:** None assigned
- **Status:** Done
- **Summary:** Establish Phase as the product term and UI surface while retaining Milestone as the durable service and database model. Add phase detail and lifecycle behavior, derived work-item progress, scoped custom fields, comments/activity, and configuration-only cloning. Reuse existing Projects permissions and avoid a parallel Phase model.

### PROJ-262

- **Project:** 876 Projects (`PROJ`)
- **Title:** 876 Projects Phase 3 — Task Lists, WBS, Cycles
- **Tags:** None assigned
- **Status:** Done
- **Summary:** Add project-owned Task Lists with optional Phase assignment, a work-breakdown read model, and Cycle description/goal/deletion support. Derive list and cycle progress, and use the existing Cycle assignment and authorization patterns.

### PROJ-263

- **Project:** 876 Projects (`PROJ`)
- **Title:** 876 Projects Phase 4 — Relationships & Dependencies
- **Tags:** None assigned
- **Status:** Done
- **Summary:** Introduce distinct issue relation and scheduling dependency models, planned schedule fields, tenant-safe link validation, and dependency-cycle rejection. Scheduling suggestions are advisory and do not reschedule work automatically.

### PROJ-264

- **Project:** 876 Projects (`PROJ`)
- **Title:** plans/sep/15-projects-phase-5
- **Tags:** None assigned
- **Status:** Done
- **Summary:** Provide a server-composed Gantt hierarchy and dependency edges, calculate critical path from planned dates, allow edits only to the moved work item's schedule, and capture immutable baselines for comparison.

### PROJ-265

- **Project:** 876 Projects (`PROJ`)
- **Title:** 876 Projects Phase 6 — Calendar, Events, Reminders, My Work
- **Tags:** None assigned
- **Status:** Done
- **Summary:** Compose calendar and My Work from existing dated project records plus project events. Support meetings, recurrence expanded on read, and reminders as stored intent; this phase does not provide a reminder delivery worker.

### PROJ-266

- **Project:** 876 Projects (`PROJ`)
- **Title:** 876 Projects Phase 7 — Files & Attachments
- **Tags:** None assigned
- **Status:** Done
- **Summary:** Use 876 Storage for upload, file metadata, and resource links. Projects authorizes the target record, stores only opaque file references through Storage links, and removes links without deleting the underlying file.

### PROJ-267

- **Project:** 876 Projects (`PROJ`)
- **Title:** 876 Projects Phase 8 — Time Tracking & Timesheets
- **Tags:** None assigned
- **Status:** Done
- **Summary:** Add time entries and server-managed timers, timesheet submission and approval workflows, and audit events. Lock approved entries, prevent self-approval, and leave rates, costs, and invoice calculations to later Billing integration.

### PROJ-268

- **Project:** 876 Projects (`PROJ`)
- **Title:** 876 Projects Phase 9 — Budgets & Billing Integration
- **Tags:** None assigned
- **Status:** Done
- **Summary:** Add project billing settings, budgets, and rate resolution. Keep customers, invoices, payments, and money ownership in Billing; derive cost and revenue from time entries with integer minor-unit calculations and call Billing for invoice creation.

### PROJ-271

- **Project:** 876 Projects (`PROJ`)
- **Title:** 876 Projects Phase 10 — Reports & Resource Planning
- **Tags:** None assigned
- **Status:** Done
- **Summary:** Provide on-demand work, project health, time, and budget reports; add effective-dated member capacity; and export the same report results as CSV with formula-injection protection. Reuse the established finance calculation module.

### PROJ-272

- **Project:** 876 Projects (`PROJ`)
- **Title:** 876 Projects Phase 11 — Templates & Cloning
- **Tags:** None assigned
- **Status:** Done
- **Summary:** Store templates as immutable, versioned snapshots and use one materialization path for template creation and cloning. Resolve referenced types and states explicitly, support idempotent creation, and provide template browsing and authoring surfaces.

### PROJ-273

- **Project:** 876 Projects (`PROJ`)
- **Title:** 876 Projects Phase 12 — Custom Fields & Layouts
- **Tags:** None assigned
- **Status:** Done
- **Summary:** Add project custom fields and configurable layouts for projects, phases, and work items. Reuse one field-value validator and one pure layout-rule evaluator, with server-side enforcement for required or disabled fields.

### PROJ-274

- **Project:** 876 Projects (`PROJ`)
- **Title:** 876 Projects Phase 13 — Workflow Automation & Blueprints
- **Tags:** None assigned
- **Status:** Done
- **Summary:** Configure per-type workflow blueprints with transition requirements, then run typed automation rules asynchronously from durable events. Reuse layout condition matching and the existing event/outbox pattern.

### PROJ-275

- **Project:** 876 Projects (`PROJ`)
- **Title:** 876 Projects Phase 14 — Collaboration & Client Experience
- **Tags:** None assigned
- **Status:** Done
- **Summary:** Add follows and mentions, a read-model activity feed, threaded discussions, revisioned wiki pages, and an external client portal. Portal access uses explicit project grants and server-filtered per-record visibility.

### PROJ-276

- **Project:** 876 Projects (`PROJ`)
- **Title:** 876 Projects Phase 15 — Custom Modules
- **Tags:** None assigned
- **Status:** Done
- **Summary:** Support organization- or project-scoped custom record types with fields, layouts, statuses, typed links, reports, automation triggers/actions, and dashboard widgets. Reuse the established custom-field, layout, report, and automation foundations.

### PROJ-277

- **Project:** 876 Projects (`PROJ`)
- **Title:** 876 Projects Phase 16 — External Platform
- **Tags:** None assigned
- **Status:** Done
- **Summary:** Expose existing services through scoped integration APIs, add signed webhooks with bounded retries and SSRF protection, and support guarded CSV import/export. Normalize Jira, Trello, Asana, and Zoho imports through a shared pipeline; extend MCP with scoped tools.

## Notes

- “Tags” are the Projects issue labels. The tracker returned no labels for these 16 phase issues.
- “Done” is the current Projects workflow status for each phase issue. It reflects tracker state and does not independently verify every implementation or deployment detail.
- Phase 5's tracker title is `plans/sep/15-projects-phase-5`; its description identifies it as the Phase 5 Gantt, Critical Path, and Baselines plan.
- The Projects operating guide is [docs/876-projects.md](./876-projects.md).
