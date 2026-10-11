# Projects Visual Migration Tracker

The standalone Projects app is being migrated from shared 876 visuals to the
Projects-owned design system in `src/design-system/`. This file tracks every
route (§77) and every shared visual import (§78).

Status marks: `[x]` visually accepted · `[~]` implementation present, visual
review pending · `[ ]` pending · `[-]` intentionally unchanged · `[i]`
infrastructure/non-visual.

## Route checklist

### Phase 2 — flagship core

- [~] `(app)/page.tsx` — Home
- [~] `(app)/projects/(list)/page.tsx` — Projects list
- [~] `(app)/projects/[projectId]/page.tsx` — Project detail overview
- [~] `(app)/issues/(list)/page.tsx` — Issues list
- [~] `(app)/issues/[issueRef]/page.tsx` — Issue detail overview
- [~] `(app)/issues/[issueRef]/activity/page.tsx`
- [~] `(app)/issues/[issueRef]/delivery/page.tsx`
- [~] `(app)/issues/[issueRef]/discussion/page.tsx`
- [~] `(app)/issues/[issueRef]/files/page.tsx`
- [~] `(app)/issues/[issueRef]/edit/page.tsx`
- [~] `(app)/issues/new/page.tsx`

### Phase 3 — planning/work

- [~] `(app)/board/page.tsx`
- [~] `(app)/my-work/page.tsx`
- [~] `(app)/inbox/page.tsx`
- [~] `(app)/activity/page.tsx`
- [~] `(app)/notifications/page.tsx`
- [~] `(app)/labels/page.tsx` + `(app)/labels/new/page.tsx`
- [~] `(app)/phases/page.tsx` + `(app)/phases/[phaseId]/page.tsx`
- [~] `(app)/phases/new/page.tsx` + `(app)/phases/[phaseId]/edit/page.tsx`
- [~] `(app)/phases/[phaseId]/clone/page.tsx`
- [~] `(app)/cycles/page.tsx` + `(app)/cycles/[cycleId]/page.tsx`
- [~] `(app)/cycles/new/page.tsx` + `(app)/cycles/[cycleId]/edit/page.tsx`
- [~] `(app)/calendar/page.tsx`
- [~] `(app)/calendar/events/page.tsx` variants (`new`, `[eventId]`, `[eventId]/edit`)

### Phase 4 — delivery

- [~] `(app)/delivery/page.tsx`
- [~] `(app)/delivery/runs/[runId]/page.tsx`
- [~] `(app)/delivery/executions/[executionId]/page.tsx`

### Phase 5 — analytics/time

- [~] `(app)/reports/page.tsx` + `(app)/reports/work/page.tsx`
- [~] `(app)/reports/workload/page.tsx` + `(app)/reports/time/page.tsx`
- [~] `(app)/reports/ai-delivery/page.tsx` + `(app)/reports/delivery/page.tsx`
- [~] `(app)/reports/delivery/[reportId]/page.tsx`
- [~] `(app)/reports/budget-variance/page.tsx`
- [~] `(app)/time/page.tsx` + `(app)/time/approvals/page.tsx`

### Phase 6 — project subsystems

- [~] `(app)/projects/[projectId]/activity/page.tsx`
- [~] `(app)/projects/[projectId]/clients/page.tsx`
- [~] `(app)/projects/[projectId]/discussions/page.tsx`
- [~] `(app)/projects/[projectId]/discussions/[discussionId]/page.tsx`
- [~] `(app)/projects/[projectId]/finance/page.tsx` + budgets/rates/billing editors
- [~] `(app)/projects/[projectId]/gantt/page.tsx`
- [~] `(app)/projects/[projectId]/plans/*` (list, new, `[planRef]`, edit, work)
- [~] `(app)/projects/[projectId]/software/*` (hub, `[entityRef]`, change-tours)
- [~] `(app)/projects/[projectId]/time/page.tsx`
- [~] `(app)/projects/[projectId]/wiki/*` (hub, new, `[pageRef]`, edit)
- [~] `(app)/projects/[projectId]/m/[moduleKey]/page.tsx`
- [~] `(app)/projects/[projectId]/clone/page.tsx`
- [~] `(app)/projects/[projectId]/save-as-template/page.tsx`
- [~] `(app)/projects/new/page.tsx` + `(app)/projects/new/from-template/page.tsx`

### Phase 7 — settings/admin

