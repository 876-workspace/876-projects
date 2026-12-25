# Settings lists, hand-built tables and removal of old list code

Issue: PROJ-1301 · Plan: Console interface standard in Projects, Phase 10 · Report: `reports/10-settings-lists-and-tables.md`

## Objective

No page builds its own record table, and the old list code is gone. Follow D07.

## Requirements

Requires Phases 7, 8 and 9.

### 1. Settings lists

| List | Route | Saved views |
| --- | --- | --- |
| Users and invitations | `/settings/users` | Yes: Active, Invited, Deactivated, All |
| Webhooks and deliveries | `/settings/webhooks`, `[endpointId]` | Deliveries: All, Failed |
| Automation rules and runs | `/settings/automation`, `[ruleId]` | Runs: All, Failed |
| Templates, layouts, custom modules, work item types, workflows, custom fields | their settings pages | No; search and sort only |
| Integrations, exports, imports | their settings pages | No |
| Shared rules, project rules | `/settings/shared-rules`, project Context | No |
| Capacity, budgets, rates | their pages | No |

A list without saved views still uses `ResourceList`, `DataTable`, search, the list footer and a phone row. Lists that are always complete may sort in the browser.

### 2. Hand-built tables

Move each of these to `DataTable`, or to `Table` when it is a small fixed table in a record: `reviews/quality-summary.tsx`, `reviews/brief-review.tsx`, `projects/goal-list.tsx`, `projects/components/record-collection-views.tsx`, `fleet/machine-stats.tsx`, `delivery-library/shared.tsx`, `delivery-library/selection-views.tsx`, the eight files under `customers/customers/` and `customers/contact-portal/views.tsx` that contain `<table`, and `docs/maintain/_components/entity-coverage.tsx`.

Leave the content tables under `features/docs/markdoc`, `features/docs/components`, `features/exhibits`, the weekly time grid, and screen-reader tables in charts.

### 3. Delete

These have no importer on 2026-12-25. Check again, then delete them with their tests: `features/projects/project-list.tsx`, `labels-list.tsx`, `features/platform/webhook-delivery-table.tsx`, `unmapped-fields-table.tsx`, `import-preview-table.tsx`, `features/finance/rate-list.tsx`, `budget-list.tsx`, `features/automation/automation-rule-list.tsx`, `automation-run-table.tsx`, `features/custom-modules/custom-module-list.tsx`, `features/templates/template-preview-table.tsx`, and `components/ui/components/status-filter-heading.tsx`, `data-table.tsx`, `data-table-column-header.tsx`, `data-table-pagination.tsx`. A name can match a live file elsewhere (`budget-list.tsx`, `webhook-delivery-table.tsx`), so check the import path, not only the name.

`components/ui/components/table.tsx` is still used by `components/access/member-roster.tsx`, `features/custom-modules/record-list.tsx`, `features/templates/template-list.tsx` and `features/time/ui/time-entry-table.tsx`. Move those, then delete it.

Then delete the old standard: `design-system/data/view-heading.tsx` (rename `view-heading.next.tsx` to it), `use-view-preference.ts`, `components/patterns/list-filter-menu.tsx`, `filter-chips.ts`, `filter-href.ts`, `density-control.tsx`, `lib/personalization/list-view.ts`, `sdk` list filter schemas for project, initiative and plan, their four subject types on saved views, and the `grid` variant of `DataTable`.

## Out of scope

Settings forms, layout of the settings hub, deleting database rows.

## Verification

- These return nothing: `git grep -lE "data/view-heading.next|list-filter-menu|status-filter-heading|variant=\"grid\"" -- src`
- Typecheck of all packages, ESLint, and the web test suite once
- Screenshots of the users, webhooks, templates and one customer table
