# Fewer calls from the CLI, hooks and MCP server report

Issue: PROJ-1214

## Summary

Our own tools make about 72% fewer requests in the modelled hour of an orchestrator with three workers: about 704 instead of 2,476. The goal was 743. It needed all four slower intervals from the plan; the last one, notices, brought it under the line.

Every read that only needs a session's state now asks for `view=status` with the revision it knows, so an unchanged session costs a `304` with no body. That covers the daemon's worker poll, the hooks, the CLI's parent checks and the MCP server.

Queued work starts on an idle machine within 60 s, and a hook process killed midway hides no change. Both are tested, the second with real processes killed by `SIGKILL`.

The hour is a model from the intervals in the code, as in the seed. It is not a measurement of a live system.

## Requests in the modelled hour

One machine, an interactive orchestrator and three managed workers busy all hour, one MCP server each, a tool call every 10 seconds, one `eight76 wait --any` running, and capture events at the measured account rate.

| Caller and route                  | Before    | Seed      | Now     | What changed                                            |
| --------------------------------- | --------- | --------- | ------- | ------------------------------------------------------- |
| Daemon: worker session read       | 720       | 90        | 90      | every 15 s to every 120 s, now `view=status`            |
| `eight76 wait`: session read      | 120       | 60        | 60      | backoff cap 30 s to 60 s                                |
| Hooks and MCP: session reads      | 10        | 10        | 10      | shared between processes, now `view=status`             |
| Hooks and taps: session update    | 480       | 240       | 120     | activity alone every 30 s, then 60 s, now 120 s         |
| Capture: `runtime/events`         | 133       | 133       | 71      | small batches every 60 s, the first of a worker at 30 s |
| Daemon: command poll              | 60        | 120       | 60      | at most 60 s apart, busy or idle                        |
| Daemon: machine heartbeat         | 60        | 60        | 60      | unchanged                                               |
| Daemon: session binding heartbeat | 48        | 48        | 48      | unchanged                                               |
| Daemon: board lease renewal       | 30        | 30        | 30      | unchanged                                               |
| Daemon: `runtime-capabilities`    | 60        | 12        | 12      | kept 5 minutes                                          |
| MCP: `agent-configuration`        | 240       | 48        | 48      | kept 5 minutes, shared per credential                   |
| All processes: `service-tokens`   | 95        | 15        | 15      | one token store for hooks, daemon, CLI and MCP          |
| Hooks: fleet digest               | 60        | 20        | 20      | at most every 3 minutes                                 |
| Hooks and daemon: notices         | 360       | 120       | 60      | daemon cache 10 s, then 30 s, now 60 s                  |
| **Total**                         | **2,476** | **1,006** | **704** | **59%, then 72% fewer**                                 |

Two assumptions carry the total:

- **Capture events.** Half the requests are saved only while events keep coming. With events more than a minute apart nothing is saved, and the total is 766, or 69%.
- **Session updates.** The model counts activity lines only, as the seed did. A plan, title or note change still goes out within 15 seconds and adds its own request.

A `304` still counts as a request in the table. A busy worker's activity clock moves about every two minutes, so most of its polls get a small `200`. Idle and waiting sessions get the `304`. Phase 1 measured both answers at 8 statements, against 56 for the whole read.

### What each step cost

| Step                         | Requests saved an hour | Total after | What arrives later                                                                                               |
| ---------------------------- | ---------------------- | ----------- | ---------------------------------------------------------------------------------------------------------------- |
| Seed                         | 1,470                  | 1,006       | see the next table                                                                                               |
| Activity line every 2 min    | 120                    | 886         | the live line is up to 2 minutes old, was 1                                                                      |
| Capture events every 60 s    | 62                     | 824         | the live transcript is up to 60 s behind, was 30                                                                 |
| Command poll 60 s while busy | 60                     | 764         | a cancel from elsewhere takes up to 60 s, was 30                                                                 |
| Notices every 60 s           | 60                     | 704         | news of a worker on another machine takes up to 60 s, was 30. A worker's own report here still clears it at once |

### What now arrives later than before this work

