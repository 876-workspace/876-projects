# Documentation report

Issue: PROJ-985 · Plan: Adaptive layer in 876 Projects, Phase 8 · Worker: Duet

## Summary

The guide is written but not published. Publishing needs the 876 Projects `docs.write` workflow (and `docs.check` to verify), which runs through the 876 Projects MCP tools; none are connected in this environment. The Brief allows no docs files in the repository other than this report, so the full draft is below, ready to paste into the Projects design-system page and publish.

## Changes

- This report, with the draft guide in the appendix. No other files.

## Verification

| Check | Result |
| --- | --- |
| `docs.check` on the changed docs path | Not run: no 876 Projects tools here |
| File paths in the draft | Each path was checked against the phase 7 branch (`feat/projects-adaptive-layer-7-pwa`) |

## Deviations

- The page is not published (see Summary). The Brief's deliverable "The published page" is open.

## Known limitations

- The draft describes the code as it stands on the phase 7 branch. If review changes a phase before merge, re-read the affected section.

## Follow-up actions

- Paste the appendix into the existing Projects design-system page in 876 Projects docs (as a new section), run `docs.check`, then publish with `docs.write`.
- PROJ-985 can close once the page is published.

## Appendix: draft guide

### The adaptive layer in 876 Projects

876 Projects uses the same adaptive component layer as Console. Projects keeps its own copy in `src/design-system/adaptive/` and imports nothing new from the 876 monorepo. A page describes what it shows and what it can do; the layer decides how that looks on a phone, a tablet and a desktop.

#### The layers

| Layer | What lives there | Paths |
| --- | --- | --- |
| Route pages | Server components that load data, check permissions and build the page's actions | `src/app/(app)/**` |
| Page compositions | Page header, resource lists, record pages | `adaptive/page-header/`, `adaptive/resource-list/`, `adaptive/record-detail/` |
| Shell | Phone top bar, dock, More, the desktop docked panel | `adaptive/shell/`, `src/components/shell/phone-shell.tsx` |
| Adaptive patterns | Overlays, action descriptors, forms | `adaptive/overlay/`, `adaptive/actions/`, `adaptive/form/` |
| Primitives | Buttons, inputs, dialogs, badges | `src/design-system/primitives/`, `forms/`, `overlays/` |
| Foundations | Tokens, size classes, the layer's styles | `src/design-system/theme/tokens.css`, `adaptive/environment/`, `theme/adaptive.css` |

Two rules hold across the layers. `src/design-system` never imports from `src/app`, `src/features` or `src/lib` (other than `src/lib/utils`); ESLint enforces it. And copied files keep Console's file names, exports and props, so a later sync is a diff, not a rewrite.

#### Size classes

`adaptive/environment/` resolves one size class for the page: `compact` (phones), `medium` and `expanded`. The server makes a first guess from request hints and the client corrects it before paint, so the first render matches. Read it with `useSizeClass()` or `useIsCompact()`, or style by it with the `compact:` variant and `html[data-size]`. There is no `useIsMobile`, and pages do not render paired phone and desktop trees.

#### When to use an adaptive component

- **A page header**: always `PageHeader` (`adaptive/page-header/page-header.tsx`): `PageHeader.Root`, `PageHeader.Title`, `PageHeader.Actions` and `PageHeader.Controls`.
- **Something the page can do**: a `PageAction` descriptor (`adaptive/actions/types.ts`), not a button. Build the array on the server after the permission checks. Use `kind: 'link'` for navigation, `kind: 'command'` with `useActionCommands` for client handlers, and `kind: 'overlay'` to open an `Overlay` by id. Give overflow actions an icon. Create icon elements at module scope, as `adaptive/actions/projects-common-actions.ts` does with `newAction` and `reloadAction`.
- **A list of records**: `ResourceList` (`adaptive/resource-list/`) with a `PhoneRowDefinition`; for rows the server loads in full, `heldRows` (`adaptive/resource-list/held-rows.ts`).
- **A record page**: `RecordDetail` (`adaptive/record-detail/record-detail.tsx`): `Root`, `Header` (media, title, status, one meta row, actions), `QuickActions`, `Tabs` and `Content`.
- **A dialog, sheet, menu or picker**: `Overlay` (`adaptive/overlay/overlay.tsx`) with an intent: `menu`, `confirm`, `quick-edit`, `form`, `inspector` or `picker`. The intent picks the presentation for each size class.
- **A form**: `FormActions` and `useUnsavedChanges` (`adaptive/form/`). On phones Save rides above the keyboard, and leaving a dirty form asks first.
- **Empty, no-results, error, access and offline states**: `adaptive/states/list-states.tsx`.

