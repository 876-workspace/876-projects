# Projects Visual Migration Tracker

The standalone Projects app is being migrated from shared 876 visuals to the
Projects-owned design system in `src/design-system/`. This file tracks every
route (§77) and every shared visual import (§78).

Status marks: `[ ]` not migrated · `[M]` migrated in code · `[V]` visually
reviewed · `[F]` functionality verified · `[x]` both visually reviewed and
functionality verified · `[-]` intentionally unchanged · `[i]`
infrastructure/non-visual. A changed file alone is not visual acceptance.

P4 note 2026-10-11: route-by-route screenshot pass complete (~90 routes,
desktop 1440 + mobile 390, overflow probed on both). Detail routes whose dev
tenant has no rows (cycles, events, task-lists, automation rules, webhooks,
imports, layouts, templates, custom modules, capacity, budgets, rates,
software entities) were reviewed as not-found/empty states only — marked
`[V]` with a `not-found review` note. The :3008 dev server OOMs after
~10-15 route compiles on this box; captures ran in micro-batches with a
memory-capped server and periodic cache clears.

## Route checklist

### Margin alignment pass (2026-10-24) — current contract

Supersedes the geometry in the recovery pass below. Values are measured
from the Margin reference at 1280px and sampled for color.

- Full-bleed workspace at every width. The reference's rounded outer frame
  is presentation, not chrome: no backdrop, app radius, or app shadow.
- Sidebar 212px (64px collapsed), 34px nav rows, charcoal active pill;
  workspace inset 24px top / 28px sides (`--projects-workspace-*`).
- Page header: breadcrumb (`breadcrumbs` prop, parent › current), 40px
  fluid title at weight 400, 13px description, actions on the header's
  bottom edge. Project sections use `ProjectBreadcrumb` (Projects › name).
- Controls are 34px. Secondary buttons, selects, and segmented tracks are
  filled `--projects-secondary` with no border; chips and round "…" / close
  buttons are white with a hairline (`outline` variant).
- Card titles live inside cards. A `ProjectsSection` with exactly one
  direct card becomes that card (theme/projects.css).
- Tables: 11.5px muted headers, hairline row separators, ~48px rows; the
  hovered row lifts into a white tile. Status is a white pill with a dot.
- Record tabs are underline tabs; view switches are segmented controls.
- One type scale: `text-tiny/caption/small/body/heading` — no arbitrary
  px sizes. Shared 876 tokens are mapped to Projects tokens in globals.css.
- People and records are always named: `personLabel` / `memberDisplayName`
  (lib/people) and `*Metadata` title helpers (lib/metadata) never fall back
  to an ID.
- Visual check: `npx vitest run --config
verification/design-specimen.browser.config.ts` renders the shell and
  primitives at 1280/390 in light and dark.

### Reconciled Margin guidance — recovery pass

Continue the existing `src/design-system/` and `--projects-*` tokens. The
supplied `ds-*` stylesheet is design guidance, not a second implementation.

- Shared warm canvas across sidebar and workspace; no sidebar divider,
  decorative outer canvas, application radius, or application shadow.
- Preserve the compact 176px expanded sidebar and 20px/24px desktop inset.
  Page content uses the available workspace; individual forms may have a
  readable measure.
- Strong responsive page titles, darker readable metadata, 13px controls,
  muted identifiers, clear record titles, and left-aligned tabular metrics.
- Keep underline navigation tabs. View switches use inset white segments.
  Applied filters use a restrained warm tint.
- Cards bound meaningful summaries and supporting panels. Lists, composers,
  settings workspaces, and entire pages do not acquire cards by default.
- Board columns use an inset surface; tickets remain distinct white objects.
  State controls stay visible and keyboard-operable, with compact width.
- Preserve existing data, permissions, navigation, actions, and dark mode.
  Do not invent charts, deltas, metrics, or destinations to fill a template.

This pass changes the visual foundation and compositions for Home, Issues,
Board, My Work, Discussions, Time, and Settings. These are code changes;
they do not establish route-by-route visual acceptance. Testing is assigned
to another AI at the user's request. Existing acceptance marks remain intact.

### Phase L1 — shared list surface (code-complete, re-review outstanding)

Issues, Projects, Cycles, Labels, Plans, and the delivery-report library
were converted to the shared list surface (`ProjectsTableCard`,
`ProjectsTableRow`, `StatusChip`, `theme/lists.css`) after the P4
screenshot pass. Affected routes below are marked `[M]` until re-shot:
compile smoke (unauthenticated, :3008) and ESLint pass, but authenticated
visual review has not been repeated for the new markup.

### Phase 2 — flagship core