| What                                                                  | Before         | Now                              |
| --------------------------------------------------------------------- | -------------- | -------------------------------- |
| Activity line in the live view                                        | up to 30 s     | up to 120 s                      |
| Plan progress from hooks                                              | at once        | up to 15 s                       |
| A turn that ends and waits for you                                    | at once        | at once                          |
| Live transcript events                                                | up to 30 s     | up to 60 s, the first up to 30 s |
| Server cancel of a running worker                                     | up to 15 s     | up to 60 s                       |
| A cancelled or quota-waiting status with no command or local evidence | up to 15 s     | up to 120 s                      |
| Remote results in `wait` and `delegate.wait`                          | 30 s and 5 s   | 60 s and 30 s                    |
| Notices about remote workers                                          | up to 10 s     | up to 60 s                       |
| Agent configuration and capability changes                            | up to 1 minute | up to 5 minutes                  |
| Fleet digest in an orchestrator's prompts                             | up to 1 minute | up to 3 minutes                  |
| Queued work on an idle machine                                        | up to 60 s     | up to 60 s                       |

The API calls a busy session stuck after five minutes with no sign of work. The longest silence is now two minutes, so that still works.

## Changes

- **State reads** (`cli/src/session-state.ts`). `readSessionState` calls `agentSessions.retrieveStatus` with the last status this process read, for each client, organization and session. A process keeps at most 200.
- **Daemon** (`cli/src/daemon/api.ts`). `DaemonApi.session()` is now the status read, with the known revision. `wholeSession()` is the old read, used only where the report, the children, the note or the resume data is needed: `wait`, `watch`, `children`, resume, and the end of a worker. The daemon's own HTTP client in the SDK gained `sessionStatus()` with the `304` handling.
- **Hooks** (`cli/src/integration/hook-client.ts`). The view shared on disk keeps the status it came from, so a new hook process can send its revision. The list of a parent's open workers and the check for a filed report need the whole session and have their own read.
- **Combined updates** (`cli/src/session-updates.ts`). Activity alone goes at most once in two minutes. The same line again counts as activity too, so a long step never looks stuck.
- **Command poll** (`cli/src/daemon/command-channel.ts`). 15, 30, then 60 seconds, busy or idle. Local activity or a new command resets it to 15.
- **Capture** (`cli/src/daemon/taps/runner.ts`). Small batches wait 60 seconds once the observer is registered. The first batch still goes after 30, because it registers the observer and makes a new worker visible. A batch of 200 goes at once, as before.
- **MCP** (`mcp/src/server.ts`). A `304` counts as an accepted request, so the activity ping stays throttled when the session did not change.
- **Tests.** `delegate-cli.test.ts` is rewritten for launch recipes. See below.

### Seed branch `wip/session-reads-cli`

| Part                                                                                               | Result                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shared cache on disk, one read for a burst                                                         | Kept. The read now gets the expired value, so it can be conditional                                                                                     |
| Shared session view of the hooks                                                                   | Changed: split into the state, read with `view=status`, and the open workers. A session that was not found is asked for again after a minute, not a day |
| Combined session updates and the daemon's flush                                                    | Kept. Activity window 60 s to 120 s. The rule that skipped a repeated line for five minutes is dropped: it could make a busy session look stuck         |
| Worker read every 120 s, `wait` backoff to 60 s, `delegate.wait` backoff to 30 s                   | Kept                                                                                                                                                    |
| Command poll at most 30 s while workers run, and every 9 s for five minutes after a remote command | Dropped: D01 settles on 60 s, and both add requests                                                                                                     |
| Runtime capabilities and agent configuration kept 5 minutes, fleet digest 3 minutes                | Kept                                                                                                                                                    |
| Notices cache 30 s, cleared by a local report or end                                               | Changed to 60 s                                                                                                                                         |
| One token store, and one new exchange after a `401`                                                | Kept                                                                                                                                                    |
| `readSessionState` as the one state read                                                           | Kept the name, now on `view=status`. `report` and `children` left its type                                                                              |
| MCP `session.start` reads the bound session through it                                             | Dropped: it needs whether the session is unplanned, which the status does not say                                                                       |
| `plans/projects-api-compute/`                                                                      | Dropped: superseded by this plan                                                                                                                        |

### `delegate-cli.test.ts`

39 tests there failed because they expected `eight76 delegate` to start workers through the daemon. Since `310405fbc` it prepares a launch recipe and starts it in Rex, and only `--dry-run` still uses the older path.

- **Rewritten:** argument errors, the calling session, `--parent`, `--issue`, `--after`, `--allow-open-decisions`, account and effort, worktree setup, a missing profile, another machine, and thrown errors.
- **Removed:** launch confirmation, admission holds, remote placement and the printed native command. The command no longer does these. `confirmLaunch` and `delegate-admission.ts` keep their own tests.

