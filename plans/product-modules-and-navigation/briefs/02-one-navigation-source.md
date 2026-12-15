# Drive every navigation surface from the resolved module state

## Objective

Sidebar, phone dock, phone search, command menu, keyboard shortcuts, project tabs, settings navigation, Home tiles and the usage ring all hide a module that is not effective, and a direct link to a hidden page shows why. Defaults still do not change; with every module on, the only visible change is that nothing breaks.

Tracking: Issue PROJ-823 (absorbs PROJ-392); plan "Product modules and simplified navigation", Phase 2; Branch: `feat/product-modules/phase-2` → pull request into `feat/product-modules-and-navigation`.

## Read first

Decisions D02, D03, D04, D07. Phase 1 report (`plans/product-modules-and-navigation/reports/01-module-registry-and-resolution.md`). Code:

- `sdk/src/product/navigation.ts` (`PROJECTS_NAVIGATION`), `sdk/src/shared/core/access/navigation.ts:139` (`resolveNavigation`, `resolveEntries`)
- `src/app/(app)/layout.tsx:146-160` (navigation passed to `Shell`)
- `src/app/(app)/projects/[projectId]/_components/project-tabs.tsx:28-110`
- `src/app/(app)/settings/_lib/settings-nav.ts` (`requires` on each item)
- `src/features/projects/shortcuts/registry.ts:140-160` (`navigationShortcut`) and `shortcuts-host.tsx`
- `src/components/shell/phone-search.tsx:43-80`, `src/components/shell/sidebar.tsx:97-150` (`searchNavigation`)
- `src/features/usage/usage-visibility.ts`, `src/components/shell/shell.tsx:170-180`
- `src/features/insights/catalog.ts:167` (`ai-usage` tile)
- Existing gates to replace: `src/features/customers/customers/module-gate.tsx`, `src/features/delivery-library/module-gate.tsx`

## Requirements

### 1. Navigation entries (`sdk/src/product/navigation.ts`)

- `fleet` entry: `requires: { module: 'fleet', permission: 'delivery.view', feature: 'projects-agents' }`.
- `agents` and `delivery` entries keep `module: 'delivery'`.
- No other entry changes.

### 2. Project tabs in the SDK (`sdk/src/product/project-tabs.ts`, new; export from `@876/projects/product`)

```ts
export interface ProjectTabDefinition {
  readonly key: string
  readonly label: string
  readonly segment: string          // '' for Overview, 'issues', 'code', …
  readonly overflow?: boolean
  readonly exact?: boolean
  readonly requires?: NavRequirement // same shape as navigation entries
}
export const PROJECTS_PROJECT_TABS: readonly ProjectTabDefinition[]
```

Move every hard-coded tab from `project-tabs.tsx:63-108` into this list, in the same order, with these requirements: Runs, Decisions, Verification → `module: 'delivery'`; Docs → `module: 'documentation'`; Time → `module: 'time-tracking'`; Clients → `module: 'customers'`; Client Portal → `module: 'client-portal'`; Finance → `module: 'project-finance'`; Code → `module: 'code'`; Gantt keeps no module (the scheduling Goal adds one later). Keep the hosted page tabs and custom-module tabs merged in `project-tabs.tsx` as today. `buildProjectTabs` filters with the same requirement check `resolveNavigation` uses (export `entryAllowed(requires, context)` from `sdk/src/shared/core/access/navigation.ts` if it is not exported) and takes the access context instead of the boolean flags it takes today.

### 3. Settings navigation

`/settings/delivery` keeps `module: 'delivery'`. Add `module: 'ai-catalog'` to any settings item that links into `/runs/ai-catalog` (check `settings-nav.ts`; none is expected). No other change.

### 4. Keyboard shortcuts and search

- `navigationShortcut(href)` stays a lookup, but `shortcuts-host.tsx` registers a go-to shortcut only when the href is in the viewer's resolved navigation (pass the flattened hrefs from `Shell`).
- Command menu and phone search already read the resolved navigation; add a test for each that a module-hidden entry is absent.

