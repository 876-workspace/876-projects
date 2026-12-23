# Fewer calls from the command line, hooks and MCP server

## Summary

The changes cut an estimated 59% of requests in a modelled hour of an orchestrator with three workers. This is short of the 70% asked for. Remote work given to an idle machine can still take up to 60 seconds to start, not 10. Both need a decision, listed under Follow-up actions.

Hooks were not the main source of session reads. No hook reads the session on a tool call. The daemon read each running worker's session every 15 seconds (720 an hour for three workers), and `eight76 wait` read the parent session on a backoff.

## Calls in one hour

Modelled from the intervals in the code, not measured on a live system. Assumptions: one machine, an interactive orchestrator and three managed workers busy all hour, one MCP server each, a tool call every 10 seconds, one `eight76 wait --any` running, and capture events at the measured account rate.

| Caller and route | Before | After | What changed |
| --- | --- | --- | --- |
| Daemon: worker session read | 720 | 90 | every 15 s to every 120 s |
| `eight76 wait`: session read | 120 | 60 | backoff cap 30 s to 60 s |
| Hooks and MCP: session reads | 10 | 10 | shared between processes; a burst costs one |
| Hooks and taps: session update | 480 | 240 | activity alone at most once a minute |
| Capture: `runtime/events` | 133 | 133 | unchanged |
| Daemon: command poll | 60 | 120 | at most 30 s apart while workers run |
| Daemon: machine heartbeat | 60 | 60 | unchanged |
| Daemon: session binding heartbeat | 48 | 48 | unchanged |
| Daemon: board lease renewal | 30 | 30 | unchanged |
| Daemon: `runtime-capabilities` | 60 | 12 | kept 5 minutes |
| MCP: `agent-configuration` | 240 | 48 | kept 5 minutes, shared per credential |
| All processes: `service-tokens` | 95 | 15 | one token store for hooks, daemon, CLI and MCP |
| Hooks: fleet digest | 60 | 20 | at most every 3 minutes |
| Hooks and daemon: notices | 360 | 120 | daemon cache 10 s to 30 s |
| **Total** | **2,476** | **1,006** | **59% fewer** |

Applying the same ratios to the six measured hours gives about 56% fewer requests and about 64% less processor time on the listed routes. These are extrapolations. The plan's 60% processor target may be met by this phase alone.

`hook-requests.test.ts` and `session-updates.test.ts` check the two main limits directly: 50 hooks make one read, and an hour of tool calls every 5 seconds posts at most 60 activity updates.

## Changes

- **Shared cache** (`cli/src/local-cache.ts`): one process reads, the others wait for its answer. Hooks keep a session view for 60 seconds, drop it before changing the session, and keep an ended session for a day. Offline, the last answer is used.
- **Combined updates** (`cli/src/session-updates.ts`): activity alone goes at most once a minute; plan, title, identity and note within 15 seconds; a turn ending at once. The last update is sent by the next one, by the daemon when due, before a report, or before the end. A sender killed midway leaves the update pending.
- **State reads** (`cli/src/session-state.ts`): hooks and MCP read session state through `readSessionState`. Point it at the smaller route from phase 1 there. The daemon reads through its own `DaemonApi.session`.
- **Daemon**: rarer worker reads, a command poll cap of 30 seconds while workers run, capabilities kept 5 minutes, and a flush of held updates.
- **Tokens**: a token the API rejects with 401 is discarded and exchanged once.
- **Waiting**: `delegate.wait` asks the API on a 5 to 30 second backoff; the local daemon still wakes it at once.

### What now arrives later

| What | Before | After |
| --- | --- | --- |
| Activity line in the live view | up to 30 s | up to 60 s |
| Plan progress from hooks | at once | up to 15 s |
| Server cancel of a running worker | up to 15 s | up to 30 s |
| A cancelled or quota-waiting status with no command or local evidence | up to 15 s | up to 120 s |
| Remote results in `wait` and `delegate.wait` | up to 30 s and 5 s | up to 60 s and 30 s |
| Notices about remote workers | up to 10 s | up to 30 s |
| Agent configuration and capability changes | up to 1 minute | up to 5 minutes |
| Fleet digest in an orchestrator's prompts | up to 1 minute | up to 3 minutes |