- [~] `(app)/settings/page.tsx` (hub → settings workspace shell)
- [~] `(app)/settings/automation/*`, `(app)/settings/workflows/*`
- [~] `(app)/settings/workflow-states/page.tsx`
- [~] `(app)/settings/work-item-types/page.tsx`
- [~] `(app)/settings/capacity/*`, `(app)/settings/dashboard/page.tsx`
- [~] `(app)/settings/custom-fields/page.tsx`
- [~] `(app)/settings/custom-modules/*`
- [~] `(app)/settings/delivery/page.tsx`, `(app)/settings/health/page.tsx`
- [~] `(app)/settings/github/page.tsx`, `(app)/settings/integrations/*`
- [~] `(app)/settings/imports/*`, `(app)/settings/webhooks/*`
- [~] `(app)/settings/layouts/*`, `(app)/settings/milestones/page.tsx`
- [~] `(app)/settings/phase-fields/page.tsx`
- [~] `(app)/settings/project-fields/page.tsx`
- [~] `(app)/settings/templates/*`
- [~] `(app)/settings/users/*`
- [~] `(app)/m/[moduleKey]/*` (custom module host routes)
- [~] `(app)/task-lists/*`

### Infrastructure / intentionally unchanged

- [i] `(app)/install/page.tsx` — PWA install surface, leave as-is unless needed

## Shared-import migration decisions

Generated from import counts under `apps/projects/src`. Keep = non-visual,
stays. Wrap = shared behavior with Projects-owned rendering. Replace = local
Projects rendering on the owning route's migration.

### `@876/ui/*` (48 entrypoints)

- Replace (shell/chrome, implementation present; visual acceptance pending): `app-shell`, `sidebar`,
  `sidebar-user-menu`, `topbar-search`, `org-switcher`, `app-switcher`,
  `nav-progress` (keep behavior, unstyled)
- Replace (content, per-route): `resource-toolbar`, `status-filter-heading`,
  `table`, `card`, `detail-card`, `dialog`, `alert-dialog`, `sheet`,
  `input`, `textarea`, `select`, `checkbox`, `switch`, `radio-group`,
  `button`, `badge`, `avatar`, `empty`, `skeleton`, `table-skeleton`,
  `data-table-skeleton`, `accordion`, `collapsible`, `command`, `popover`,
  `tooltip`, `hover-card`, `pagination`, `progress`, `slider`, `tabs`,
  `toggle`, `toggle-group`, `breadcrumb`, `separator`, `scroll-area`,
  `skeleton-columns`, `route-tabs`, `detail-card-route-tabs`
- Wrap (headless mechanics, Projects classes): `dropdown-menu`, `menubar`
  (if used), `form` (if used)
- Keep: `icons`, `logo` (only outside Projects chrome), `theme`
  (provider mechanics + `useTheme`), `cn`-style utils, `app-error`
  (until phase 8 error-state pass), `announcements` (behavior; restyle in
  phase 8), `command-menu` mechanics (phase 8 search overlay)

### `@876/projects-ui/*`

- Keep (pure): `format-date`, `finance/format-money`, `status-options`
  (option lists + guards), `status-badges` formatters
  (`formatProjectStatus`, `formatProjectHealth`, `formatIssueStatus`),
  `richdoc/format`, `automation/types`, `platform/types`,
  `collaboration/types`
- Keep (phase 6-8 candidates, still mounted): `richdoc/*` (editor, reader,
  field, references), `layouts/layout-renderer`, `layouts/layout-editor`,
  `reports/*` (csv-export-link, report-period-nav, tables, panels),
  `issue-rail`, `issue-board`, `project-gantt`, `platform/*` pickers/lists,
  `templates/*`, `custom-modules/record-list`, `skeleton-columns`
- Replace (implementation present; visual acceptance pending): `project-list` (Projects list), `project-detail`
  (Project detail), `issue-list` (via local IssuesTable)
- Replace (implementation present; visual acceptance pending): `issue-detail` (local header/overview/rail/activity), `issue-agent-actions` + `issue-comments` + `issue-rail` moved into the app
- Replace (pending, per-route): `discussion/*`,
  `activity/*`, `files/*`, `delivery/*`, `cycle-*`, `phase-*` renderers as
  their routes migrate

### `@876/time-ui/*` and `@876/access-ui/*`

- Keep for now: `timer-control` (shell timer), `time-entry-table`,
  `timesheet-status`, `access-ui/types`, `access-ui/entries`,
  `permission-matrix`, `app-access-panel`, `app-access-summary`
- Replace on Time/Members/Settings migration (phases 5-7) with local
  rendering over the same data clients

## Boundary rules for future work

1. New Projects presentation code must not import shared visual primitives
   directly (`@876/ui/button`, `/card`, `/table`, `/dialog`,
   `/resource-toolbar`, `/sidebar`, `/app-shell`, …). Use
   `src/design-system/` or add to it.
2. Allowed shared imports: icons, theme mechanics (`ThemeProvider`,
   `useTheme`), dropdown-menu mechanics (with Projects menu wrappers),
   pure formatters/guards/types, data clients, server actions.
3. Every migrated route must render its replacements on the real route —
   no unused design-system components.
4. Update this checklist with each migrated route.
