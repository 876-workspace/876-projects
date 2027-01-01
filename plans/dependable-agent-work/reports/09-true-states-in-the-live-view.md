# True states in the live view

## Summary

All six faults of the Brief were confirmed in the code and repaired. Nothing is committed.

## Causes and changes

| Issue | Cause | Change |
| --- | --- | --- |
| PROJ-1550 | `endedStatus` returned Done for a final report before it looked at a `failed` outcome | Done from a report only when the outcome is not `failed`; `WorkerRow` keeps the Review button on a failed row with a report |
| PROJ-1599 | `PhaseTimeline` folded every completed step before the first open one | New item property `keepVisible`; `plan-map.tsx` sets it for a step with an agent in view or a pending access request |
| PROJ-1600 | `foldAgents` pulled only finished parents back into view | It pulls any finished or quiet parent of a row in view |
| PROJ-1598 | `done-no-report` was always grouped under done | `groupOf` counts the Stopped form as needing attention; kind, icon and words are unchanged |
| PROJ-1597 | The button was 20px high | An invisible overlay makes the target 44px; layout, text and focus outline are unchanged |
| PROJ-1601 | `!execution.live` after the line that returns for it | Removed |

`isFoldable` is deleted: after the two state repairs every row of the done group folds.

## Own decisions

- A completed step also stays in view when it holds a finished or quiet parent of an agent in view, and
  when it needs you (a pending access request). The first follows design point 4.
- A queued agent counts as waiting, so its step stays in view.
- The 44px target is an overlay, not `min-h-11`, so that the look stays.

## Checks

- New tests on the old code: 6 failed in `execution-list.test.tsx`, 1 in `plan-map.test.tsx`.
- `vitest run src/features/agents`: 35 files, 406 tests passed.
- `phase-timeline.test.tsx`: 2 tests passed.
- ESLint on the six changed files: no output.
- `pnpm generate`, then `tsc --noEmit` of the web app with `--max-old-space-size=4096`: exit 0. With the
  default heap `tsc` ran out of memory on this machine.

## Not run

- No dev server, browser or pictures; the 44px target was not measured in a browser (jsdom has no
  layout).
- No merge trial with the branch of phase 2. Its hunks in `row-status.ts` are next to, not on, the
  changed lines.

## Known limitations

- In the plan map, agents stand on their steps or below the plan, so a parent and its child can be in
  different places. "Right before the child" holds in the agent list and the run timeline.
