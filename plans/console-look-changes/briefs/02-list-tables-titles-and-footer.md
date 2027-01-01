# List tables, titles and footer

## Objective

On every list page the title, the table and the footer share their left and right edges, and the footer is a flat bar on the bottom of the window.

## Scope

- `src/design-system/layout/list-footer.tsx`, `list-detail-shell.tsx`
- `src/design-system/theme/components.css`, `tokens.css`
- List pages that set their own insets

## Current code

`ListFooter` is a rounded card that floats 12 px over the window edge. `--console-text-title` is 30 and 32 px. The table is inset from the title.

## Target design

1. Tokens on desktop: title 24 px with tracking -0.025em, record picture 48 px (`--console-record-media`), right page inset 16 px, the same as the left. Phones keep their title. `--projects-font-scale` still scales the title.
2. The table of a list page is a panel with radius `--console-radius-panel`, hidden overflow and no shadow. Its first and last cells have the padding `--console-card-pad`, and the dividers run over the full width.
3. The footer sticks to the bottom edge: padding `10px var(--console-card-pad)`, a 1 px top border, fill `--console-raised`, no radius, gap or shadow. The page column has no padding under it. On a short list it still sits at the bottom of the window.
4. A list beside an open record, tables on record pages, phones and print keep a plain footer that follows the rows.
5. Go through every list: Issues, Projects, Goals, Initiatives, Runs, Cycles, Triage, Review, Inbox, Time, Customers, Settings. Remove page styles that fought the old footer.

## Tests to write

- In a browser at 1280 pixels, for Issues and two others: title, table and footer have the same left and right edge, and the footer ends at the window edge, with 3 and with 50 rows.

## Checks

Typecheck, ESLint on the changed files, and the tests of the changed folders. Pictures as the plan's Verification says. Write real results in the report.
