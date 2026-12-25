# Adaptive layer and base components at the current Console commit

Issue: PROJ-1296 · Plan: Console interface standard in Projects, Phase 2 · Report: `reports/02-adaptive-layer-sync.md`

## Objective

Bring the Console copy in Projects from `e846551a3` to `d270cc5ed`. Follow D02 and D09.

## Already done

These are on the integration branch and match Console. Keep them.

- Primary buttons readable on hover in dark mode (`theme/bridge.css`)
- Rows as rounded tiles on hover (`data/list-row.tsx`)

Everything else in this Brief is still to do. `02a-desktop-list-and-sidebar-sync.md` gives a good order for the desktop part, steps 3 to 5. Its notes on machines, worktrees and saving were for a fleet worker; ignore them.

Add the desktop sidebar to the gallery, since Phase 1 changed it and no page without sign-in shows it. Check it light and dark, expanded and collapsed.

Also check the gallery's list section: its table has no card, so the row stripes cannot be seen there. Put it on a card, as real lists are.

## Requirements

Requires Phase 1.

### 1. Work from the difference

```
git -C "$CONSOLE_REPO" diff e846551a3 d270cc5ed -- apps/console/src/design-system packages/ui/src/phone-list packages/ui/src/tab-bar
```

Apply each change to the matching Projects file, with the import table in D02. Skip `theme/looks.css` (D01), `views/` (Phase 4), `primitives/data-level-badge.tsx`, `overlays/step-up-dialog.tsx` and test-only changes. For every other file, the report says applied, already present, or left out with the reason.

### 2. Changes that must be visible afterwards

| Change | Console source | In Projects |
| --- | --- | --- |
| List footer pinned to the bottom | `design-system/layout/list-footer.tsx`, `data/data-table-pagination.tsx`, `layout/page.tsx`, `layout/list-detail-shell.tsx`, the `:has([data-slot='list-footer'])` rule in `components.css` | From 768px up, the count, rows per page and paging float 12px above the window edge |
| Rows as rounded tiles on hover | `data/list-row.tsx` | Same |
| Search row in the list header | `adaptive/resource-list/resource-list.tsx` (`ResourceList.Search`), `components/patterns/query-search-bar.tsx`, `forms/inline-search-input.tsx` | `/` focuses it, Escape clears it |
| No Filter and Display pills on phones | Removal of `list-pills.tsx` and `display-sheet.tsx` | Delete both. Keep `held-rows.ts` |
| One More sheet as grouped lists | `adaptive/shell/more-navigation.tsx`, `navigation/grouped-list.tsx` | Same, with Projects destinations |
| Sidebar resize and hidden scrollbar | `components/shell/sidebar-resize.tsx`, `.ds-sidebar-resize`, `.ds-sidebar-scroll` | Same. The width is remembered per browser |
| Phone chip row in the page header | `adaptive/page-header/section-row-slot.tsx` | Same |
| Dock returns after rotating | `adaptive/shell/phone-dock.tsx` | Same |
| Primary buttons readable on hover in dark mode | commit `3b2c45a14` | Same |

### 3. Keep

- `calc(… * var(--projects-font-scale, 1))` on text tokens
- `--console-safe-top`, `--console-safe-top-extra`, the dock's safe-area rules and `--console-header-float-reserve*`
- `adaptive/pwa/` recovery files that only Projects has
- `getRowHref`, the phone row rules and footer metrics in the Projects `data-table.tsx`. Phase 5 rebuilds that file; here take only the padding and pagination changes

### 4. Record

Update the commit, the copied-file table and the differences in `SOURCE.md`. Update the lists, shell and records sections of `src/app/dev/adaptive/`.

## Out of scope

Saved views, table controls, page contents, the loading ring (Phase 14).

## Verification

- Tests beside the changed files; typecheck; ESLint
- `tests/ui/projects/adaptive/lists.spec.ts`, `shell.spec.ts` and `pages.spec.ts`
- A short list and a long list at 1440px: the footer stays at the bottom in both
- Screenshots of the gallery's lists, shell and records sections
