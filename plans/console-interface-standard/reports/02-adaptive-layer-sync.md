# Report: Adaptive layer and base components at the current Console commit

Phase 2. Brief: `briefs/02-adaptive-layer-sync.md`.

## Summary

The Console copy in Projects now matches `d270cc5ed` for everything this phase owns. From 768px up the list footer floats above the window edge, the sidebar can be resized and scrolls without a bar, the list header has a search row, and More is one grouped sheet that holds the account rows.

## Changes

- Applied Console's `e846551a3..d270cc5ed` difference file by file as a three-way merge onto the Projects copies.
- `ListFooter` holds the table pager; `main` shrinks its bottom padding when a footer is present.
- The sidebar has a drag handle (stored per browser as `projects.sidebar.width`).
- The Filter and Display pills and the display sheet are deleted.
- The dock comes back after rotating the screen.
- More shows Appearance, workspace switching, Install app, other apps and Sign out as rows.
- Gallery: desktop sidebar (expanded and collapsed) added to the shell section; the cycles table is on a card.

## Changed files

| File group                                                                                                                                                                        | Result                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- |
| `adaptive/{actions,environment,overlay/presentation,page-header,record-detail,resource-list,shell}`                                                                               | Applied                                |
| `data/{dashboard,data-table,data-table-pagination,masked-value}`, `forms/inline-search-input`, `layout/{app-shell,list-detail-shell,page,list-footer}`, `navigation/grouped-list` | Applied                                |
| `theme/{adaptive,components,phone,tokens}.css`                                                                                                                                    | Applied                                |
| `components/ui/{phone-list,tab-bar}`                                                                                                                                              | Applied                                |
| `data/list-row`, `theme/bridge.css`                                                                                                                                               | Already present                        |
| `data/data-table-column-header.tsx`                                                                                                                                               | Already present (header font inherits) |

Left out, with the reason:

| Console file                                                                                                                                                                                  | Reason                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `theme/looks.css`                                                                                                                                                                             | D01                                                                                    |
| `views/*`, `data/view-heading.tsx`                                                                                                                                                            | Saved views and the heading are Phase 4                                                |
| `primitives/data-level-badge.tsx`, `overlays/step-up-dialog.tsx`                                                                                                                              | Skipped by the Brief                                                                   |
| `primitives/button.tsx`, `overlays/sonner.tsx`, `layout/app-error.tsx`, `overlay/overlay-parts.tsx`, `resource-list/{list-state-view,phone-list-body}.tsx`, `collection-section/`, `pickers/` | Loading ring, saving buttons, pickers, collection sections and error copy are Phase 14 |
| `shell/{page-chrome,phone-top-bar}.tsx`                                                                                                                                                       | Only the entity marks changed; identity marks are Phase 11                             |
| `pwa/chunk-reload.ts` (deleted in Console)                                                                                                                                                    | Moved to Console's shared UI with the same behaviour; kept where it is                 |
| `primitives/org-avatar.tsx` (deleted in Console)                                                                                                                                              | The design page still uses it                                                          |
| `navigation/{destinations,destination-icon}`                                                                                                                                                  | Projects has its own destinations; the change is for Console's look switches (D01)     |
| `theme/tokens.json`                                                                                                                                                                           | Console added records for adaptive tokens that Projects' file never listed             |

## Verification

| Check                                                                                                                                                                       | Result                                                                                                   |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `npx tsc --noEmit -p .`                                                                                                                                                     | Pass                                                                                                     |
| `npx vitest run src/design-system src/components/shell src/components/ui/phone-list src/components/ui/tab-bar "src/app/(app)/settings" src/app/dev src/components/patterns` | Pass: 116 files, 655 tests                                                                               |
| `npx eslint` on changed files                                                                                                                                               | Pass: 0 errors, 4 older `window.location.assign` warnings                                                |
| `tests/ui/projects/adaptive/{lists,shell,pages}.spec.ts`                                                                                                                    | Not run: browser tests need a browser started from the command line, which this cloud session may not do |
| Short and long list at 1440px: footer at the bottom                                                                                                                         | Not run: same reason                                                                                     |
| Screenshots, light and dark, desktop and phone                                                                                                                              | Not run: same reason                                                                                     |

## Deviations

- Projects has no phone section chip row, so `section-row-slot.tsx` is copied for the page headers and no provider or row was added.
- `resource-list.test.tsx` keeps the old expected error text, because the new copy belongs to Phase 14.

## Known limitations

Nothing here was looked at in a browser.

## Follow-up actions

Run the three browser specs and take the screenshots before merging.

## Corrections after review

- Console deleted the tinted account header with its account sheet, so the sync removed `.ds-account-header`. The Settings account card in Projects still opens that sheet, and its white text had no background. The rule is back in `theme/phone.css` and listed in `SOURCE.md`.
- The gallery's sidebars were cut off below 560px, so the footer never showed. They now have the window's height.
- The changeset for Phases 1 and 2 was missing.