### Work given to an idle machine

Work started on the same machine goes to the daemon over its socket and starts without a poll. Work from another machine or the web waits for the command poll: at most 60 seconds on an idle machine, as before this change, 30 seconds while workers run, and 9 seconds for five minutes after a remote command.

## Changed files

- `cli/src/`: `local-cache.ts`, `session-state.ts`, `session-updates.ts` (new), `index.ts`
- `cli/src/daemon/`: `session-update-flush.ts` (new), `api.ts`, `command-channel.ts`, `commands.ts`, `delegations.ts`, `engine.ts`, `index.ts`, `notices.ts`, `poll-backoff.ts`
- `cli/src/integration/`: `hook-client.ts`, `hook-run.ts`
- `mcp/src/`: `agent-session-tools.ts`, `delegate-tools.ts`, `docs-unit-tools.ts`, `feature-cache.ts`, `handlers.ts`, `index.ts`, `server.ts`, `service-credential.ts`
- Tests: `local-cache.test.ts`, `session-updates.test.ts`, `integration/hook-requests.test.ts`, `shared-local-state.test.ts` (new); `command-channel.test.ts`, `notices.test.ts`, `session-artifacts.test.ts`, `feature-policy.test.ts`

## Verification

Tests ran with `env -i HOME="$HOME" PATH="$PATH"`, so this session's own `PROJECTS_*` variables did not reach them.

| Check | Result |
| --- | --- |
| `cli`: `tsc --noEmit -p .` | Exit 0 |
| `mcp`: `tsc --noEmit -p .` | Exit 0 |
| `mcp`: `vitest run --maxWorkers=4` | Exit 0; 1,267 passed |
| `cli`: `vitest run --maxWorkers=4` | Exit 1; 2,510 passed, 79 failed, 1 skipped. The 79 are the same tests that fail with `HEAD` sources |
| `mcp`: `eslint` on changed files | Exit 0; 1 warning |
| `cli`: `eslint` on changed files | Exit 1; 3 `prefer-const` errors in `daemon/index.ts`, also present at `HEAD` |
| `tsup` build | Not run |
| 876 `docs.check` | Not run: refused, project outside this worker's authorized scope |
| Run against a live API | Not run |

## Deviations

- The 10 second start for remote work to an idle machine is not met. Polling every 9 seconds would add about 400 requests an hour for each idle machine.
- The 70% target is not met. Reaching it would delay things further than the table above.
- `eight76 delegate --wait` and launch confirmation in `cli.ts` are unchanged. Since `310405fbc`, `eight76 delegate` returns a launch recipe and reaches that code only with `--dry-run`.
- Explicit `projects_session update` calls from MCP are sent directly, not combined.

## Known limitations

- Many of the 79 failures are in `delegate-cli.test.ts`, which still expects the behaviour from before `310405fbc`. The causes of the others were not investigated.
- `daemon.integration` "picks up a worker limit override remove" and incident replay 7 each failed once while the host was loaded (load average about 13) and passed on rerun.
- Updates made with a scoped delegation token are sent only by that session's own hooks, never by the daemon.
- A hosted or embedded MCP server does not use the shared files; only the stdio entry point turns them on.

## Follow-up actions

1. Decide whether to reach 70% by accepting more delay. In the modelled hour these together give about 72%:

   | Setting | Requests saved an hour | Cost |
   | --- | --- | --- |
   | Activity line once every 2 minutes | 120 | live view line up to 2 minutes old |
   | Capture events sent every 60 s | 66 | transcript up to 60 s behind |
   | Command poll 60 s while workers run | 60 | cancel up to 60 s |
   | Notices cache 60 s | 60 | remote notices up to 60 s |

2. For a 10 second start without frequent polling, the API needs to signal a waiting command (a long poll or push). That is work in `apps/api`.
3. After deploy, compare request counts for one hour with the table of measured routes.
4. Run `docs.check` on the changed files from a session that may check docs.
