# Faster Issue filters

## Summary

The filters of Issue lists are complete since 2026-12-26, in the web app, the command line and the agent tools. A filter with three conditions still takes several steps, and a person sees only afterwards that it gives nothing.

This plan adds three things on the existing view system: ready-made views, a number beside each choice, and a filter that a person types. Status: planned. The owner decides when it starts.

What exists, checked in the code at `ca361bb95`:

| Part | Where |
| --- | --- |
| Fields, operators and standard views of Issues | `sdk/src/views/resources/issues.ts` |
| Dates such as `this-week`, with the operator `relative` | `sdk/src/views/dates.ts` |
| Counts for a view, and for each value of one field | `apps/api/src/platform/views/list-counts.ts`, `issue-view-reads.ts` |
| Filters of the command line and the agent tools | `sdk/src/issue-list-filters.ts` |
| Names of records that a caller may read | `apps/api/src/modules/issues/issue-filter-references.ts` |
| Filter builder and search of the web app | `src/design-system/views/filter-panel.tsx`, `record-search.tsx`, `src/components/ui/views/use-resource-view.ts` |

## Decisions

- [Fixed words instead of a language model](decisions/D01-words-instead-of-a-model.md)
- [What a match count counts](decisions/D02-meaning-of-a-match-count.md)

## Phases

| Phase | Name | Issues | Brief |
| --- | --- | --- | --- |
| 1 | Ready-made views | PROJ-1432 | briefs/01-ready-made-views.md |
| 2 | Match counts | PROJ-1433 | briefs/02-match-counts.md |
| 3 | Filters in plain words | PROJ-1434 | briefs/03-filters-in-plain-words.md |
| 4 | Guide to Issue filters | PROJ-1435 | briefs/04-filter-guide.md |

The phases can be built in any order. Phase 3 is the largest. Phase 4 comes after the release. No phase needs a migration.

## Impact

| Area | Status | What changes |
| --- | --- | --- |
| Issue lists, workspace and project | Affected | All phases |
| Other lists | Not applicable | They share the filter builder; the numbers appear only where the API counts |
| Command line and agent tools | Affected | Phases 1 and 3 |
| Saved views and links | Reused | A typed filter becomes the same filter in the address |

## Risks

- **Counting costs time.** One request counts all values of one field, and only for the open field.
- **A word is understood wrongly.** The result is always shown as conditions, and text that is not understood stays a search.
- **`feature/live-view-data` changes Home, not the lists.** Little overlap.

## Acceptance criteria

- [ ] "open bugs from last week assigned to me" sets four conditions, without a menu.
- [ ] Words that are not understood search the title, and the person sees that.
- [ ] The numbers beside the values equal the length of the list after the choice.
- [ ] A number never tells a person about Issues that they cannot read.
- [ ] Open bugs and Issues closed this week open with one click, and by name for an agent.

## Verification

- Each phase runs the test files its Brief names and the typecheck of each package it touches.
- The orchestrator checks the lists at 390 and 1440 pixels, light and dark, before the release.
