# Phase 8: Guidance

Decisions: D06, D10, D12, D14. Text: `guidance/agent-text.md` §1, §2, §6 and §7, verbatim. Read `research/code-map.md` §20.

## Goal

The guides agents read contain the new standard. The Plan, Brief and Report templates' documentation sections ask for the page table. Guidance is released after the seed.

## Confirm first

- Where `projects/progressive-docs`, `projects/process`, the docs-loop card and the document templates are defined and seeded, and how a seeded guide is released to stable (code map §20; the memory note: syncSeed drafts non-card guides, and a release follows each seed).
- Length budgets on guides or cards, and their tests.

## Owns

The guidance seed files for those guides, `sdk/src/guidance/contracts.ts` (documentation sections of `plan`, `brief`, `brief-small`, `report-implementation`), and their tests.

## Steps

1. Install §1 "Titles and menu labels" and §2 "Writing for readers" into `projects/progressive-docs` after "What counts as a feature", and §7 "Where a page lives" as stated.
2. Install §6 "Documentation" into `projects/process`.
3. Change the documentation section of the `plan` template to the page table header from §6: Page title | Kind | Menu label | Doc set | Group | New or update. Change the Brief templates' `docs` section to "Pages you write" with the same columns.
4. Update the guidance tests' expected text. Never reword the installed text to pass a length test. Report the overflow instead.
5. Write the release step in the report: the command or tool call the orchestrator runs after the production seed (do not run it).

## Tests

Guidance contract tests and the seed tests (code map §22).

## Done when

Plan §6, Phase 8 row (the release itself happens in Phase 11).
