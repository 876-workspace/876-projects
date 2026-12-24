# Goal rows absorb their issues only when shown

Plan: Recently completed card that leads with the work, Phase 3b. Child of Phase 3. Found by the Phase 4 documentation writer comparing the code with D08.

## Objective

A completed goal is never missing from the card entirely: its issues are replaced by its goal row only when that goal row is among the rows the card shows.

## Scope

Edit only `apps/api/src/modules/home-dashboard/home-dashboard.closed-feed.ts`, `home-dashboard.closed-feed.test.ts` and the report file. Do not commit.

## Current code

`composeCompletedRows(closes, highlights)` first removes the closes of every completed goal in `highlights`, then calls `rollUpCompletedIssues` and `selectRows(work, highlights)`. `selectRows` keeps at most two highlights in reserved places, fills the rest of the five places with work rows, and gives spare places to further highlights only if work rows leave room.

With three or more goal or release highlights and enough other work, a goal beyond the two reserved places is dropped by `selectRows`, but its issues were already removed: the goal disappears from the card.

## Requirements

1. Absorb only goals whose row is selected. Suggested shape:
   1. `lead` = the first two highlights (newest first). Remove the closes of goals in `lead`; roll up the rest into `work`.
   2. If `work.length >= 5 - lead.length`, return `lead` plus the first `5 - lead.length` work rows, sorted newest first.
   3. Otherwise there is room: add further highlights one at a time; when an added highlight is a goal, remove its closes and roll up again. Stop when five rows are filled or highlights run out. Return the selection sorted newest first.
2. A goal not shown keeps its issue rows or rollup on the card.
3. Keep `selectRows` exported and pure if other code or tests use it; otherwise fold it into `composeCompletedRows`.
4. Tests:
   - Three completed goals and eight other work rollups: the two newest goals show; the third goal's issues show as a rollup; no goal is absent from both.
   - Three completed goals and one other work row: all three goal rows show, and none of their issues appear separately.
   - Existing absorption and reserved-place tests still pass.

## Verification

In `apps/api`: `pnpm exec vitest run src/modules/home-dashboard`. Report the command and result.

## Deliverables

The code above and `plans/recently-completed-refinement/reports/03b-goal-rows-absorb-only-when-shown.md` with Summary, Changed files and Verification.
