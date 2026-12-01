# Console theme and tokens report

## Summary

Projects' theme layer is now Console's, file for file. The token namespace is `--console-*`, the Tailwind map, recipes, bridge, phone and sidebar files are copies, and `theme/projects.css` and `theme/lists.css` are gone. Projects-only rules moved to three stylesheets next to the components that use them. A theme-only `/design` page exists. Typecheck could not be run to a result, and the screenshots were not taken; both are listed below.

## Changes

- Copied from Console `theme/`: `tokens.css`, `tokens.json`, `theme.css`, `components.css`, `bridge.css`, `phone.css`, `sidebar.css`, `theme-tokens.test.ts`, `no-raw-colours.test.ts`. Copied `primitives/tone.ts`.
- `no-raw-colours.test.ts` keeps three Projects adaptations: the wider `dark:` pattern, the `components/ui/logos/` exclusion and an empty allow-list.
- Split the old `projects.css` and `lists.css`. Rules for `.ds-*` classes that Console's `components.css` already covers (tones, hatch, meter, insight, `ds-card`, `ds-table`, `ds-mrow`, `ds-status`, `ds-search`) were dropped. The `projects-*` rules moved to `design-system/layout/projects-layout.css` (shell, page header, sidebar, tabs, toolbar, focus ring, reduced motion), `design-system/primitives/projects-primitives.css` (cards, section headers, chips, segmented control, status pill) and `design-system/data/projects-table.css` (tables, cells, list surface, phone rows). Phases 2 and 3 delete them as the components are replaced.
- `src/app/globals.css` imports the Console files in Console's order, then the three Projects stylesheets. The old body-level shared-token block and `.tab-bar` rules are gone because `bridge.css` replaces them. The floating add button geometry stays as `--projects-mobile-*`, now placed above Console's dock tokens.
- Renamed every `--projects-*` custom property to `--console-*` (58 files). Projects-only names were mapped to Console tokens: `canvas` and `shell` to `frame`, `surface` to `raised`, `surface-subtle` to `secondary`, `sunken` to `track`, `fg-subtle` to `fg-muted`, `card-padding` to `card-pad`, `control-height` to `control`, `radius-tile` to `radius-row`, `exhibit-1..6` to the tones blue, violet, teal, green, amber and pink, `phone-dock-*` to `dock-*`.
- Renamed removed utility classes (167 files): `bg-canvas` to `bg-frame`, `bg-surface` to `bg-raised`, `bg-surface-2` to `bg-filled`, `bg-sunken` to `bg-track`, `text-fg-subtle` to `text-fg-muted`, `bg-overlay` to `bg-scrim`, `text-primary-fg` to `text-action-fg`, `shadow-card` to `shadow-raised`, `rounded-tile` to `rounded-row`, `text-tiny` and the undefined `text-micro` to `text-caption`.
- `src/components/shell/phone.css` lost its duplicated token block; it reads Console's phone and dock tokens.
- `src/app/layout.tsx` loads Inter as `--font-inter`, which Console's `--console-font-sans` reads. Geist Sans is no longer loaded.
- Replaced raw palette colours and `dark:` overrides in `features/customers` and `features/delivery-library` with tone utilities (`bg-warn-soft text-warn-fg`, `bg-good-soft text-good-fg`, `bg-data-soft text-data-fg`). The no-raw-colours test failed on these files before this change.
- Added `src/app/(app)/design/page.tsx`: colours, tones, type, sizes and radii, shadows, read from `tokens.json`.
- Moved `projects-frame.test.ts` to `design-system/layout/projects-layout.test.ts` and updated it. Deleted `exhibit-palette.test.ts`, because the `--projects-exhibit-*` tokens it checked no longer exist.
- `src/lib/utils.ts`: removed `text-tiny` from the `cn()` font-size group; `text-caption` is already there.

## Changed files

About 230 files. The renames touch most of `src/features`, `src/app` and `src/components/ui/components`. The structural changes are the ones listed above.

## Verification

| Check            | Command                                                        | Result                                                                                                                                                                                                                                                                   | Observed            |
| ---------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| Token parity     | `pnpm test:web src/design-system/theme`                        | `theme-tokens.test.ts` and `no-raw-colours.test.ts` pass                                                                                                                                                                                                                 | observed            |
| Scoped web tests | `pnpm test:web src/design-system src/components/shell src/lib` | 701 of 707 passed. Six fail, none in files this phase changed beyond class renames: `nav-config.test.ts` (3, no guard for `/x/delivery-library`), `app-access.test.ts` (1), `credential.test.ts` (1), `catalog.test.ts` (1, `customers` and `delivery-library` modules). | observed            |
| Tailwind compile | postcss with `@tailwindcss/postcss` on `src/app/globals.css`   | compiles; `bg-raised`, `bg-filled`, `bg-track`, `text-action-fg`, `rounded-row`, `shadow-raised` are generated                                                                                                                                                           | observed            |
| Lint             | `eslint` on the 223 changed `.ts` and `.tsx` files             | 7 errors, 11 warnings, all in files where this phase only renamed classes: restricted `@/components/ui/components/*` imports and a run-outcome rule. The new design page, layout, tests and `utils.ts` are clean.                                                        | observed            |
| Typecheck        | `pnpm typecheck`                                               | stops at `check:database` (11 schema violations, unrelated). `tsc --noEmit` through `heavy.mjs` was killed with SIGKILL (host memory).                                                                                                                                   | not run to a result |
| Screenshots      | Playwright, light and dark, home, Issues, one Run              | no app instance with authentication was available on this host                                                                                                                                                                                                           | not run             |

## Deviations

- Brief item 2: `primitives/tones.test.tsx` was not copied. Console's version imports `badge`, `filter-chip` and `org-avatar`, which arrive in Phase 2. Projects' test still passes. `tone.ts` only differs in one comment and was copied.
- Brief item 3: `projects-*` rules are kept (moved), not folded into nothing, because the Projects components still use those classes.
- Brief item 7: no screenshots, see Verification.
- Desktop tokens switch at 48rem, as in Console. `projects-layout.css`, `phone.css` and the Tailwind `sm:` utilities still switch at 40rem, so between 40rem and 48rem the layout is desktop while tokens are phone values. Phase 3 moves the layout to 48rem.
- Inter replaces Geist Sans as the text font, as Console's tokens require.
- No module was copied in from Console; Projects already had the equivalents.

## Known limitations

- The `--projects-hatch-c` property in `hatch-bar.tsx` became `--console-hatch-c`. Console's `.ds-hatch` reads `--hatch-color`, so the HatchBar keeps its own inline use until Phase 2.
- The pre-existing test failures and lint errors above remain.

## Follow-up actions

- Run `pnpm typecheck:all` once the `check:database` baseline is updated, or on a larger host.
- Take the before and after screenshots on a host with a signed-in session.
- Phase 3: move the shell breakpoint to 48rem and delete the three `projects-*.css` files as components are replaced.
