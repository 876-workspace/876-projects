# Active default and status header on the list pages

Issue: PROJ-664 · Plan: Active status default and status header on the list pages, Phase 1 · Execution: `agex_01a24e056d6877b99c2e445c482ead96`

## Summary

Completed the Active status default and `/issues`-style `ViewHeading` title-dropdown status header across the project work page and the main list pages, building on the prior partial commit (`5f7ce7edc`) and preserving all `DataTable` layouts merged in PROJ-663. Every status-bearing main list page now resolves its status view through `resolveListView('<resource>.status', ...)` with cookie-backed persistence, defaults to Active (or the resource's active review state where `active` is not a status), lets an explicit `?status=` URL parameter win over both default and saved preference, and renders the `ViewHeading` `titleDropdown` control in `ResourceToolbar`.

## Changes

### Project work page (`/projects/[projectId]/issues`)

- Extracted `ISSUE_STATUS_VIEWS` and `resolveIssueStatusIds` into `src/features/projects/issue-status-views.ts` (`active` maps to `backlog`, `unstarted`, and `started` workflow categories; `all` returns `undefined`).
- Resolved the status view with `resolveListView('project-issues.status', search.status, ISSUE_STATUS_VIEWS, 'active')` in `src/app/(app)/projects/[projectId]/issues/page.tsx` and passed `statusIds` on `baseQuery`, so Done and Canceled work are excluded by default.
- Carried explicit `status` through `pagingParams` (`paginationHref`), `buildProjectIssuesHref`, `buildProjectIssueViewSections`, and `ProjectWorkTabs` filter actions while keeping saved views, team, and priority filters intact.
- Updated `ProjectWorkTabs` to render `<ViewHeading titleDropdown resource="project-issues.status" ... />` with Status views followed by project views and saved views, and passed `projectResult.data.name` as `title` so the heading reads `<Project>: Active issues` instead of repeating `issues`.
- Updated `src/app/(app)/projects/[projectId]/issues/page.test.tsx`, `src/features/projects/saved-views/project-work-tabs.test.tsx`, `src/features/projects/saved-views/work-filter.test.ts`, and `src/features/projects/issue-status-views.test.ts`.

### Cycles (`/cycles`)

- Uses `resolveListView('cycles.status', rawStatus, CYCLE_STATUS_OPTIONS, 'active')` with `Active cycles` first and `All cycles` last (`src/features/projects/cycle-filters.ts`).
- Renders `<ViewHeading titleDropdown label="Cycles" basePath="/cycles" resource="cycles.status" ... />` while keeping `CycleListTable` (`DataTable`) intact.
- Updated `src/app/(app)/cycles/page.test.tsx` to cover default Active, explicit URL override, saved preference override, and unknown fallback.

### Teams (`/settings/teams`)

- Resolves status via `resolveListView('teams.status', rawStatus, TEAM_STATUS_VIEWS, 'active')` (`Active teams`, `Retired teams`, `All teams`).
- Requests only active teams by default (omitting `{ includeRetired: true }`), filters rows by resolved status, and renders `<ViewHeading titleDropdown label="Teams" basePath="/settings/teams" resource="teams.status" ... />`.
- Added `src/app/(app)/settings/teams/page.test.tsx`.

### Users (`/settings/users`)

- Updated `src/app/(app)/settings/users/layout.tsx` to resolve the saved preference via `resolveListView('users.status', undefined, USER_STATUS_OPTIONS, 'active')` and pass `preferredStatus` and `statusPreference` into `UsersShell`.
- Upgraded `UsersShell` to render `<ViewHeading titleDropdown label="Users" basePath="/settings/users" resource="users.status" ... />` with `Active users`, `Suspended users`, and `All users` (`src/app/(app)/settings/users/_lib/user-status.ts`), and shared the resolved status through `UsersToolbarContext` to `UsersList`.
- Updated `src/app/(app)/settings/users/_components/users-shell.test.tsx` and verified `users-list.test.tsx` and `user-status.test.ts`.

### Customers (`/x/customers`) and Engagements (`/x/customers/engagements`)

- Added `CUSTOMER_STATUS_VIEWS` (`Active customers`, `Archived customers`, `All customers`) and `ENGAGEMENT_STATUS_VIEWS` (`Active engagements`, lifecycle stages, `All engagements`) in `src/features/customers/customers/constants.ts`.
- Updated `customersListPage` and `engagementsListPage` in `src/features/customers/pages/customers-org-page.tsx` to resolve status with `resolveListView('customers.status', ..., 'active')` and `resolveListView('engagements.status', ..., 'active')`, defaulting both queries to active records (`ACTIVE` for customers, `active` for engagements) while honoring explicit `?status=` (including legacy uppercase `ACTIVE`/`ARCHIVED` values) and saved preferences.
- Upgraded `CustomersListView` and `EngagementsListView` to render `<ResourceToolbar titleView={<ViewHeading titleDropdown ... />} />`, removed the duplicate `<select name="status">`, preserved explicit `status` across form submissions and Clear links, and kept `CustomersListTable` and `EngagementsListTable` (`DataTable`) intact.
- Added `src/features/customers/pages/customers-org-page.test.tsx` and updated `customers-list-view.test.tsx` and `engagements-list-view.test.tsx`.

### Inbox (`/inbox`)

- Uses `resolveListView('inbox.status', selected, INBOX_STATUS_VIEWS, 'inbox')` and renders `<ViewHeading titleDropdown label="Inbox" basePath="/inbox" defaultValue="inbox" resource="inbox.status" ... />`, keeping `CapturesTable` (`DataTable`) intact.
- Added `src/app/(app)/inbox/page.test.tsx`.

### Already compliant main list pages verified

- **Projects** (`/projects`): already uses `resolveListView('projects.status', params.status, PROJECT_STATUS_VIEWS, 'active')`, `<ViewHeading titleDropdown resource="projects.status" ... />`, and `DataTable`. Verified `src/app/(app)/projects/(list)/page.test.tsx`.
- **Goals** (`/goals`): already uses `resolveListView('goals.status', ..., GOAL_FILTER_OPTIONS, 'active')` (mapping `active` to `open`), `<ViewHeading titleDropdown resource="goals.status" ... />`, and `GoalListTable` (`DataTable`). Added `src/app/(app)/goals/page.test.tsx`.
- **Initiatives** (`/initiatives`): already uses `resolveListView('initiatives.status', explicitStatus, INITIATIVE_STATUS_VIEWS, 'active')`, `<ViewHeading titleDropdown resource="initiatives.status" ... />`, and `InitiativeListTable` (`DataTable`). Verified `src/features/initiatives/initiatives-data.test.tsx`.
- **Plans** (`/projects/[projectId]/plans`): already uses `resolveListView('plans.status', ..., PLAN_STATUS_VIEWS, 'active')` and `<ViewHeading titleDropdown resource="plans.status" ... />`. Verified `src/app/(app)/projects/[projectId]/plans/page.test.tsx`.
- **Decisions** (`/projects/[projectId]/decisions`): already uses `resolveListView('decisions.status', status, STATUS_VIEWS, 'inbox')` and `<ViewHeading titleDropdown resource="decisions.status" ... />`. Verified `src/app/(app)/projects/[projectId]/decisions/page.test.tsx`.

## Changed files

- `src/app/(app)/cycles/page.tsx` (from prior partial commit `5f7ce7edc`, formatted)
- `src/app/(app)/cycles/page.test.tsx`
- `src/app/(app)/goals/page.test.tsx` (added)
- `src/app/(app)/inbox/page.tsx` (from prior partial commit `5f7ce7edc`, formatted)
- `src/app/(app)/inbox/page.test.tsx` (added)
- `src/app/(app)/projects/[projectId]/issues/page.tsx`
- `src/app/(app)/projects/[projectId]/issues/page.test.tsx`
- `src/app/(app)/settings/teams/page.tsx` (from prior partial commit `5f7ce7edc`)
- `src/app/(app)/settings/teams/page.test.tsx` (added)
- `src/app/(app)/settings/users/layout.tsx`
- `src/app/(app)/settings/users/_lib/user-status.ts`
- `src/app/(app)/settings/users/_components/users-shell.tsx`
- `src/app/(app)/settings/users/_components/users-shell.test.tsx`
- `src/app/(app)/settings/users/_components/users-list.tsx`
- `src/features/customers/customers/constants.ts`
- `src/features/customers/customers/customers-list-view.tsx`
- `src/features/customers/customers/customers-list-view.test.tsx`
- `src/features/customers/customers/engagements-list-view.tsx`
- `src/features/customers/customers/engagements-list-view.test.tsx`
- `src/features/customers/pages/customers-org-page.tsx`
- `src/features/customers/pages/customers-org-page.test.tsx` (added)
- `src/features/projects/cycle-filters.ts` (from prior partial commit `5f7ce7edc`)
- `src/features/projects/issue-status-views.ts` (from prior partial commit `5f7ce7edc`)
- `src/features/projects/issue-status-views.test.ts` (from prior partial commit `5f7ce7edc`)
- `src/features/projects/saved-views/project-work-tabs.tsx` (from prior partial commit `5f7ce7edc`, formatted)
- `src/features/projects/saved-views/project-work-tabs.test.tsx`
- `src/features/projects/saved-views/work-filter.ts` (from prior partial commit `5f7ce7edc`)
- `src/features/projects/saved-views/work-filter.test.ts`
- `plans/list-pages-active-default/reports/01-active-default-and-status-header-on-the-list-pages.md`

## Verification

- **SDK build**: `NODE_OPTIONS=--max-old-space-size=2560 pnpm --filter @876/projects build` — failed with exit 137 (OOM killed; host had ~2.2 GiB free RAM with swap full); retries with `1536` and `2048` hit V8 heap limit (exit 134). Observed: `vitest.config.ts` resolves `@876/projects` directly via `conditions: ['projects-source']`, so web unit/page tests ran cleanly without `sdk/dist`.
- **Scoped Vitest suite**: `npx vitest run --config vitest.config.ts --maxWorkers=1` on all 18 touched and audited list-page test files (`issue-status-views.test.ts`, `project-work-tabs.test.tsx`, `work-filter.test.ts`, `projects/[projectId]/issues/page.test.tsx`, `cycles/page.test.tsx`, `settings/teams/page.test.tsx`, `inbox/page.test.tsx`, `goals/page.test.tsx`, `projects/(list)/page.test.tsx`, `projects/[projectId]/plans/page.test.tsx`, `projects/[projectId]/decisions/page.test.tsx`, `users-shell.test.tsx`, `users-list.test.tsx`, `user-status.test.ts`, `initiatives-data.test.tsx`, `customers-list-view.test.tsx`, `engagements-list-view.test.tsx`, `customers-org-page.test.tsx`) — **passed** (18 test files passed, 75 tests passed, exit 0) after final formatting.
- **Prettier & ESLint on changed files**: `npx prettier --write <28 changed files> && npx eslint <28 changed files>` — **passed** (0 errors, 3 pre-existing unused-var warnings on untouched lines in `users-shell.tsx` and `customers-org-page.tsx`, exit 0).
- **Repository-wide typecheck / full suite**: not run (per Brief instructions).

## Deviations and pages where Active does not apply

- **Shared helper adoption on `/issues` (`src/app/(app)/issues/(list)/page.tsx`)**: Requirement 4 asks to extract the status-view-to-`statusIds` helper and use it from both `/issues` and `/projects/[projectId]/issues`, while "Where you work" and "Out of scope" explicitly prohibit editing `src/app/(app)/issues/(list)/page.tsx`. We kept `src/app/(app)/issues/(list)/page.tsx` untouched and placed the shared helper at `src/features/projects/issue-status-views.ts` with identical mapping semantics so `/issues` can import it in a follow-up if desired.
- **Labels (`/labels`)**: `Label` has no status or archive lifecycle (`sdk/src/types.ts`: `id`, `name`, `color`, `description`, `parentId`, `isGroup`). Active does not apply.
- **Task lists**: There is no standalone `/task-lists` list page (only `/task-lists/new` and `/task-lists/[taskListId]/edit`). Task lists appear inside the Project overview's `WorkBreakdown` component.
- **Decisions (`/projects/[projectId]/decisions`)**: Decision statuses are `proposed`, `accepted`, `rejected`, and `superseded` (no `active` status). Kept the existing `inbox` default (which shows proposed/accepted/replaced review sections and excludes rejected) with `resolveListView('decisions.status', ..., 'inbox')` and `ViewHeading titleDropdown`.
- **Inbox (`/inbox`)**: Capture statuses are `inbox`, `promoted`, and `discarded` (no `active` status). Kept `inbox` (unprocessed active captures) as the default with `resolveListView('inbox.status', ..., 'inbox')` and `ViewHeading titleDropdown`.
- **Custom module records (`/m/[moduleKey]`, `/projects/[projectId]/m/[moduleKey]`)**: Statuses are user-defined per module (`bundle.statuses`) and `listRecords` filters only by a single `status` key rather than a multi-status active category, so a generic Active default does not apply without an API contract change (out of scope).
- **Other non-status-list pages**: **Board** (`/board`) already defaults to active workflow states; **Triage** (`/triage`) switches by Team for untriaged items; **Runs** (`/runs`) already loads `{ state: 'live' }`; **Project Runs** (`/projects/[projectId]/runs`) and **Team Cycles** (`/teams/[teamId]/cycles`) render grouped lifecycle sections; **Releases** (`/projects/[projectId]/releases`) scopes by release unit; **Calendar**, **Reports**, and **Dashboards** do not have an Active record status lifecycle.