Wrap something in an adaptive component when it is page chrome, an action, a list, a record header, an overlay or a form. Leave content inside a card or section as ordinary primitives.

#### Top bar configurations

On phones each page gets one top bar. A page declares its configuration with `PageChrome` (`adaptive/shell/page-chrome.tsx`), or the shell resolves it from the route with `resolveProjectsTopBar` (`adaptive/shell/projects-top-bars.ts`). Configurations are defined in `adaptive/shell/top-bar-config.ts`:

| Configuration | Back | Actions | Large title | Used for |
| --- | --- | --- | --- | --- |
| `root-list` | No | Yes | Yes | Lists in the dock and More, such as `/issues` and `/projects` |
| `root-page` | No | No | Yes | Home and other top-level pages |
| `pushed-list` | Yes | Yes | Yes | Lists opened from another page, such as `/settings/webhooks` |
| `pushed-page` | Yes | No | Yes | Pages opened from another page, such as `/design` |
| `record` | Yes | Yes | No (the record header is the title) | Record pages, such as `/issues/[issueRef]` |
| `form` | Yes | No | Yes | New and edit forms |
| `none` | No | No | No | Redirects |

`PageBack` (`src/design-system/layout/page.tsx`) only declares where back goes; the top bar draws the one back button. New routes go in the tables in `projects-top-bars.ts` and its test.

#### Per-page playbook

1. Keep `page.tsx` and `layout.tsx` server components; list the page's client islands.
2. Use `PageHeader`; build `PageAction[]` on the server and move handlers into `useActionCommands`.
3. Pick the top bar configuration and add the route to `projects-top-bars.ts` if the resolver gets it wrong.
4. Replace page dialogs, sheets and menus with `Overlay` and an intent.
5. Put lists on `ResourceList` with a phone row definition.
6. Remove size checks in code and paired `md:hidden` trees; use the size class.
7. Use the shared states for empty, no-results, error, access and offline.
8. Forms use `FormActions` and `useUnsavedChanges`.
9. Check the page in the gallery or at 390 by 844 and 1440 by 900, light and dark, with no sideways scroll at 320 wide.

#### The development gallery

`/dev/adaptive` (development only, no sign-in, fixture data) shows each part of the layer: environment, overlays, actions, shell, lists, records, states, and install and offline. Playwright specs in `tests/ui/projects/adaptive/` test it on desktop and phone projects (`playwright.config.ts`). Specs against real pages use a saved session (`PROJECTS_E2E_STORAGE_STATE`) and skip without one.

#### Install, update and offline

`adaptive/pwa/` adds the install hint on Home, the "Update available" toast (the service worker waits for Reload, and asks the user to save first when a form has unsaved edits), the offline banner, a one-time reload when a page asks for a chunk a newer deploy removed, and field Web Vitals. Vitals go to `/api/vitals`, which logs them on the server.

#### Syncing from Console

The copy is pinned to a Console commit, recorded with every intentional difference in `src/design-system/adaptive/SOURCE.md`. To sync:

1. In 876-workspace/876, diff `apps/console/src/design-system/adaptive/`, `theme/adaptive.css` and `theme/phone-screens.css` between the commit in `SOURCE.md` and the new one.
2. Apply that diff in Projects, keeping the import rewrites in `SOURCE.md` (`@876/core/utils` becomes `@/lib/utils`, `@876/ui/<path>` becomes `@/components/ui/<path>`).
3. Add any new tokens the styles read to `theme/tokens.css` with Projects values; do not change existing token values.
4. Re-apply the differences listed in `SOURCE.md`, such as product names in user-visible copy.
5. Update the commit and tables in `SOURCE.md`. Each sync is its own Issue.