- [x] `(app)/page.tsx` — Home (desktop screenshot review 2026-10-11; fixed missing ProjectsCard import crash)
- [M] `(app)/projects/(list)/page.tsx` — Projects list (was [V] pre-L1; shared list surface + row navigation need re-shot)
- [V] `(app)/projects/[projectId]/page.tsx` — Project detail overview (desktop screenshot review 2026-10-11)
- [M] `(app)/issues/(list)/page.tsx` — Issues list (was [V] pre-L1; table card + row navigation need re-shot)
- [V] `(app)/issues/[issueRef]/page.tsx` — Issue detail overview (desktop screenshot review 2026-10-11; flat sections + bounded details rail verified)
- [V] `(app)/issues/[issueRef]/activity/page.tsx` (desktop screenshot review 2026-10-11; tab-content card removed, re-shot flat)
- [V] `(app)/issues/[issueRef]/delivery/page.tsx` (desktop screenshot review 2026-10-11; runs card removed, re-shot flat)
- [V] `(app)/issues/[issueRef]/discussion/page.tsx` (desktop screenshot review 2026-10-11; flat composer + compact submit verified)
- [V] `(app)/issues/[issueRef]/files/page.tsx` (desktop screenshot review 2026-10-11; Storage-unreachable error state renders; service not in dev filter)
- [V] `(app)/issues/[issueRef]/edit/page.tsx` (desktop screenshot review 2026-10-11; flat form verified)
- [V] `(app)/issues/new/page.tsx` (desktop screenshot review 2026-10-11; flat form verified)

### Phase 3 — planning/work

- [x] `(app)/board/page.tsx` (desktop screenshot review 2026-10-11; fixed issues limit 200→100 and sr-only document overflow; covered by board-data.test.tsx)
- [V] `(app)/my-work/page.tsx` (desktop screenshot review 2026-10-11; quiet empty states verified)
- [V] `(app)/inbox/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [V] `(app)/activity/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [V] `(app)/notifications/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [M] `(app)/labels/page.tsx` (was [V] pre-L1; table card needs re-shot; mobile overflow fix + labels-table.test.tsx predate L1) + [V] `(app)/labels/new/page.tsx` (desktop + mobile screenshot review 2026-10-11)
- [V] `(app)/phases/page.tsx` (desktop screenshot review 2026-10-11; tight toolbar + quiet table verified)
- [V] `(app)/phases/[phaseId]/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [V] `(app)/phases/new/page.tsx` + `(app)/phases/[phaseId]/edit/page.tsx` (desktop + mobile screenshot review 2026-10-11; flat form + compact actions verified)
- [V] `(app)/phases/[phaseId]/clone/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [M] `(app)/cycles/page.tsx` (was [V] pre-L1; table card + row navigation need re-shot) + `(app)/cycles/[cycleId]/page.tsx` (not-found review 2026-10-11; clean in-shell 404, no dev rows)
- [V] `(app)/cycles/new/page.tsx` (desktop + mobile screenshot review 2026-10-11) + `(app)/cycles/[cycleId]/edit/page.tsx` (not-found review 2026-10-11; clean 404)
- [V] `(app)/calendar/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [V] `(app)/calendar/events/new/page.tsx` (desktop + mobile screenshot review 2026-10-11) + `[eventId]` + `[eventId]/edit` (not-found review 2026-10-11; clean 404, events live in Work service with no dev rows)

### Phase 4 — delivery

- [V] `(app)/delivery/page.tsx` (desktop screenshot review 2026-10-11; live run rendering verified)
- [V] `(app)/delivery/runs/[runId]/page.tsx` (desktop + mobile screenshot review 2026-10-11; run transcripts flattened, no overflow)
- [V] `(app)/delivery/executions/[executionId]/page.tsx` (desktop + mobile screenshot review 2026-10-11; squeezed FactRail rebuilt as full-width fact grid, re-shot)

### Phase 5 — analytics/time

