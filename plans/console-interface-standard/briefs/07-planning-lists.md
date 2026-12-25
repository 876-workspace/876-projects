# Project, goal, initiative and cycle lists

Issue: PROJ-1298 · Plan: Console interface standard in Projects, Phase 7 · Report: `reports/07-planning-lists.md`

## Objective

The planning lists follow the pattern of Phase 6.

## Requirements

Requires Phase 6. Use its files as the model. For each list: resource definition, API support where missing, section, columns, phone row, manage-views page, gallery entry not needed.

| List | Route | Resource key | Standard views (default first) | Notes |
| --- | --- | --- | --- | --- |
| Projects | `/projects` | `projects.projects` | Active, On hold or paused as statuses exist, Completed, Archived (footer), All | Keep table, cards and timeline layouts, health, progress and activity columns. `projects-portfolio-view.tsx` is replaced. Its extra columns come from `project-portfolio.service.ts`; join them in the API list, not per row |
| Goals | `/goals` | `projects.goals` | Active, Completed, Canceled, All | Columns: goal, project, status, owner, team, target, progress. Do not fold columns by content |
| Initiatives | `/initiatives` | `projects.initiatives` | Active, Planned, Completed, Archived (footer), All, limited to statuses that exist | Remove `matchesFilters` after paging (D06). Rollups load for the page's rows in one call |
| Cycles | `/cycles`, `/teams/[teamId]/cycles` | `projects.cycles` | Active, Upcoming, Completed, All | API needs view, sort and paging. Team route is a scope |
| Labels | `/labels` | `projects.labels` | All | Search and sort only; `savedViews: false` |
| Teams | `/settings/teams` | `projects.teams` | Active, Archived (footer), All | |
| Task lists | project Work tab | `projects.task-lists` | Open, Completed, Archived (footer), All | Scoped to the project |
| Project updates | `/project-updates` | `projects.updates` | All, Published, Drafts | Drafts only for people who may see them today |

- `views` in the table are names; read the real status values from the SDK first and correct the table in the report where they differ.
- A status badge appears only where the view mixes statuses. When the view fixes one status, the Status column is off by default, and people can turn it on.
- Show people, teams and projects by name and mark, never by ID.

Delete each list's old filter bar, filter parser and saved-view code, `src/app/api/initiatives/views/`, `initiative-filters.ts`, `save-view-form.tsx`, `goal-filter-bar.tsx`, `goal-filters.ts`, and the old portfolio files.

## Out of scope

Record pages, roadmap, Gantt chart.

## Verification

- For each list: a scope test, and a test of the default view's conditions
- Initiatives: 30 fixtures of which 26 match give one full page and a second page
- Database tests for the changed list endpoints
- Query count for one Projects list request does not grow with the number of rows
- Screenshots of each list on desktop and phone
