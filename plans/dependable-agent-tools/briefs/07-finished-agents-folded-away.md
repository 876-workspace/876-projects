# Finished agents folded away

Issue: PROJ-1547. Report: `reports/07-finished-agents-folded-away.md`. Read D01 for the reason.

## Objective

The live view shows the agents that run or need attention. Finished ones sit behind one line that opens in place.

## Scope

- `src/features/agents/presence/execution-list.tsx`, `row-status.ts`, `plan-map.tsx`
- Their tests

## Current code

- `groupRows` (`row-status.ts:436`) sorts the agents into `live`, `queued`, `attention`, `done` and `quiet`.
- `EarlierAgents` (`execution-list.tsx:754`) folds `quiet` behind a button with `quietDisclosureLabel`, such as "2 earlier attempts". Failed starts show as one short row for each cause.
- Rows of `done` are listed in full: `execution-list.tsx:540`, the run timeline at `:870-876`, and `plan-map.tsx:49`.
- The owner may have any number of agents. With 18 finished and 2 running, 20 rows show.

## Target design

1. In the list of agents under an orchestrator and in the run timeline, rows of `done` go behind one line: "18 finished". It uses the button, `Collapse` and `Chevron` of `EarlierAgents`, not a new look.
2. There is one line, not two. When there are `quiet` rows as well, it reads "18 finished · 2 earlier attempts" and opens both, finished ones first, the newest on top.
3. The line comes after the running, waiting and attention rows. It starts closed. Once opened it stays open while the page refreshes, for as long as the page is open.
4. When nothing runs, waits or needs attention, only the line shows. It stays closed.
5. An agent that finishes while the page is open moves behind the line, and its number goes up. If keyboard focus was in that row, focus moves to the line.
6. `attention` is never folded. That holds for a failed worker, a missing report and an agent that waits for an answer.
7. A finished agent with a running child stays visible in its place, so the child keeps its parent. Look at `executionTree`.
8. The plan map shows phases, not single agents. A phase whose agents are all done stays as it is today. Change `plan-map.tsx` only if it lists the finished agents of a phase one by one; then the same line applies inside the phase.
9. The counts in the header ("2 running · 18 done") do not change.

## Tests to write

| Case | Expected |
| --- | --- |
| 2 running, 18 finished | 2 rows and the line "18 finished" |
| Open, then new data with one more finished | Still open, "19 finished" |
| Failed worker that needs a decision | Visible |
| Finished parent with a running child | Both visible |
| Only finished agents | The line alone |
| Finished and earlier attempts | One line with both numbers |

## Constraints

- Colours, spacing, type and the look of a row stay as they are.
- Follow `.agents/rules/frontend/index.md`. The line is a button with `aria-expanded`, at least 44 px high.
- If a script can render the component without signing in, add pictures at 360 and 1280 px, light and dark, to the pull request. Do not use a browser by hand.

## Acceptance criteria

- [ ] The six cases pass.
- [ ] No other screen that uses these components changes. List the ones you checked.

## Verification

The tests in `src/features/agents/presence` and `agents-page*.test.tsx`, and `pnpm exec tsc --noEmit` for the web app. The orchestrator shows pictures to the owner before the merge.
