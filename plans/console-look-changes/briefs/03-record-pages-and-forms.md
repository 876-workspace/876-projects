# Record pages and forms

## Objective

Records open with a summary that can be scanned, offer New in one place, and keep their header while something is edited.

## Scope

- `src/design-system/data/accordion.tsx`, `src/design-system/adaptive/actions`, `src/design-system/adaptive/page-header`, `theme/components.css`
- The record pages of Issue, Project, Goal, Initiative, Run and Customer, and their forms

## Current code

Record pages got their anatomy with PROJ-865. They have no sections with a summary, no action with a menu, and a form inside a record replaces its header.

## Target design

1. A section is a tile with an icon, a title and a one-line summary of what is inside, such as "3 open, 1 overdue". Closed: plain. Open: a tinted header, a solid icon and an outline of the same colour. The colour belongs to the kind of section, the same on every record. At most one row of key figures stands above, in the same colours. Use it where a page has four or more groups of details; leave short pages as they are.
2. An action of a page header may have rows (`items`), for one New button with several things to add. On a phone the rows join the action list, and the main button stays.
3. New and edit forms inside a record keep its header and tabs from 768 pixels, stand on the page without a card, and ask before unsaved changes are lost, also at a click on a tab or Back.
4. Which section is open is kept while the person moves between records of one kind.

## Tests to write

- A form with changes asks at a click on a tab and at Back, and does not ask after saving.
- The rows of an action are in the action list on a phone, each with its rights.

## Checks

Typecheck, ESLint on the changed files, and the tests of the changed folders. Pictures as the plan's Verification says. Write real results in the report.
