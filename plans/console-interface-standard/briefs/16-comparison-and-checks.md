# Side-by-side comparison with Console and list checks

Issue: PROJ-1303 · Plan: Console interface standard in Projects, Phase 16 · Report: `reports/16-comparison-and-checks.md`

## Objective

Show that Projects matches Console, fix what does not, and stop the old patterns from returning.

## Requirements

Requires every phase from 1 to 15.

1. **Comparison.** Capture Console and Projects in the same browser at 1440×900, 1024×768 and 390×844, light and dark: list at rest, view menu, filter panel, changed view, table settings, column menu, selected rows, empty, no results, error, loading, record page, create form, More sheet. Put the pairs in `reports/16-screens/` and list each difference as fixed, intended (with its Decision) or left (with an Issue draft).
2. **Every list.** Walk through every list route. A table in the report has one row for each: heading, saved views, filter, sort, paging, table settings, phone row, empty state, and the default view's conditions. There are no blank cells; "none, because…" is a valid entry.
3. **Checks.** Add `scripts/check-list-pages.mjs` and wire it into the existing lint step. It fails on: a `<table` outside the folders D07 allows; `.filter(` or `.sort(` applied to a paged list result in a page or list data file; a `status` or `f` list parameter; a raw colour outside `theme/`; a list route without a resource definition or a listed exception. Give it a test with one good and one bad fixture for each rule.
4. **Journeys** in `tests/ui/projects/views.spec.ts`: save and share a view as one person and open it as another; a conflict between two tabs; a default view on a second device; a stale default; keyboard only.
5. **Accessibility.** Run `tests/ui/support/accessibility.ts` on the lists, menus and panels. Fix every serious finding.
6. **Speed.** Compare first load of Issues, Projects and Runs with the integration branch's starting point: requests, bytes of script and time. Use the measurements in `instant-app-loading`. A rise of more than 10% needs a fix or a stated reason.
7. **Glossary.** Add view, standard view, saved view, condition, field and layout to `GLOSSARY.md`, as 876 uses them.

A cloud agent does items 2 to 7, and item 1 for the gallery pages of both apps. The orchestrator captures the signed-in pages.

## Verification

- All web and API tests once, all typechecks, ESLint, the new check and the browser specs
- The filled-in list table
