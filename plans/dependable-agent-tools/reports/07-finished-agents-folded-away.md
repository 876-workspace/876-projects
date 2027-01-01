# Finished agents folded away

Result: completed, without pictures. Issue: PROJ-1547.

## Summary

The live view shows the agents that run, wait or need attention. Finished agents and earlier attempts sit behind one line, such as "18 finished · 2 earlier attempts", that opens in place. This holds for the agents under an orchestrator, the run timeline, and the plan map.

## Cause

The Brief is right about the run timeline and the plan map: both listed every finished agent. The list of agents had changed since: it already hid finished agents behind "Show 18 ended", a second button beside the line of `EarlierAgents`. So there the defect was two lines instead of one.

## Changes

In `src/features/agents/presence`:

- `execution-list.tsx`: `foldAgents` decides which rows stay in view. `AgentFold` draws those rows and the one line, and moves focus to the line when the focused agent finishes. The list, the timeline and the plan map use both. `EndedRows`, `splitEnded`, `endedToggleLabel` and `EarlierAgents` are gone.
- `row-status.ts`: `isFoldable` and `foldedLabel`.
- `plan-map.tsx`: finished agents of a step go behind a line on that step. Finished agents on no step and all earlier attempts go behind the line under the plan.

Outside the Scope: `live-scope-card.tsx` no longer draws the second line. It also holds whether the line is open, because the card swaps the list for the timeline or the plan map while the page is open. Tests changed in `retry-launch.test.tsx`, `live-scope-card.test.tsx` and `agents-page.test.tsx`.

## Decisions made

- The line applies inside every step of the plan map, also when all its agents are done. The step itself (title, mark and duration) stays as it was.
- Earlier attempts of an agent on a step stay in the line under the plan, where they were.
- A finished agent stays in view for any child in view, so also for one that waits or needs attention. It stands right before that child.
- An agent that stopped without a report stays in view, and so does a failed one that filed a final report. The header still counts both as done, so "3 done" can stand above "1 finished".
- An agent that completed its work without a report is folded. Its row reads "Done" and asks for nothing.
- With only finished agents, the heading "Agents · 18 done" stays above the line, because its counts may not change.
- Failed launches keep their own row above the line, as before.
- Queued agents now show in the plan map. The replaced line left them out, and the design asks for waiting agents above the line.
- Rows behind the line are indented from that list alone, so an earlier attempt moves 12 px to the left and lines up with the finished rows.

## Checks

| Check                                                                 | Result                                                                                                                                                                              |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vitest run src/features/agents`                                      | 396 of 396 passed, 35 files                                                                                                                                                         |
| The four changed test files with new cases, on the old code           | 24 of 88 failed, among them the cases of the Brief                                                                                                                                  |
| `pnpm exec tsc --noEmit`                                              | exit 0                                                                                                                                                                              |
| `eslint` on `src/features/agents/presence` and `agents-page.test.tsx` | exit 0                                                                                                                                                                              |
| `prettier --check` on changed files                                   | `execution-list.test.tsx` and `live-scope-card.test.tsx` were unformatted before and were left so                                                                                   |
| Other web tests (`vitest run --exclude 'src/features/agents/**'`)     | 4,554 of 4,554 passed, 847 files                                                                                                                                                    |
| CI job `verify`                                                       | failed at `check:database`: `ReminderOffset.retryAt` in `calendar.prisma` lacks `@db.Timestamptz(3)`. The schema comes from the base branch. The later steps of the job did not run |
| CI jobs `metadata` and `attribution`                                  | passed                                                                                                                                                                              |

On the old code the failed worker itself was visible already; its case fails there only on the name of the line.

Screens that use these components, checked by following the imports:

- Agents page (`agents-page.tsx`), the agents on Home (`home-dashboard.tsx`) and the sessions of a Run (`agent-sessions-data.tsx`) draw the same card, so all three get the line.
- The card of a handoff (`handoff-card.tsx`), the crew strip (`agent-crew.tsx`) and the badge of a plan phase (`session-badge.ts`) use other exports of these files. None of those changed.

## Not run

- Pictures at 360 and 1280 px: no browser was available to a script here. The owner has not seen the new look yet.
- Database tests: this phase touches no API or data.

## Known limitations

- The line on a step follows the line under the plan until someone uses it. After that it opens and closes on its own.
- A completed step that folds into "1 earlier step" still hides its failed agents. See the findings.