## Changed files

- `sdk/src/agent-daemon/`: `http-api.ts` and its test
- `cli/src/`: `local-cache.ts`, `session-state.ts`, `session-updates.ts` (new), `cli.ts`, `index.ts`
- `cli/src/daemon/`: `session-update-flush.ts` (new), `api.ts`, `command-channel.ts`, `commands.ts`, `delegations.ts`, `engine.ts`, `index.ts`, `notices.ts`, `poll-backoff.ts`, `session-artifacts.ts`, `taps/runner.ts`, `usage-capture.ts`
- `cli/src/integration/`: `hook-client.ts`, `hook-run.ts`
- `mcp/src/`: `agent-session-tools.ts`, `delegate-tools.ts`, `docs-unit-tools.ts`, `feature-cache.ts`, `handlers.ts`, `index.ts`, `server.ts`, `service-credential.ts`
- New tests: `hook-killed.test.ts`, `hook-requests.test.ts`, `local-cache.test.ts`, `session-state.test.ts`, `session-updates.test.ts`, `shared-local-state.test.ts`. Test helpers: `cli/src/session-fixture.ts`, `cli/src/daemon/api-fake.ts`
- Other tests changed only where their fake API needed the status read or a new interval

## Verification

Tests ran with a clean environment and an empty home folder, so nothing from this session reached them.

| Check                                                 | Result                                                                                                                                                  |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cli`: `vitest run`, before                           | 77 failed, 2,489 passed, 1 skipped                                                                                                                      |
| `cli`: `vitest run`, after                            | 38 failed, 2,540 passed, 1 skipped. 37 fail with the same message on the base branch. The other is flaky there too: 2 failures in 6 runs on each branch |
| `mcp`: `vitest run`                                   | Before: 1,265 passed. After: 1,268 passed                                                                                                               |
| `sdk`: `vitest run src/agent-daemon/http-api.test.ts` | 8 passed                                                                                                                                                |
| `cli`, `mcp`, `sdk`: `tsc --noEmit`                   | Exit 0 each                                                                                                                                             |
| `eslint` on changed files                             | 3 `prefer-const` errors in `cli/src/daemon/index.ts`, also on the base branch; warnings only elsewhere                                                  |
| Queued work on an idle machine                        | `command-channel.test.ts`: after ten idle minutes a queued launch starts within 60 s, and the next poll follows after 15 s                              |
| Killed process leaves no stale answer                 | `hook-killed.test.ts`: three cases with real processes ended by `SIGKILL`. The first fails when the cache is not dropped before a change                |
| Run against a live API                                | Not run                                                                                                                                                 |

The 37 old failures are in `heavy-socket`, `integration`, `offline-launch`, `fleet-acceptance`, `incident-replay`, `account-consent`, `guard` and seven other files. Their causes were not looked into. The flaky test is "files the configured report as an ended-early handoff" in `engine.test.ts`; "preserves a real crash" beside it also failed once on each branch.

## Deviations

- The seed is not merged as a commit. Its history is `wip:` commits, which must not be in the pull request. Its changes were merged into the working tree, reviewed and committed again.
- The first capture batch of a worker stays at 30 seconds. The plan says 60 for all; this costs about one request for each worker and keeps new workers visible as soon as before.
- The counts are the seed's model with the new intervals. `hook-requests.test.ts` and `session-updates.test.ts` check two of its limits: 50 hooks make one read, and an hour of tool calls every 5 seconds posts at most 30 activity lines.

## Known limitations

- If a hook reads a session in the short time between another hook's change being sent and applied, and that other hook is then killed, the old answer can stand for up to 60 seconds.
- Updates made with a scoped delegation token are sent only by that session's own hooks. If a worker makes no tool call for a long time, its last held activity line waits for the next one or the end.
- A hosted or embedded MCP server does not use the shared files. Only the stdio entry point turns them on.
- `eight76 wait` still reads whole sessions, because it needs the children and their reports.
- A server cancel with a daemon that cannot poll is seen at the next worker read, up to 120 seconds later.

## Follow-up actions

1. After the deploy and an `eight76` update on the machines, compare one hour of requests on each route with the table.
2. `commandDelegateInner` in `cli/src/cli.ts` still holds the daemon launch code after its `--dry-run` branch. Nothing reaches it since `310405fbc`; it can be deleted.
3. If 60 seconds proves too slow for remote work, plan a push signal from the API (D01).
