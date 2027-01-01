# Console look changes after 25 December

Project: PROJ
Issue: PROJ-1741
Goal: Invoice and Console interface standard in Projects

## Summary

Projects copied Console's look from 876-workspace/876 commit `d270cc5ed` (PROJ-1294, done). Console changed its look after that, most of all on 27 December: the sidebar is flat, tables and footer share one edge, and records have new sections. Projects takes these changes.

Claude Duet writes all phases. The order, the branches and the rules are in `plans/steady-live-view/guidance`.

## What changed in Console

| Console commit | What | Phase |
| --- | --- | --- |
| `0cd7808a8a` | Flat sidebar, soft tile for the open page in dark, account card, collapsed tiles, 24 px titles | 1, 2 |
| `51f4941885` | Table, title and footer on one edge, flat footer at the bottom, 48 px record pictures | 2 |
| `cb6e4d72b3`, `fec1eec1b5` | Record details as sections with a one-line summary; the open one has a tint | 3 |
| `5866f80698` | A header action that opens a menu, such as New | 3 |
| `2b38960ca2` | New and edit forms in a record keep its header and tabs, and ask before changes are lost | 3 |
| `3ae222f482` | A date typed in part stays visible; the chosen segment stands out in dark | 4 |
| `09f65a2b3d` | The account menu takes taps inside More on a phone | 4 |

Not taken: screens that only Console or Invoice has, the widget dock, and the Look panel for staff. Projects has personal themes.

## Decisions

- [Source and copying rules](decisions/D01-source-and-copying-rules.md)
- [The sidebar without a card](decisions/D02-the-sidebar-without-a-card.md)

## Phases

| Phase | Name | Issues | Brief | Size | Needs |
| --- | --- | --- | --- | --- | --- |
| 1 | Flat sidebar | PROJ-1742 | briefs/01-flat-sidebar.md | Small | |
| 2 | List tables, titles and footer | PROJ-1743 | briefs/02-list-tables-titles-and-footer.md | Medium | 1 |
| 3 | Record pages and forms | PROJ-1744 | briefs/03-record-pages-and-forms.md | Large | 2 |
| 4 | Small controls | PROJ-1745 | briefs/04-small-controls.md | Small | 1 |
| 5 | Comparison with Console | PROJ-1741 | briefs/05-comparison-with-console.md | Medium | 1 to 4 |

## Out of scope

- The phone shell, which keeps its dock and sheets.
- The cards of running agents, which the owner designs in `plans/steady-live-view`.

## Verification

Pictures of the same kind of page in Projects before and after, at 390, 1024 and 1440 pixels, in light and dark, with the sidebar open and collapsed.
