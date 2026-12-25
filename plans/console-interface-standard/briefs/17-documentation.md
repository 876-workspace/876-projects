# Guides for lists, saved views and the interface standard

Issue: PROJ-1304 · Plan: Console interface standard in Projects, Phase 17 · Report: `reports/17-documentation.md`

## Objective

People can use saved views, and developers can add a list, from the published pages.

## Requirements

Requires the merge to `main`. Read the merged code before writing. Publish to the Projects project with the `docs.write` workflow. Add no `docs/` folder.

| Page | For | Content |
| --- | --- | --- |
| Lists and saved views | People who use Projects | Views, filters, saving, sharing, defaults, pinned views, table settings, phone use |
| Add a list page | Developers | The files from Phase 6, resource definition, API helper, columns, phone row, states and the check script |
| List view API | API users | Endpoints, parameters, errors, conflict handling, examples run against a local server |
| Colours and components | Developers | Tokens, where they come from, how to sync with Console |

- Correct the published pages that describe status filters, the grid layout, `f` and `status` parameters, or Home widgets. Find them with `projects_context` and the paths this plan changed.
- Examples use invented names.
- Short sentences, plain words, one task per section.

## Verification

- Follow "Add a list page" in a scratch branch and confirm the steps work
- Every link opens
- `docs.check` for the changed paths
