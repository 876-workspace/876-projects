# Console primitives, forms and overlays report

## Summary

Console's `primitives/`, `forms/` and `overlays/` modules (plus the `data/` equivalents of `surfaces/` and `projects-card`: `callout`, `card`, `empty`, `skeleton`) are now copied into `src/design-system/` and all 23 replaced Projects-only modules and `src/design-system/surfaces/` are deleted. Every screen, component and test importer moved onto Console components or relocated `src/components/patterns/` helpers without compatibility wrappers, and `/design` now displays the copied primitives, forms, callouts, empty/loading states and overlays. `grep` for old `projects-*` imports under `primitives`, `forms`, `overlays` and `surfaces` returns nothing. Scoped web tests across `src/design-system`, `src/components/patterns`, `src/app/(app)/design`, `src/components/shell`, all changed `src/features/` folders and changed `src/app/` routes pass after fixing Phase 2 regressions; `pnpm typecheck` could not run to a `tsc` result on this host because `check:database` stops on 11 pre-existing schema violations and `heavy.mjs` queued or terminated `tsc --noEmit` under host memory pressure.

## Changes

- Copied from `/root/projects/876/apps/console/src/design-system/` with import mapping (`@876/core/utils` to `@/lib/utils`, `@876/ui/icons` to `@/components/ui/icons`, `@876/ui/theme` to `@/components/ui/components/theme`):
  - `primitives/`: `avatar.tsx`, `badge.tsx`, `button.tsx`, `customer-avatar.tsx`, `delta-pill.tsx`, `filter-chip.tsx`, `icon-tile.tsx`, `org-avatar.tsx`, `separator.tsx`, `tones.test.tsx` (`tone.ts` was copied in Phase 1).
  - `forms/`: `checkbox.tsx`, `form-row.tsx`, `inline-search-input.tsx`, `input.tsx`, `label.tsx`, `native-select.tsx`, `radio-group.tsx`, `select.tsx`, `switch.tsx`, `textarea.tsx`.
  - `overlays/`: `alert-dialog.tsx`, `command.tsx`, `dialog.tsx`, `dropdown-menu.tsx`, `popover.tsx`, `sheet.tsx`, `sonner.tsx`, `tooltip.tsx`.
  - `data/`: `callout.tsx`, `card.tsx`, `empty.tsx`, `skeleton.tsx`.
