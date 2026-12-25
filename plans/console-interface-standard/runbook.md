# Runbook: Console interface standard in Projects

Integration branch: `feature/console-interface-standard`, from 876-projects `0cefd9fd2`. Each phase has its own branch, `feature/console-interface-standard-NN-<slug>`, and one pull request into the integration branch. One pull request goes to `main` after Phase 16.

## Holder

Since 2026-12-25 00:50 UTC the orchestrator of PROJ-1271 (low-friction agent launches) runs this plan too, at the owner's request. The session that wrote the plan launches nothing more. Phases 6 to 11 and 15 touch screens that the other plan's Phases 5, 8 and 19 also change: merge that plan's branch, or main after its release, before they start.

## Status

| Phase                             | Issue     | Worker       | Starts after     | Status      |
| --------------------------------- | --------- | ------------ | ---------------- | ----------- |
| 1 Colours, sidebar and table look | PROJ-1295 | Orchestrator | None             | Merged      |
| 2 Adaptive layer sync             | PROJ-1296 | Claude Duet  | 1                | In review   |
| 3 List view contract and API      | PROJ-750  | Claude Duet  | None             | Not started |
| 4 View heading and filters        | PROJ-861  | Claude Duet  | 2, 3             | Not started |
| 5 Table controls                  | PROJ-1297 | Claude Duet  | 2, 3             | Not started |
| 6 Issue lists                     | PROJ-753  | Claude Duet  | 4, 5             | Not started |
| 7 Planning lists                  | PROJ-1298 | Claude Duet  | 6                | Not started |
| 8 Delivery lists                  | PROJ-1299 | Claude Duet  | 6                | Not started |
| 9 Customer, time and intake lists | PROJ-1300 | Claude Duet  | 6                | Not started |
| 10 Settings lists and removals    | PROJ-1301 | Claude Duet  | 7, 8, 9          | Not started |
| 11 Record pages                   | PROJ-865  | Claude Duet  | 6                | Not started |
| 12 Activity timeline              | PROJ-864  | Claude Duet  | 2                | Not started |
| 13 Phone shell                    | PROJ-863  | Claude Duet  | 10               | Not started |
| 14 Shared controls                | PROJ-1302 | Claude Duet  | 2                | Not started |
| 15 Home layout                    | PROJ-859  | Claude Duet  | 2                | Not started |
| 16 Comparison and checks          | PROJ-1303 | Claude Duet  | 1 to 15          | Not started |
| 17 Guides                         | PROJ-1304 | Gemini Neon  | 16 and the merge | Not started |

The owner gave Phases 2 to 16 to Claude Duet on 2026-12-25. If a phase goes back to the fleet, read live quota before each launch. One session per Claude account at a time.

## Branches

Every branch starts with `feature/console-interface-standard-`.

| Phase | Ending                           | Phase | Ending                              |
| ----- | -------------------------------- | ----- | ----------------------------------- |
| 1     | `01-colour-look`                 | 9     | `09-customer-time-and-intake-lists` |
| 2     | `02-adaptive-layer-sync`         | 10    | `10-settings-lists-and-tables`      |
| 3     | `03-list-views-contract-and-api` | 11    | `11-record-pages`                   |
| 4     | `04-view-heading-and-filters`    | 12    | `12-activity-timeline`              |
| 5     | `05-table-controls`              | 13    | `13-phone-shell`                    |
| 6     | `06-issue-lists`                 | 14    | `14-shared-controls`                |
| 7     | `07-planning-lists`              | 15    | `15-home-layout`                    |
| 8     | `08-delivery-lists`              | 16    | `16-comparison-and-checks`          |

A phase starts from the integration branch. If a phase it needs is not merged yet, it starts from that phase's branch and merges in the others it needs.

## Giving phases to Claude Duet

Duet takes Phases 2 to 16. Phase 17 needs the published docs tools, so it stays with a fleet worker.

1. Check the Status table. Do not hand over a phase that a fleet worker holds.
2. Give the Duet session both repositories: `876-workspace/876-projects` with write access, and `876-workspace/876` with read access. Without the second it cannot copy Console.
3. Record the handoff: `eight76 handoff create --plan console-interface-standard --briefs 2-16 --agent claude-duet --model <name> --no-key`. This shows Duet as the holder. Change the range if fleet workers have some phases.
4. Paste the prompt from `tools/duet-prompt.md`, with the same range of phases.
5. When a pull request arrives, follow "Each phase, on the fleet" from step 4 and import its report.

## Each phase, on the fleet

1. Read the board and quota. Merge `origin/main` into the integration branch.
2. Create a worktree from the integration branch. Launch with `eight76 delegate --brief <id> --cwd <worktree>`.
3. Watch the worker until it exits.
4. Read the report and `git diff --stat`, then the risky files. For copied files, compare with Console at the pinned commit.
5. Run the Brief's checks. Commit, open the pull request, move the Issue to In review, merge, and move it to Done.
6. Update this table and the plan, and import again. Remove the worktree and branch.

## Owner reviews

- After Phase 2: screenshots of colours, sidebar and tables beside Console.
- After Phase 6: the Issues list in full. Phases 7 to 10 repeat it.

## Release

1. Tell the loading plan's orchestrator and the Projects release owner (D09).
2. Back up the Projects database. Apply the migrations.
3. Run `copy-list-views.ts` as a dry run, read its list of rows it cannot convert, then run it with `--apply` and compare counts. Do the same for the Phase 15 script.
4. Build the 876 hosted provider against the new SDK. Raise the pin in 876 if it changed.
5. Deploy the API, then the web app, once.
6. Check: a saved view from before the release opens, a default view still applies, and Issues, Projects and Runs load.
7. Rows left in `projects_saved_views` for the four list types are deleted later, in their own approved step.

To go back, deploy the previous release. The new table does not affect it, and the old rows are still there.

## Records to settle

- PROJ-862 and PROJ-869 close with Phase 13.
- Pull requests 311 and 483 close when Phase 6 merges.
- PROJ-902 is still To do although its eight phases are Done. Phases 2, 6 to 10 and 13 finish what it left.
