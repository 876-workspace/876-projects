# Runbook

## Roles

- **Claude Duet** writes Phases 1 to 11 in its cloud session, from this folder. It does not use 876 Projects, does not delegate, and does not merge.
- **The orchestrator** reviews and merges each pull request, updates 876 Projects, releases, runs the trial below, and writes Phase 12.

## Status

| Phase | Branch | Needs | Pull request | Status |
| --- | --- | --- | --- | --- |
| 1 | `feature/fleet-coordination-01-switch` |  | | Not started |
| 2 | `feature/fleet-coordination-02-command-limits` | 1 | | Not started |
| 3 | `feature/fleet-coordination-03-start-by-memory` | 2 | | Not started |
| 4 | `feature/fleet-coordination-04-guard-every-session` | 3 | | Not started |
| 5 | `feature/fleet-coordination-05-background-commands` | 3 | | Not started |
| 6 | `feature/fleet-coordination-06-agent-messages` | 1 | | Not started |
| 7 | `feature/fleet-coordination-07-message-delivery` | 6, 5 | | Not started |
| 8 | `feature/fleet-coordination-08-suggested-machine` | 3 | | Not started |
| 9 | `feature/fleet-coordination-09-idle-cleanup` | 1 | | Not started |
| 10 | `feature/fleet-coordination-10-queue-page` | 5, 7 | | Not started |
| 11 | `feature/fleet-coordination-11-trial-figures` | 2, 3 | | Not started |
| 12 | None | Trial | | After the trial starts |

Every pull request goes into `feature/fleet-coordination`. Each branch starts from the one before it when that one is not merged yet.

## Review of each phase, by the orchestrator

1. Read the report and the diff. Read the parts with risk in full: what the scanner may move or end, access to messages, the guard's fast exit, migrations.
2. Run the test files of the Brief and the typecheck of the touched packages on powerhouse. Database tests need a throwaway Postgres, never the live one.
3. Merge, move the phase's Issue to Done, import the report, and update the table above.

## Release, by the orchestrator

1. Take in main. `feature/live-view-data` changes the same hooks and launch files; the one that is released second takes in the other.
2. Back up the database, apply the migration, deploy the API, merge to main, deploy the web app, and rebuild the tools on both machines. The switch is Off, so nothing changes for agents.

## Live checks, with the switch Off

1. `eight76 fleet status` says "Coordination: off". A new worker's session start says nothing about it.
2. Measure `pnpm --version` through the guard and without it: less than 20 ms apart.

## Live checks on hz-main, with the override `watch`, then `on`

Announce them to the other orchestrators first.

1. Start a script that uses 3 GB in a test folder, through `eight76 heavy --memory 2000`. It ends alone, with the line about its limit. The session goes on.
2. Start the same script directly from a session without the guard. The scanner finds it within ten seconds, and it ends alone.
3. Start three type checks of 876-projects at once. All three finish. The kernel log holds no `CONSTRAINT_NONE`.
4. Stop the daemon and run `pnpm typecheck`. It starts at once.
5. On powerhouse, start three checks at once. All three run at the same time.
6. Send a message from a Claude orchestrator of one account to a Codex worker, and read the answer.
7. Set the switch to Off. A waiting command starts at once, and a new command does not wait.

## Orchestrator sessions on hz-main

The remote-control sessions run as systemd services with `OOMPolicy=stop`: one ended command stops the session. The setting cannot be changed while the service runs. When a session is started again, start it with:

```bash
systemd-run --unit=claude4-rc -p OOMPolicy=continue -p OOMScoreAdjust=-300 --working-directory=/root/projects/876 \
  /root/.local/bin/claude remote-control --name hz-main-orchestrator-4 --permission-mode auto --spawn same-dir
```

This protects the session without the rest of this plan, and can be done before it.

## Trial

| Days | Setting | Look at |
| --- | --- | --- |
| 1 to 2 | `watch` on both machines | Would commands have waited, and how long? Does the scanner name the right ones? |
| 3 to 7 | `on` on hz-main, `watch` on powerhouse | Processes ended by the kernel, waiting time, commands that ended at their limit |
| After that | The owner decides | `eight76 heavy stats --days 7` |

Turn it Off at once when work stands still, when a command that fits is ended, or when a session ends because of it. File each case as an Issue with the lines that it printed.

## Resume

1. Read the table and the open pull requests into `feature/fleet-coordination`.
2. Review the oldest one that is in review.
3. When Duet stopped, start it again with `duet-prompt.txt`. It continues at the first phase that is not in review.
