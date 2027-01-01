# Tasks for Claude Duet

One chat starts these as separate tasks, four at a time. Each has its own branch, made from the newest `feature/live-view-and-console-look`, and its own pull request into it. Read this list again whenever a task ends: the orchestrator may add rows.

| Order | Plan | Phase | Starts after | Branch |
| --- | --- | --- | --- | --- |
| 1 | steady-live-view | 1 Redesigned cards on the newest main | Now | `feature/live-view-01-cards-on-main` |
| 2 | steady-live-view | 4 Orchestrators that keep their place | Now | `feature/live-view-04-orchestrators` |
| 3 | console-look-changes | 1 Flat sidebar | Now | `feature/console-look-01-sidebar` |
| 4 | steady-live-view | 7 True names, roles and attempts | Now | `feature/live-view-07-names-and-attempts` |
| 5 | steady-live-view | 2 Untouched tab | Phase 1 ready | `feature/live-view-02-untouched-tab` |
| 6 | console-look-changes | 2 List tables, titles and footer | Console 1 ready | `feature/console-look-02-lists` |
| 7 | steady-live-view | 3 Agents page on the live records | Phase 2 ready | `feature/live-view-03-agents-page` |
| 8 | steady-live-view | 8 To-do lists | Now | `feature/live-view-08-to-do-lists` |
| 9 | steady-live-view | 5 Handovers | Phases 1 and 4 ready | `feature/live-view-05-handovers` |
| 10 | steady-live-view | 11 Small repairs | Phase 1 ready | `feature/live-view-11-small-repairs` |
| 11 | console-look-changes | 3 Record pages and forms | Console 2 ready | `feature/console-look-03-records` |
| 12 | steady-live-view | 6 Session panel | Phase 3 ready | `feature/live-view-06-session-panel` |
| 13 | console-look-changes | 4 Small controls | Console 1 ready | `feature/console-look-04-controls` |
| 14 | steady-live-view | 10 Messages between agents | Phase 4 ready | `feature/live-view-10-messages` |
| 15 | steady-live-view | 9 Replay of a Run | Phase 5 ready | `feature/live-view-09-replay` |
| 16 | console-look-changes | 5 Comparison with Console | Console 1 to 4 ready | `feature/console-look-05-comparison` |

"Ready" means that its pull request is marked ready. If it is not merged yet, make your branch from that branch, and name the pull requests that come first at the top of yours. Never squash or rebase these branches.

If the credit of a day gets low, the order above is also the order of worth. A finished phase is worth more than two half-finished ones.

## What several tasks touch

- `agent-session.service.ts`: Phase 4 changes the start, the launch and the move to another Run. Phase 7 changes names and attempts only. Phase 9 adds its one function at the end.
- `live-record.*` and `sdk/src/types/live-records.ts`: Phase 3 adds `stalled`, Phase 5 `predecessors`, Phase 4 changes only the scope `mine`. Phase 9 reads the format.
- `delivery.prisma`: Phases 9 and 10 each add their own tables and migration. Phase 5 uses the columns that exist.
- `hook-run.ts`: Phase 8 changes the to-do part, Phase 10 the block of notices.
- `presence/live-scope-card.tsx`: Phase 1 first, then 2, 3, 5 and 10, each in its own part.
- `home-dashboard.tsx`: Phase 3 the cards, Phase 11 the project list.
- `theme/sidebar.css`, `tokens.css`, `components.css`: only the Console phases. Phase 11 touches `adaptive.css` in the skeleton rules only.
- `frame-skeleton.tsx`: Console 1 first, because it changes the sizes that the skeleton copies, then Phase 11.
