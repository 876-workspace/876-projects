# Recently completed section on the home page

## Summary
The home page "Recently completed" list was fed by the latest 8 final execution reports, so each cancelled-before-start worker showed as a synthetic recovery report marked failed, and an out-of-memory kill showed the recovery report with 0 changed paths. The list now reads finished executions, not reports. It shows one row per piece of work with Issue key, Brief or session title, outcome, worker, changed paths and age. Workers cancelled before they started are collapsed into one "N cancelled before start" line.

## Changes
- Contract (`sdk/src/home-dashboard.ts`): `recentReports` is replaced by `recentWork { items, cancelledBeforeStart }`. Each item has outcome `completed | partial | failed | cancelled | killed`, `outcomeDetail` (`memory`), worker, `ownReport`, `changedPaths` (first 5) and `changedPathCount`. No compatibility alias was kept.
- Data (`delivery.report-repository.ts`, `delivery.report-service.ts`): `listRecentFinishedExecutions`, `listExecutionDiffPaths` and `listRecentFinishedWork` read ended executions with their final or partial reports and the paths of their recorded `execution-diff` change.
- Mapping (`home-dashboard.recent-work.ts`, new, pure): a cancel before start is counted and hidden; a cancel after start is `cancelled`, never failed; a memory end (`killed` status or an oom termination reason) is `killed` with detail `memory`; the worker's own (non-recovery) report is preferred over the synthetic one; a retry on the same Brief replaces the earlier attempt; the title is the Brief title, then the session title, then the own report title, then "Untitled work".
- Service (`home-dashboard.service.ts`): uses the new read (window of 40 executions, 6 rows shown).
- UI (`src/features/home/home-dashboard.tsx`, `home-data.tsx`): `RecentReports` is replaced by `RecentWork`, built from the existing design-system parts (`StatusDot`, `ProjectsCard`, and the others). Rows link to the report, or to the session when none was filed.

## Changed files
- sdk/src/home-dashboard.ts
- sdk/src/resources/home-dashboard.test.ts
- apps/api/src/modules/delivery/delivery.report-repository.ts
- apps/api/src/modules/delivery/delivery.report-service.ts
- apps/api/src/modules/home-dashboard/home-dashboard.recent-work.ts (new)
- apps/api/src/modules/home-dashboard/home-dashboard.recent-work.test.ts (new)
- apps/api/src/modules/home-dashboard/home-dashboard.service.ts
- apps/api/src/modules/home-dashboard/home-dashboard.service.test.ts
- src/features/home/home-dashboard.tsx
- src/features/home/home-dashboard.test.tsx
- src/app/(app)/_components/home-data.tsx

## Verification
| Check | Result |
| --- | --- |
| `vitest` apps/api `src/modules/home-dashboard` (6 mapper tests: cancelled-before-start, cancel after start, oom kill with own report, normal completion, retry dedupe, partial recovery; plus 2 service tests) | Passed, 8 of 8. One run hit an import timeout under memory pressure; the rerun with a longer timeout passed. |
| `vitest` src/features/home (including a new test for the list and the collapsed line) | Passed, 2 of 2 |
| `vitest` sdk `src/resources/home-dashboard.test.ts` | Passed, 2 of 2 |
| `tsc --noEmit` for apps/api | Not obtained: killed by the kernel (exit 137) three times, free memory was about 500 MB on the host |
| `tsc` for the root app | Not run, same memory limit |

## Deviations
- "Own report" means a report filed in Projects by the worker. A report the worker only wrote as a file (for example `plans/.../reports/02-....md`) is not visible to the server. For such a worker the row is still correct about outcome and real changed paths, but the summary is empty.
- Workers are counted as "killed for memory" when the execution status is `killed` or the termination reason mentions oom or memory.

## Known limitations
- The type check is unconfirmed; run `pnpm typecheck` for apps/api and the root app on a machine with free memory before merging.
- Changed paths come from the recorded `execution-diff`. If the daemon recorded none, the row shows none.
- `cancelledBeforeStart` counts only within the window of the latest 40 finished executions.
- The generated Prisma client was created in the worktree (gitignored) to run tests.
- PROJ-262 (the session attempts and steps shown wrongly) and PROJ-260 (synthetic reports filed for cancelled workers) are not fixed here; this change only stops the home page from showing their effects.
