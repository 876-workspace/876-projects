# True states in the live view

Issues: PROJ-1550, PROJ-1599, PROJ-1600, PROJ-1598, PROJ-1597, PROJ-1601. Report: `reports/09-true-states-in-the-live-view.md`.

## Objective

The live view never hides an agent that needs a person, and never calls failed work done.

## Scope

- `src/features/agents/presence`: `row-status.ts`, `execution-list.tsx`, `plan-map.tsx`
- `src/design-system/data/phase-timeline.tsx`

## Faults to repair

| Issue | Fault | Where | What is wrong | Wanted |
| --- | --- | --- | --- | --- |
| PROJ-1550 | Failed agents with a final report shown as done | `row-status.ts`, `endedStatus` | It returns Done for a final report before it looks at the outcome. | Stopped, with the reason, in the group that needs attention. |
| PROJ-1599 | Failed agents hidden with a completed step | `src/design-system/data/phase-timeline.tsx:161`, used by `plan-map.tsx` | Completed steps before the first open one fold with everything on them. | The step stays in view while an agent on it runs or needs attention. |
| PROJ-1600 | Running agent shown without its canceled parent | `row-status.ts`, `GROUP`, and `execution-list.tsx` | Only finished parents stay in view for a child. | The parent stays in view before its child. |
| PROJ-1598 | Stopped agents without a report counted as done | `row-status.ts`, `GROUP`, `done-no-report` | Its row reads Stopped, and the header counts it under done. | It counts as needing attention. |
| PROJ-1597 | Button for earlier steps too small on a phone | `src/design-system/data/phase-timeline.tsx:188` | The other buttons of the live view are 44 pixels high. | A target of 44 pixels, with the same look. |
| PROJ-1601 | Test that can never be true in the row status | `row-status.ts:224` | `stale` asks for `!execution.live` after the line that returns in that case. | The test is gone. |

Confirm each one in the code first. Where an entry is not true any more, write that in the report and change nothing for it.

## Current code

- `endedStatus` handles the reasons of `ATTENTION_REASONS` first, then canceled and never started, then returns Done for any final report, and only then looks at `outcome === 'failed'`.
- `foldAgents` in `execution-list.tsx`, from the plan `dependable-agent-tools`, decides which rows stay in view.
- `PhaseTimeline` folds the completed steps before the first open one. Other pages use it too.

## Target design

1. A final report means done only when the outcome is not `failed`. A failed agent shows Stopped with its reason, in the group that needs attention, and its report stays reachable from the row.
2. A `done-no-report` row that reads Stopped counts as needing attention. An agent that completed without a report stays under done, as its row says Done.
3. `PhaseTimeline` gets a property on each item that keeps it out of the fold. `plan-map.tsx` sets it for a step with an agent that runs, waits or needs attention. Other users of the timeline look as before.
4. `foldAgents` keeps any parent in view that has a child in view, whatever its own state.
5. The button for earlier steps has a target of 44 pixels. Its look stays.
6. The test that can never be true goes.
7. Header, row and fold always agree: the counts come from the same groups as the rows.

## Tests to write

| Case | Expected |
| --- | --- |
| Outcome failed with a final report, reason `oom`, `max-runtime` and none | Stopped, needs attention, report reachable |
| Outcome completed with a final report | Done |
| A completed step with a crashed agent, before an open step | In view |
| A completed step with only finished agents | Folded |
| A canceled parent with a running child | The parent stands right before the child |
| Counts in the header for each case above | Equal to the rows |

## Constraints

This phase repairs states. It changes no design.

## Acceptance criteria

- [ ] No new color, font size, spacing or icon. Only existing states and words are used.
- [ ] Every row can be reached with the keyboard.
- [ ] Each fault of the table is repaired, or the report says why not.

## Verification

`vitest run src/features/agents` and the tests of `phase-timeline`, and the typecheck and ESLint of the web app. The orchestrator takes the pictures at 360 and 1280 pixels and shows them to the owner before the merge.

## For the one who carries this out

- Folder `/root/wt/daw-09`, and nothing outside it. The section "Our own workers" of `guidance/01-worker-rules.md` applies. Create or change nothing in 876 Projects.
- The machine has 8 GB of memory: one test file and one process at a time, and the typecheck of the web app once at the end, through `eight76 heavy --class check`. No dev server and no browser.
- Phase 2 (`origin/feature/dependable-agent-work-02-session-ends`) also changes `row-status.ts`: the outcome `cancelled` becomes `canceled`, with a new reason `taken-over`. Look at it and write the change so that both merge easily. Do not take it over.
- Last message: the changes, each check with its real result, what was not run, the states to picture and how to reach them in a fixture, and "Defects noticed".

## State on 2027-01-01, 15:35 UTC

The phase is committed on its branch (`c9adfeae4`, pull request 706). A review by another provider says it needs rework. Repair on top of that commit, in `/root/wt/daw-09`, and do not commit.

Confirm each finding in the code first.

1. `execution-list.tsx`, `foldAgents`, and `row-status.ts`, `countsSummary`: a canceled or replaced parent stands in view before its running child and is not in the header. The header reads "2 running" over three rows. Count the quiet rows that are in view as "N stopped", with the word the rows already use. Add no other word and change no look. Write a test that fails on `c9adfeae4`.
2. `row-status.ts:259`: a handed-off agent reads "Stopped" and counts as done. It is not failed work. Change nothing and name it under "Defects noticed".
3. `row-status.ts:299` and `:366`: outcome `failed` with reason `canceled`, or with end class `killed` and no reason, is quiet. Find out whether anything stores such a pair. Repair it only if something does, else say so.
4. `row-status.ts:192`: an ended row without a title is quiet, also when it failed. Find out whether such a row reaches the list after `adapter.ts`. Repair it if it does.

Add what you did to `reports/09-true-states-in-the-live-view.md`. The repository is public. A finding about security goes into your last message only.