### 5. Page guards

Add `requireModulePage(module: string)` in `src/lib/auth/require-projects-context.ts`. It reads the access context and the module states (one `projects.modules.list` call, cached per request with `React.cache`), and returns either `{ ok: true }` or `{ ok: false, state }`. Pages render `<ModuleUnavailable state={state} canManage={can(context,'settings.edit')} />` (`src/components/patterns/module-unavailable.tsx`, new; copy and reasons from D07) instead of their content.

Apply it to:

| Page | Module |
| --- | --- |
| `src/app/(app)/fleet/layout.tsx` (covers `/fleet`, `/fleet/queue`) | `fleet`, except `/fleet/usage` |
| `src/app/(app)/fleet/usage/page.tsx` | `ai-usage` (move the page out of the `fleet` guard: the layout guard skips `usage`, or move the guard into `fleet/page.tsx` and `fleet/queue/page.tsx`) |
| `src/app/(app)/reports/ai-delivery/page.tsx` | `ai-usage` |
| `src/app/(app)/runs/ai-catalog/**` (add a `layout.tsx`) | `ai-catalog` |
| `src/app/(app)/projects/[projectId]/code/page.tsx` | `code` |
| `src/app/(app)/x/delivery-library/**` | `delivery-library` |
| `src/app/(app)/projects/[projectId]/finance/page.tsx` | `project-finance` |
| Client portal pages under `src/app/(app)/projects/[projectId]/x/client-portal` | `client-portal` |
| Customers pages (`src/features/customers/pages/customers-org-page.tsx:220`, `customers-project-page.tsx:59`) | `customers` |

Delete `CustomersModuleDisabled`, `isCustomersModuleEnabled`, the Delivery Library gate and their `enabledModules === undefined` fallbacks; use `requireModulePage` and `ModuleUnavailable`.

### 6. Usage ring and tile

- `usageRingVisible(modules, preferenceOn)` returns `preferenceOn && modules.includes('ai-usage')`; `Shell` passes the access context's modules. Update its doc comment.
- The `ai-usage` insight tile in `src/features/insights/catalog.ts` declares `module: 'ai-usage'` (use the catalog's existing requirement field; if it has none, add `requires?: { module?: string }` and filter in the catalog resolver).

## Constraints

- No API route gate changes (D03).
- No visual redesign: `ModuleUnavailable` uses the existing `Callout` (`src/design-system/data/callout`) and `Button`.
- Delete replaced gates outright; no compatibility re-exports.

## Out of scope

- Default changes and migrations (Phase 3).
- The Settings → Modules page (Phase 3).

## Verification

| File | Cases |
| --- | --- |
| `sdk/src/product/project-tabs.test.ts` (new) | every tab with a module names a catalog key; Code hidden without `code`; Runs hidden without `delivery` |
| `src/app/(app)/projects/[projectId]/_components` tab test (update or add) | tabs follow the access context |
| `src/components/shell/nav-config.test.ts`, `sidebar-navigation.test.ts`, `mobile-dock.test.tsx` | Fleet hidden without `fleet` |
| `src/components/patterns/command-menu.test.tsx`, phone search test | hidden module absent |
| `src/features/usage/usage-control.test.tsx` | ring needs `ai-usage` |
| `src/components/patterns/module-unavailable.test.tsx` (new) | one case per D07 reason; Settings link only with `settings.edit` |
| Customers and Delivery Library page tests | updated to the new guard |

Run only these files with `pnpm exec vitest run <files>` and `pnpm --filter @876/projects exec vitest run <sdk files>`. Then `pnpm exec tsc --noEmit -p tsconfig.json` for the web.

## Deliverables

- Pull request into `feat/product-modules-and-navigation` titled `feat(navigation): Hide modules everywhere from one module state`.
- Report at `plans/product-modules-and-navigation/reports/02-one-navigation-source.md`.
