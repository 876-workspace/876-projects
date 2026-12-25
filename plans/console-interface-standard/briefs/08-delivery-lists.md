# Run, plan, report and decision lists

Issue: PROJ-1299 · Plan: Console interface standard in Projects, Phase 8 · Report: `reports/08-delivery-lists.md`

## Objective

The delivery lists follow the pattern of Phase 6, and large history lists page on the server.

## Requirements

Requires Phase 6.

| List | Route | Resource key | Standard views (default first) | Notes |
| --- | --- | --- | --- | --- |
| Runs | `/runs`, project Runs | `projects.runs` | All, Running, Needs attention, Completed, Failed | Replaces `runs-workspace.tsx` and `runs-grid*.ts*`. Filtering and sorting move to the API. Keep the live update of open runs: refresh rows in place and never change their order while a person reads. Keep the footer summary |
| Plans | project Plans | `projects.plans` | Active, Draft, Completed, Canceled, All, as statuses exist | Fields: status, kind, goal, updated. Delete `plan-filter-bar.tsx`, `plan-saved-views.ts`, `plan-saved-view-actions.tsx`, `plan-status-views.ts`, `api/projects/[projectId]/plan-views/` |
| Execution reports | `/reports/runs` | `projects.execution-reports` | All, Final, Interrupted | Replaces `report-library-filters.tsx` and `report-model-filter-picker.tsx`; model and harness are filter fields |
| Decisions | project Decisions | `projects.decisions` | Accepted, Open, Superseded, All | Open decisions keep their marker |
| Releases | project Releases | `projects.releases` | All, Planned, Released | |
| Reviews | `/review`, project Review | `projects.reviews` | Open, Resolved, All | |
| Verification | project Verification | `projects.verification` | Waiting, Passed, Failed, All | |
| AI catalog models | `/runs/ai-catalog` | `projects.ai-models` | Active, Retired, All | Models, providers, harnesses and plans use the shared table in place of their own `<table>`. Only Models gets saved views |
| Queue | `/fleet/queue` | None | None | `queue-load-table.tsx` moves to `DataTable`; it is live and complete, so client sorting is right |

- Read the real status values first and correct the table in the report where they differ.
- Runs, reports and activity can hold many thousands of rows. Check each new `where` and sort with `EXPLAIN` on a seeded database, and add an index where it scans. Put the plans in the report.
- Do not change how runs, sessions or statuses are worked out. PROJ-1271 is changing that code; stay in the list files.

## Out of scope

Run and plan pages, Live View, the fleet board.

## Verification

- A live update does not reorder rows, clear the selection or close an open menu
- Scope tests for each project list
- Database tests for the changed endpoints; typecheck; ESLint
- Screenshots of each list on desktop and phone
