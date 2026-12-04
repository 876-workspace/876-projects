| List | Desktop status controls before this change | Phone status controls before this change | Status selection now |
| --- | --- | --- | --- |
| Issues | The heading switched workspace, ownership and saved views. The Filter popover had a State field and a removable State chip. The desktop grid rail also linked to workspace, ownership and saved views. | The scoped-view heading rendered chips. The same State field and removable chip selected the lifecycle. | Active, Completed, Canceled and All in the title. The saved views rail still links to ownership and saved views. Advanced conditions can still match an exact workflow state. |
| Projects | The heading defined Active and saved views. It was plain when Active was the only option. | Active and any saved views appeared as chips when a dropdown was available. | Active, Paused, Completed, Canceled and All in the title. |
| Goals | The live route rendered a plain title. Its unused filter bar defined a heading dropdown, a Status field and a status chip. | The live route rendered a plain title. The unused bar would have rendered phone view chips and the same duplicate Filter field. | Active, Completed, Canceled and All in the title. Filter selects a Project. |
| Initiatives | The heading included Active, Planned and Completed presets. Filter included a Status field and chip. A status-capable tabs component had no live caller. | The heading rendered view chips alongside the same status controls in Filter. | All and the five stored statuses in the title. Health, ownership and saved views remain available. |
| Plans | The live project tab used a plain title and fetched Active. Its unused filter bar defined a Status select. | The live tab had no lifecycle picker. The unused select shared the same markup as desktop. | Active, Draft, Completed, Superseded and All in the title. Filter contains Kind and search. |
| Decisions | The heading switched Inbox and All decisions. The log exposed status checkboxes and a status chip. | The heading exposed Inbox and All decisions as chips. The log had the same checkboxes and chip. | Inbox, All and the four Decision statuses in the title. Filter contains Plan and search. |

## Summary

The Issue, Project, Goal, Initiative, Plan and Decision lists use the page title to select a lifecycle view at both breakpoints. The selected status is resolved before querying records. Status links retain secondary query parameters and start from the first page.

## Changes

- Issue categories use workflow state IDs already loaded for the workspace. This keeps states from different teams distinct even when they share a key. An empty category produces an empty list.
- The Projects portfolio sends Planned and Active together for its Active view. Paused, Completed, Canceled and All use the existing server-side portfolio filter. Selecting a status from a saved view retains the saved view's other filters.
- The Goals page uses the existing Project filter and maps Active to the stored Open state. Initiatives and Plans use their existing server-side filters and expose next-page links when the service reports more rows.
- The Decisions route retains Inbox as the default. Each lifecycle choice queries the Decision list endpoint with the corresponding status. All sends all four stored statuses because the endpoint defaults to Proposed on an unfiltered request.
- Personal status defaults and favorites are saved in the current browser and read during server rendering. An explicit status takes precedence. The new title layout is enabled on the six scoped lists.

## Changed files

- `src/app/(app)/goals/page.tsx`
- `src/app/(app)/issues/(list)/page.test.tsx`
- `src/app/(app)/issues/(list)/page.tsx`
- `src/app/(app)/projects/(list)/page.test.tsx`
- `src/app/(app)/projects/(list)/page.tsx`
- `src/app/(app)/projects/[projectId]/decisions/page.test.tsx`
- `src/app/(app)/projects/[projectId]/decisions/page.tsx`
- `src/app/(app)/projects/[projectId]/plans/page.test.tsx`
- `src/app/(app)/projects/[projectId]/plans/page.tsx`
- `src/components/patterns/filter-href.ts`
- `src/components/patterns/list-filter-menu.tsx`
- `src/design-system/data/view-heading-pages.test.tsx`
- `src/design-system/data/view-heading.test.tsx`
- `src/design-system/data/view-heading.tsx`
- `src/features/collaboration/components/plan-filter-bar.tsx`
- `src/features/collaboration/components/plans-data.test.tsx`
- `src/features/collaboration/plan-status-views.ts`
- `src/features/decisions/decision-log.test.tsx`
- `src/features/decisions/decision-log.tsx`
- `src/features/initiatives/initiative-filter-bar.tsx`
- `src/features/initiatives/initiative-filters.test.ts`
- `src/features/initiatives/initiative-filters.ts`
- `src/features/initiatives/initiative-list.test.tsx`
- `src/features/initiatives/initiative-view-tabs.tsx` (removed)
- `src/features/initiatives/initiatives-data.test.tsx`
- `src/features/initiatives/initiatives-data.tsx`
- `src/features/projects/components/goal-filter-bar.test.tsx`
- `src/features/projects/components/goal-filter-bar.tsx`
- `src/features/projects/components/goal-list-data.test.tsx`
- `src/features/projects/components/goal-list-data.tsx`
- `src/features/projects/components/issue-filter-bar.tsx`
- `src/features/projects/components/issues-data.tsx`
- `src/features/projects/components/projects-data.test.tsx`
- `src/features/projects/components/projects-data.tsx`
- `src/features/projects/plans/project-plan-tab-view.tsx`
- `src/features/projects/portfolio/projects-portfolio-view.test.tsx`
- `src/features/projects/portfolio/projects-portfolio-view.tsx`
- `src/features/projects/status-options.ts`
- `src/lib/client/view-preferences.ts`
- `src/lib/personalization/list-view.ts`
- `src/lib/personalization/views.ts`

## Verification

| Check | Result | Observation |
| --- | --- | --- |
| Focused list suites through `eight76 heavy` | 96 tests passed before the final scope and pagination changes. The final rerun is queued. | Observed |
| `NODE_OPTIONS=--max-old-space-size=4096 eight76 heavy --class check --key projects-status-web-types -- node node_modules/typescript/bin/tsc --noEmit -p tsconfig.json` | Killed with exit 137. The worker memory cgroup recorded an OOM kill. The 3,328 MB retry also exited 137. | Observed |
| `git diff --check` on the changed paths | Exit 0. | Observed |

## Deviations

- The linked dependency install made `pnpm exec tsc` trigger an install and abort because it would remove the shared modules directory. The verification runs invoked the already installed TypeScript compiler directly through `eight76 heavy`.
- The first Brief lookup by slug was refused. The environment's Brief ID opened the assignment and joined its existing execution. The session task list was updated through 876 because the harness exposed no native todo tool.
- The 876 docs check reported no open contract requirements. It identified two feature pages for the Issue list and Project portfolio. Both were drafted and previewed. Publication requires `documentation.manage`, which was refused by the worker credential. The access request is `dlar_01a24168110e76b98a4ac3e15440f358`. The false integration requirement for the browser cookie was resolved as no impact. The docs gate is off and informational suggestions remain open.

## Known limitations

- The responsive DOM assertions cover the title affordance and absence of duplicate status navigation. An iPhone device check was not run.
- Decisions uses the existing 200-record cap. All includes all four lifecycle states within that result limit.
- Existing Issue expressions can still filter exact workflow states. They use the saved condition format and remain available separately from the lifecycle categories in the title.
- Status preferences are local to the current browser.

## Documentation drafts

**Issue list views.** Open Issues and select the page title to choose Active, Completed, Canceled or All. Active includes backlog, unstarted and started Issues. Choosing Completed issues after filtering to Atlas returns to the first page with the Atlas filter still applied. The bottom of the view menu lets you make the selected status your default in this browser.

**Project portfolio views.** Open Projects and select the page title to choose Active, Paused, Completed, Canceled or All. Active includes planned and active projects. Searching for Atlas and choosing Paused returns to the first page with the search still applied. A status in the link takes precedence over your personal default.

