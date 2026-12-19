# Survey Console screens for the phone top bar they need

Issue CON-158 · Plan `plans/adaptive-console/plan.md` · Read-only research. Do not change any code.

## Objective

Console's phone top bar is being rebuilt as one component with fixed slots, modelled on the Claude mobile app (`plans/adaptive-console/reference/screenshots/claude-top-bar-status-ring.png`):

```
 [ ‹ ]  [ Title capsule: title / subtitle ]  [ status │ ⋯  + ]
 back    shown when the large title has      actions capsule
         scrolled away, or always on records
```

Not every page uses every slot. A tab root (Users list) has no back button; a record (a user) has back plus edit and `⋯`; a settings page has back and no actions. Classify every Console screen so the shell can offer a few named configurations instead of per-page fixes.

## Scope

Every `page.tsx` under `apps/console/src/app/(app)/` (skip `@sidebar`, `@mobilenav`, `loading.tsx`, `error.tsx`, `default.tsx`, tests). Read the page, its layout chain and its toolbar or header component.

Useful facts:
- Back on phones today comes from `phoneBackTarget()` in `apps/console/src/components/shell/mobile-dock.tsx` (context-back) or a page's own `PageBack` (`design-system/layout/page.tsx`, `data-slot="page-back"`).
- Page actions on phones today come from `ResourceToolbar` (`design-system/data/resource-toolbar.tsx`) via `FloatingActions` (`design-system/layout/floating-actions.tsx`), or from record action components such as `users/[username]/_components/user-actions.tsx`.
- Large titles: the page's `<h1>` (`PageTitle`, `ResourceViewHeading`, record headers). `PhoneTitleBar` collapses it.
- Record position line ("1 of 3 in Active users · Next") comes from `design-system/views/record-navigator.tsx`; note which screens show it (it is being removed, CON-159).
- Dock tabs: Home, Users, Orgs, Requests, More (`ROOT_DOCK_ORDER`).

## Output

Write `plans/adaptive-console/research/phone-top-bar-survey.md` with:

1. **Summary table**, one row per route:

| Route | Screen type | Back (target) | Title capsule | Status slot candidate | Primary action | Overflow actions | Large title | Record position line | Notes |

   Screen types: `tab-root`, `list`, `record`, `record-tab`, `form` (new/edit), `settings-index`, `settings-page`, `dashboard`, `workspace-page`, `other`.
   Status slot candidate: anything that would read well as a small ring or count beside the actions (for example pending requests, sync or import progress, live log activity, usage); write `none` when nothing fits.

2. **Configurations**: group the rows into the smallest set of top-bar configurations (for example `root`, `pushed-list`, `record`, `form`, `settings`), each with its slots and an example route, and the count of routes in it.
3. **Conflicts and oddities**: pages where back and the dock disagree, pages with two primary actions, forms without cancel, pages whose phone header today differs from their configuration, pages where actions do not fit a capsule (more than one primary, text buttons).
4. **Counts**: total routes, routes per type, routes using `ResourceToolbar`, `PageBack`, `FloatingActions`, `RecordNavigator`.

Cite `file:line` for every non-obvious claim. Mark anything you inferred without reading the code as `unverified`.

## Constraints

- Read only. Do not edit, commit or run the app.
- Do not delegate to other agents.
- Keep the report factual; no redesign proposals beyond the configuration grouping.

## Deliverable

The single file `plans/adaptive-console/research/phone-top-bar-survey.md`. Report back with its path and the configuration list.