- Replaced and deleted every Projects-only module listed in Brief 02 and removed `src/design-system/surfaces/`. Moved `.projects-status-pill` (used only by Phase 3's `src/design-system/data/status-dot.tsx`) into `src/design-system/data/projects-table.css`, deleted `src/design-system/primitives/projects-primitives.css`, and removed its `@import` from `src/app/globals.css`.
- Relocated Projects-only helpers with no Console equivalent into `src/components/patterns/` without the `projects-` prefix (listed below).
- Replaced 69 link-styled `<Button render={<Link ... />} nativeButton={false}>` usages across 47 files with Console's `<Link href={...} className={buttonVariants(...)}>` pattern so navigation links keep `role="link"` instead of Base UI's `role="button"`.
- Switched root `Toaster` in `src/app/layout.tsx` from `@/components/ui/components/sonner` to `@/design-system/overlays/sonner`.
- Updated 11 unit test assertions from retired `.projects-card`, `ds-card`, and native `button.disabled` checks to `[data-slot="card"]` and `aria-disabled`, and fixed an existing async race in `src/features/projects/components/issue-comments.test.tsx`.
- Extended `src/app/(app)/design/page.tsx` with `src/app/(app)/design/_components/form-specimens.tsx`, `src/app/(app)/design/_components/overlay-specimens.tsx`, and `src/app/(app)/design/page.test.tsx` covering every copied primitive, form control, callout, empty/loading state and overlay.

### Replaced modules

| Deleted module | Replacement | Importers changed |
| --- | --- | --- |
| `primitives/projects-button.tsx` | `primitives/button.tsx` (`Button`, `buttonVariants` on `Link`) | 215 |
| `primitives/projects-card.tsx` | `data/card.tsx` (`Card`, `CardHeader`, `CardTitle`, `CardDescription`, `CardAction`, `CardContent`, `CardFooter`) | 139 |
| `primitives/projects-field-label.tsx` | `forms/label.tsx` (`Label`) | 24 |
| `primitives/projects-filter-chip.tsx` | `primitives/filter-chip.tsx` (`FilterChip`) and `components/patterns/removable-filter-chip.tsx` (`RemovableFilterChip`) | 2 |
| `primitives/projects-filter-select.tsx` | `components/patterns/filter-select.tsx` (`FilterSelect` on `forms/native-select.tsx`) | 8 |
| `primitives/projects-input.tsx` | `forms/input.tsx` (`Input`) | 83 |
| `primitives/projects-menu.tsx` | `overlays/dropdown-menu.tsx` (`DropdownMenu*`) | 17 |
| `primitives/projects-native-select.tsx` | `forms/native-select.tsx` (`NativeSelect`, `NativeSelectOption`) | 75 |
| `primitives/projects-section-header.tsx` | `components/patterns/section.tsx` (`Section`, `SectionHeader`) | 19 |
| `primitives/projects-section-heading.tsx` | `components/patterns/section.tsx` (`SectionHeading`) | 53 |
| `primitives/projects-segmented-control.tsx` | `components/patterns/segmented-links.tsx` (`SegmentedLinks` using `.ds-segmented`/`.ds-segment`) | 4 |
| `primitives/projects-switch.tsx` | `forms/switch.tsx` (`Switch`) | 5 |
| `primitives/projects-textarea.tsx` | `forms/textarea.tsx` (`Textarea`) | 35 |
| `primitives/projects-primitives.css` | Deleted; `.projects-status-pill` moved to `data/projects-table.css` until Phase 3 | 1 |
| `forms/projects-form-row.tsx` | `forms/form-row.tsx` (`FormRow`, `FormRowGroup`) | 36 |
| `overlays/projects-command-menu.tsx` | `components/patterns/command-menu.tsx` (`CommandMenu`, `openCommandMenu`, `useCommandMenuItems` on `overlays/dialog.tsx`) | 4 |
| `overlays/projects-dialog.tsx` | `overlays/dialog.tsx` (`Dialog*`) | 19 |
| `overlays/projects-popover.tsx` | `overlays/popover.tsx` (`Popover*`) | 4 |
| `overlays/projects-sheet.tsx` | `overlays/sheet.tsx` (`Sheet*`) | 9 |
| `surfaces/callout.tsx` | `data/callout.tsx` (`Callout`) | 1 |
| `surfaces/projects-empty-state.tsx` | `data/empty.tsx` (`Empty`, `EmptyHeader`, `EmptyMedia`, `EmptyTitle`, `EmptyDescription`, `EmptyContent`) | 18 |
| `surfaces/projects-notice.tsx` | `data/callout.tsx` (`Callout`) | 303 |
| `surfaces/projects-skeleton.tsx` | `data/skeleton.tsx` (`Skeleton`) | 98 |

Deleted obsolete wrapper tests: `primitives/issues-list-primitives.test.tsx`, `primitives/projects-section-header.test.tsx`, `primitives/projects-section-heading.test.tsx`, `surfaces/projects-empty-state.test.tsx`.

### Relocated modules with no Console equivalent

| Previous path | New path | Purpose | Importers changed |
| --- | --- | --- | --- |
| `design-system/primitives/entity-chip.tsx` (+ test) | `components/patterns/entity-chip.tsx` (+ test) | Non-underlined chip for entity keys, identifiers and branch names | 2 |
| `design-system/primitives/projects-filter-href.ts` | `components/patterns/filter-href.ts` | Query-param URL builder that drops pagination cursors | 5 |
| `design-system/primitives/projects-filter-select.tsx` (+ test) | `components/patterns/filter-select.tsx` (+ test) | URL-navigating select built on Console `NativeSelect` | 8 |
| `design-system/primitives/projects-filter-chip.tsx` (removable link form) | `components/patterns/removable-filter-chip.tsx` (+ test) | Applied filter pill with a `<Link>` remove control (Console `FilterChip` is a `<button>`) | 1 |
| `design-system/primitives/projects-section-header.tsx` and `projects-section-heading.tsx` (+ tests) | `components/patterns/section.tsx` (+ test) | Page section vertical stack, section header above cards/lists, and group heading | 72 |
| `design-system/primitives/projects-segmented-control.tsx` | `components/patterns/segmented-links.tsx` (+ test) | Server-renderable URL-driven segmented control styled with Console `.ds-segmented` / `.ds-segment` | 4 |
| `design-system/overlays/projects-command-menu.tsx` (+ test) | `components/patterns/command-menu.tsx` (+ test) | Projects global `⌘K` palette with dynamic item registry (`useCommandMenuItems`, `openCommandMenu`) on Console `Dialog` | 4 |

No extra Console or 876 monorepo support modules needed to be copied in; Projects already had `@/lib/utils`, `@/components/ui/icons`, `@/components/ui/components/theme`, `@base-ui/react`, `cmdk`, `sonner` and `class-variance-authority`.

## Changed files

609 files changed in `src/` (32 copied Console modules and tests, 7 relocated pattern modules and 6 pattern tests, 26 deleted wrapper files and tests, `/design` gallery page + 2 specimen components + test, `src/app/layout.tsx`, `src/app/globals.css`, `src/design-system/data/projects-table.css`, and importer updates across `src/app/`, `src/components/`, `src/design-system/` and `src/features/`). `plans/console-design-system/runbook.md` was already modified by the orchestrator and left untouched.

## Verification

| Check | Command | Result | Observed |
| --- | --- | --- | --- |
| No old imports | `grep -rE "design-system/(primitives\|forms\|overlays\|surfaces)/projects-" src apps sdk mcp cli` | Returned nothing (0 matches) | observed |
| Core design-system, patterns & `/design` tests | `pnpm test:web --maxWorkers=1 src/design-system src/components/patterns "src/app/(app)/design"` | 29 of 29 test files passed (299 of 299 tests), including `theme-tokens.test.ts`, `no-raw-colours.test.ts`, `tones.test.tsx`, and `design/page.test.tsx` | observed |
| `src/features/projects` tests | `pnpm test:web --maxWorkers=2 src/features/projects` followed by re-run of 7 failed/timed-out files with `--testTimeout=15000` | 114 of 115 test files passed (807 of 810 tests). 1 pre-existing failure from Phase 1: `status-badges.test.tsx` reads deleted `src/design-system/theme/projects.css` | observed |
| `src/features/` batch C (`collaboration`, `delivery`, `templates`, `reports`, `docs`, `initiatives`, `finance`, `time`) | `pnpm test:web --maxWorkers=2 --testTimeout=15000 ...` plus isolated re-run of `clone-project-form.test.tsx` | 173 of 174 test files passed (1165 of 1165 passing tests in runnable suites). 1 pre-existing mock failure in untouched `post-body.test.tsx` (`followsClient` missing from mock) | observed |
| `src/features/` batch D (`software`, `reviews`, `fleet`, `guidance`, `portal`, `preferences`, `decisions`, `triage`, `home`, `glossary`, `daily-review`, `agents`) | `pnpm test:web --maxWorkers=1 --testTimeout=15000 ...` | 46 of 46 test files passed (413 of 413 tests) | observed |
| Changed `src/app/` routes & shell tests | `pnpm test:web --maxWorkers=1 --testTimeout=15000 <69 changed src/app test files>` plus re-run of fixed tests and changed shell tests | 68 of 69 `src/app/` test files passed plus all changed `src/components/shell` tests (8 of 8 files, 48 tests in final pass). 1 pre-existing mock failure in `src/app/(app)/projects/[projectId]/docs/[...key]/page.test.tsx` (`projects.knowledge.glossaryTerms` not mocked) | observed |
| Lint | `pnpm exec eslint` across all changed `.ts`/`.tsx` files (full scan + post-fix re-run on `src/design-system`, `src/components/patterns`, `src/app/(app)/design`, `src/app/layout.tsx`, and all 47 updated Button-Link files) | 0 new lint errors in any copied, relocated, gallery, or newly edited code. Pre-existing errors remain in files where Phase 2 only swapped imports (`issue-header.tsx`, `projects/[projectId]/issues/page.tsx`, `linear-api-import-form.tsx`, `notification-preferences.tsx`, `subscribe-button.tsx`, `goal-detail.tsx`, `project-runs-view.tsx`, `shortcuts-host.tsx`). Full repo `pnpm lint` was not run | observed (scoped) |
| Tailwind CSS compile | `@tailwindcss/postcss` on `src/app/globals.css` | Compiles cleanly (432,874 bytes); generates `.projects-status-pill`, `.ds-segmented`, `.ds-status` | observed |
| Typecheck | `pnpm typecheck` and `node scripts/heavy.mjs check projects:tsc -- pnpm exec tsc --noEmit` | Could not complete on this host: `pnpm check:database` fails first on 11 pre-existing schema violations (`AgentLimitReading*`, `IssueClaim`, `Machine.visibility`); `pnpm typecheck` queued on `heavy.mjs` (`216 MB available, 2964 MB required`); `tsc --noEmit` via `heavy.mjs` exited with code 75 (`Operation lease or daemon connection lost`, SIGKILL under host memory pressure) | could-not-run-here |
| Docs check | `projects_workflow` `docs.check` | Refused by 876 Projects MCP (`project is outside the authorized scope` for `PROJ`; omits default `PROJECTS_PROJECT_ID`). Phase 8 covers documentation | not-run (876 MCP refusal) |

## Deviations

- Two Console modules were intentionally omitted because they depend on `@876/data-protection` and Console's `@/lib/data-protection/copy`, which do not exist in Projects: `primitives/data-level-badge.tsx` and `overlays/step-up-dialog.tsx`.
- `primitives/projects-primitives.css` was deleted in this phase rather than waiting for Phase 3 so the Brief 02 no-old-imports check returns zero matches; its single remaining rule (`.projects-status-pill` for `data/status-dot.tsx`) moved to `data/projects-table.css`, which Phase 3 deletes alongside `status-dot.tsx`.
- Console's `data/segmented-control.tsx` was left for Phase 3 (`data/` is out of scope except the `surfaces`/`projects-card` equivalents); the 4 URL-driven callers of `projects-segmented-control` moved to `src/components/patterns/segmented-links.tsx` using Console's `.ds-segmented` / `.ds-segment` classes.
- Continuation note: an earlier attempt copied the modules, migrated importers and deleted the wrappers before ending prior to verification; this continuation completed the remaining CSS cleanup, root `Toaster` swap, `/design` gallery, Button-Link accessibility/role fix across 47 files, test and lint fixes, verification, and this report.

## Known limitations

- `tsc --noEmit` could not complete on this host due to host memory/swap pressure and the `heavy.mjs` memory floor; `pnpm check:database` also fails on 11 pre-existing schema violations.
- Three pre-existing unrelated test failures remain outside Phase 2's changes: `src/features/projects/status-badges.test.tsx` (reads deleted `projects.css` from Phase 1), `src/features/collaboration/components/post-body.test.tsx` (incomplete `@/lib/client/collaboration` mock), and `src/app/(app)/projects/[projectId]/docs/[...key]/page.test.tsx` (missing `projects.knowledge` mock).
- `eslint.config.mjs` still lists the 4 deleted `projects-{sheet,dialog,popover,menu}` paths in its legacy override list (left untouched as outside scope).

## Follow-up actions

- Run `pnpm typecheck` (or `tsc --noEmit`) on a host with >= 3 GB available memory once `check:database` baseline is updated, and run `pnpm lint` across the full repo before merging.
- In Phase 3, delete `src/design-system/data/status-dot.tsx`, `src/design-system/data/projects-table.css` (including the moved `.projects-status-pill` rule), and `src/design-system/layout/projects-layout.css`, and copy `data/segmented-control.tsx`.
- In Phase 8, publish 876 Projects documentation for the new `src/design-system/` modules and resolve `docs.check`.
- Clean up the 4 deleted `design-system/*/projects-*` paths in `eslint.config.mjs`.