- [V] `(app)/reports/page.tsx` + `(app)/reports/work/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [V] `(app)/reports/workload/page.tsx` + `(app)/reports/time/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [V] `(app)/reports/ai-delivery/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow) + [M] `(app)/reports/delivery/page.tsx` (was [V] pre-L1; report table + row navigation need re-shot)
- [V] `(app)/reports/delivery/[reportId]/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [V] `(app)/reports/budget-variance/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [x] `(app)/time/page.tsx` — Time page interactions verified by focused tests; desktop screenshot review 2026-10-11 (compact notice + stat strip verified)
- [V] `(app)/time/approvals/page.tsx` (desktop + mobile screenshot review 2026-10-11; compact notice + structured empty state verified)

### Phase 6 — project subsystems

- [V] `(app)/projects/[projectId]/activity/page.tsx` (desktop screenshot review 2026-10-11; flat timeline verified)
- [V] `(app)/projects/[projectId]/clients/page.tsx` (desktop screenshot review 2026-10-11; form cards removed, page max-w removed, compact submits, re-shot)
- [V] `(app)/projects/[projectId]/discussions/page.tsx` (desktop screenshot review 2026-10-11; flat composer + right-aligned submit verified)
- [V] `(app)/projects/[projectId]/discussions/[discussionId]/page.tsx` (desktop screenshot review 2026-10-11; reply submit + mention rendering fixed, re-shot)
- [V] `(app)/projects/[projectId]/finance/page.tsx` (desktop screenshot review 2026-10-11; sections flattened, quiet budgets table, sr-only overflow fixed, re-shot)
- [V] `(app)/projects/[projectId]/finance/*` budgets/rates/billing editors (screenshot review 2026-10-11; budgets/new flat form + compact notice verified; rates/new + rates/[id]/edit + billing/edit are intentional Superseded redirect stubs; budgets/[id]/edit clean 404 with no dev rows)
- [V] `(app)/projects/[projectId]/gantt/page.tsx` (desktop screenshot review 2026-10-11; timeline kept as bounded scroll workspace in shared ProjectGantt)
- [M] `(app)/projects/[projectId]/plans/page.tsx` (was [V] pre-L1; plans table + filter bar + row navigation need re-shot) + [V] `plans/new/page.tsx` (desktop screenshot review 2026-10-11; flat form verified, re-shot)
- [V] `(app)/projects/[projectId]/plans/*` (`[planRef]`, edit, work) — desktop + mobile screenshot review 2026-10-11; flat doc + bounded rail, flat link-work form, edit renders doc + form below fold, no overflow verified
- [V] `(app)/projects/[projectId]/software/page.tsx` (desktop screenshot review 2026-10-11; flat hub + structured empty state verified)
- [V] `(app)/projects/[projectId]/software/*` (`[entityRef]`, change-tours) — screenshot review 2026-10-11; change-tour renders real PROJ-574 data flat with compact action verified; entity detail compact not-found notice (no dev rows)
- [V] `(app)/projects/[projectId]/time/page.tsx` (desktop screenshot review 2026-10-11; compact notice + structured empty state verified)
- [V] `(app)/projects/[projectId]/wiki/page.tsx` (desktop screenshot review 2026-10-11; flat tree + charcoal action verified)
- [V] `(app)/projects/[projectId]/wiki/*` (new, `[pageRef]`, edit) — desktop + mobile screenshot review 2026-10-11; flat editor form verified, no overflow
- [V] `(app)/projects/[projectId]/m/[moduleKey]/page.tsx` (not-found review 2026-10-11; clean 404, no custom modules in dev)
- [V] `(app)/projects/[projectId]/clone/page.tsx` (desktop + mobile screenshot review 2026-10-11; flat form verified)
- [V] `(app)/projects/[projectId]/save-as-template/page.tsx` (desktop + mobile screenshot review 2026-10-11; flat form verified)
- [V] `(app)/projects/new/page.tsx` + `(app)/projects/new/from-template/page.tsx` (desktop + mobile screenshot review 2026-10-11; flat forms verified)

### Phase 7 — settings/admin

- [V] `(app)/settings/page.tsx` (hub → settings workspace shell; desktop screenshot review 2026-10-11; vertical nav + grouped rows verified)
- [V] `(app)/settings/automation/*`, `(app)/settings/workflows/*` (desktop + mobile screenshot review 2026-10-11; rule detail not-found review — clean 404, no dev rows; workflow blueprint repointed to real ID and verified)
- [V] `(app)/settings/workflow-states/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [V] `(app)/settings/work-item-types/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [V] `(app)/settings/capacity/*`, `(app)/settings/dashboard/page.tsx` (desktop + mobile screenshot review 2026-10-11; capacity/[id]/edit not-found review — clean 404, no dev rows)
- [V] `(app)/settings/custom-fields/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [V] `(app)/settings/custom-modules/*` (desktop + mobile screenshot review 2026-10-11; module detail not-found review — clean 404, no dev rows)
- [V] `(app)/settings/delivery/page.tsx`, `(app)/settings/health/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [V] `(app)/settings/github/page.tsx`, `(app)/settings/integrations/*` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [V] `(app)/settings/imports/*`, `(app)/settings/webhooks/*` (desktop + mobile screenshot review 2026-10-11; import detail + webhook detail/edit compact notices verified — integration client unconfigured in dev; fixed webhook-edit-form broken relative imports)
- [V] `(app)/settings/layouts/*`, `(app)/settings/milestones/page.tsx` (desktop + mobile screenshot review 2026-10-11; layout edit not-found review — clean 404; milestones is an intentional redirect stub to /phases)
- [V] `(app)/settings/phase-fields/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [V] `(app)/settings/project-fields/page.tsx` (desktop + mobile screenshot review 2026-10-11; no overflow)
- [V] `(app)/settings/templates/*` (desktop + mobile screenshot review 2026-10-11; template detail/edit not-found review — clean 404, no dev rows)
- [V] `(app)/settings/users/*` (desktop + mobile screenshot review 2026-10-11; mobile overflow fixed with scroll region)
- [V] `(app)/m/[moduleKey]/*` (custom module host routes) (not-found review 2026-10-11; clean 404s for hub/new/record/record-edit, no custom modules in dev)
- [V] `(app)/task-lists/*` (task-lists/new desktop + mobile screenshot review 2026-10-11; task-lists/[id]/edit not-found review — clean 404, no dev rows; no list page exists)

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
