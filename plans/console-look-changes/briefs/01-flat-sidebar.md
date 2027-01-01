# Flat sidebar

## Objective

The sidebar sits flat at the window edge, with the rows, account and collapsed state that Console has.

## Scope

- `src/design-system/theme/sidebar.css`, `tokens.css`
- `src/components/shell/sidebar.tsx`, `sidebar-resize.tsx`, `frame-skeleton.tsx`
- `src/design-system/layout/app-shell.tsx`

## Current code

`sidebar.css` has the block "The rail is a glass card inset from the window edge": height `calc(100svh - 16px)`, margin 8 px, radius 18 px and a shadow. `frame-skeleton.tsx` copies the sizes of the sidebar by hand.

## Target design

1. Remove the card: full height, no margin, radius or shadow, one hairline (`--console-border`) on the right. Light keeps the glass fill `color-mix(in oklab, white 55%, transparent)`. Dark uses `--console-raised`.
2. Rows from `md` up:

| Part | Value |
| --- | --- |
| Row | 34 px high, radius 9 px, weight 450, letter spacing -0.005em, line height 1.5, so that g and y are not cut |
| Icon | 17 px, own colour by `:nth-of-type(6n + 1 to 6)` in place of `:nth-child`, so that it keeps its colour when the sidebar collapses |
| Hover | Text in `--console-fg`; colours change in 140 ms |
| Open page, light | Dark pill, text `--console-primary-fg`, weight 500, white icon, lit top edge `inset 0 1px 0 rgb(255 255 255 / 0.12)` and shadow `0 1px 2px rgb(0 0 0 / 0.16)` |
| Open page, dark | Fill `rgb(255 255 255 / 0.1)`, text `--console-fg`, inset hairline `rgb(255 255 255 / 0.06)` |
| Group label | 11 px, weight 500, padding `0 10px 6px` |
| Header | Top padding 16 px; the name 15 px, semibold; the collapse button without a ring, radius `--console-radius-sm` |
| Collapsed row | 38 by 38 px, radius 10 px, centred; an 18 px rule in place of a group label, none before the last group |
| Account | One compact card: 1 px border, radius 12 px, fill `--console-raised` at 60%, picture 32 px |

3. The space the page kept for the card's gap goes to the page. The loading frame has the same boxes as the sidebar, measured.
4. The timer, the usage ring and the organization switch of Projects stay and take the new row style.

## Tests to write

- The loading frame and the sidebar have the same position and size of header, first row and account, measured in a browser at both widths.

## Checks

Typecheck, ESLint on the changed files, and the tests of the changed folders. Pictures as the plan's Verification says. Write real results in the report.
