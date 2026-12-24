# Agent session polling and API load guide report

Issue: PROJ-1211

## Summary

This file holds the guide for engineers who change session code in `cli/`, `mcp/` or `apps/api`. It describes `perf/session-reads-finish` with phases 1 and 2 merged. Only the `## Guide` part is meant for publishing.

## Guide

### Agent session polling and API load

Agents report what they do to the Projects API, and other agents ask for it. Every request opens its own database connections, so the number of requests and the number of statements in each decide what the API costs. This page says which read to use, how often our own tools ask, and what each call costs.

Paths below start with `/v1/organizations/:organizationId`.

### Choose a read

| You need                                                                    | Use                                                   |
| --------------------------------------------------------------------------- | ----------------------------------------------------- |
| Is it open, running, waiting on a limit, who is its parent, what does it do | `GET /delivery/agent-sessions/:sessionId?view=status` |
| Its report, workers, tasks, note, history or resume data                    | `GET /delivery/agent-sessions/:sessionId`             |
| Many sessions                                                               | `GET /delivery/agent-sessions`                        |

Poll the status. Read the whole session once, when the status tells you there is something to read.

The status is one statement over a few rows. Each field but `quotaWait` and `revision` holds what the whole session holds under the same name.

### Read the status

```ts
const { data: status, error } = await projects.agentSessions.retrieveStatus(
  organizationId,
  sessionId
)
if (status?.state === 'ended') {
  const { data: session } = await projects.agentSessions.retrieve(
    organizationId,
    sessionId
  )
  console.log(session?.report)
}
```

### Ask only whether it changed

Both views answer with an `ETag`. Send it back in `If-None-Match`, and an unchanged session answers `304` with no body. The SDK does this for the status when you pass the answer you hold:

```ts
let known: AgentSessionStatus | undefined
const next = await projects.agentSessions.retrieveStatus(
  organizationId,
  sessionId,
  { known }
)
if (next.data) known = next.data
```

After a `304`, `data` is the same object you passed as `known`.

- The status `revision` is the tag. It changes whenever any other field changes, also when time alone moves `state` from `active` to `idle`.
- `lastActivityAt` is part of the status, so a busy session changes often. The `304` pays off for sessions that wait, idle or have ended.
- The whole session has a tag too, but not in its body. The SDK's `retrieve` does not send it.
- A `304` still counts as a request and costs about as much as a small `200`. Asking less often saves more than asking conditionally.

### Read from the CLI, a hook or the MCP server

| In               | Use                                                      | What it adds                                                                      |
| ---------------- | -------------------------------------------------------- | --------------------------------------------------------------------------------- |
| CLI and MCP code | `readSessionState()` in `cli/src/session-state.ts`       | Remembers the last status of 200 sessions for each client and sends it as `known` |
| The daemon       | `DaemonApi.session()` in `cli/src/daemon/api.ts`         | The same, through the daemon's small HTTP client                                  |
| The daemon       | `DaemonApi.wholeSession()`                               | The whole session. Use it only for the report, children, note or resume data      |
| Hooks            | `HookSessionApi` in `cli/src/integration/hook-client.ts` | Shares each answer between hook processes on disk                                 |

Do not call `agentSessions.retrieve()` in a loop, and do not add a second poll for something the daemon already asks.

### Intervals and caches

| What                                            | Value                                  | Where                                                          | Effect of the delay                                                            |
| ----------------------------------------------- | -------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Daemon: status of each worker                   | 120 s                                  | `sessionPollMs` in `daemon/engine.ts`                          | A backstop. A cancel usually arrives as a command first                        |
| Daemon: status while a worker starts            | 30 s                                   | `startupPollMs` in `daemon/engine.ts`                          | Ends once the worker is connected                                              |
| Daemon: command poll                            | 15, 30, then 60 s                      | `daemon/poll-backoff.ts`                                       | Work and cancels from elsewhere wait up to 60 s                                |
| Daemon: machine heartbeat                       | 60 s                                   | `HEARTBEAT_MS` in `daemon/heartbeat.ts`                        | A machine reads as offline after 180 s                                         |
| Daemon: process heartbeat of each session       | every 5th tick, 5 minutes              | `SESSION_HEARTBEAT_EVERY_TICKS` in `daemon/heartbeat.ts`       | See Known limitations                                                          |
| Daemon: launch lease renewal                    | 120 s                                  | `BOARD_RENEW_MS` in `daemon/queue.ts`                          | A lease lasts 600 s                                                            |
| Daemon: runtime capabilities                    | 5 minutes, 1 after a failure           | `CAPABILITIES_TTL_MS` in `daemon/poll-backoff.ts`              | A changed setting takes up to 5 minutes                                        |
| Daemon: notices for hooks                       | 60 s, cleared by a local report or end | `DAEMON_NOTICES_CACHE_TTL_MS` in `daemon/notices.ts`           | News of a worker on another machine takes up to 60 s                           |
| Capture: small batches of runtime events        | 60 s, the first 30 s, 200 at once      | `daemon/taps/runner.ts`                                        | The live transcript is up to 60 s behind                                       |
| Hooks: session state on disk                    | 60 s, 24 hours once ended              | `SESSION_VIEW_TTL_MS` in `integration/hook-client.ts`          | An end from elsewhere is seen within 60 s                                      |
| Hooks: open workers of a parent                 | 2 s                                    | `WORKERS_VIEW_TTL_MS` in `integration/hook-client.ts`          | Groups a burst of hooks                                                        |
| Hooks: activity line alone                      | 105 s                                  | `ACTIVITY_WINDOW_MS` in `session-updates.ts`                   | The live line is up to 105 s old, less than the 2 minutes until `idle`         |
| Hooks: plan, title, note, identity              | 15 s                                   | `CHANGE_WINDOW_MS` in `session-updates.ts`                     | A turn that ends and waits is sent at once                                     |
| Hooks: fleet digest                             | 3 minutes                              | `FLEET_CHECK_MS` in `integration/hook-run.ts`                  | The orchestrator's fleet summary is up to 3 minutes old                        |
| MCP: agent configuration                        | 5 minutes, 1 after a failure           | `AGENT_CONFIGURATION_TTL_MS` in `mcp/src/feature-cache.ts`     | A changed feature reaches a running server in about 5 minutes                  |
| MCP: activity ping when no call reaches the API | at most every 30 s                     | `MCP_ACTIVITY_INTERVAL_MS` in `mcp/src/agent-session-tools.ts` | None                                                                           |
| MCP: notices after a tool call                  | at most every 15 s                     | `NOTICE_CHECK_INTERVAL_MS` in `mcp/src/notice-appender.ts`     | `delegate` and `session` tools always check                                    |
| `eight76 wait`                                  | 5 s, doubling to 60 s                  | `commandWait` in `daemon/commands.ts`                          | Local workers answer at once through the daemon                                |
| `delegate.wait`                                 | 5 s, doubling to 30 s                  | `mcp/src/delegate-tools.ts`                                    | The same                                                                       |
| `eight76 watch`                                 | every 5 s                              | `API_POLL_MS` in `daemon/commands.ts`                          | Reads the whole parent session each time. The costliest loop left              |
| Service token                                   | 300 s, renewed 60 s before             | `sdk/src/shared/core/service-auth/`                            | One token for all processes with the same key. A `401` causes one new exchange |

Paths without a folder in front are under `cli/src/`.

### What hooks share on disk

A hook is a new process each time, so its memory is gone after one call. Hooks, the daemon and the stdio MCP server share three things under the home folder:

- **`~/.876/cache/`** holds what was read (`cli/src/local-cache.ts`). Processes that miss at the same moment make one read: the first takes a lock, the others wait for its answer. When the API cannot be reached, the last answer is used, and nobody asks again for 10 seconds.
- **`~/.876/session-updates/`** holds updates that are not due yet (`cli/src/session-updates.ts`). A newer value replaces an older one. The next hook sends them, or the daemon, which looks every 5 seconds, or the end of the session.
- **`~/.config/876/service-tokens.json`** holds issued tokens.

A process can be killed at any point. Files are replaced by rename, the lock of a dead process is taken over, and an update stays pending until the API has taken it. Before you change a session, drop its cached answer:

```ts
await dropCached(homeDir, name)
await projects.agentSessions.update(organizationId, sessionId, input)
```

In the other order, a killed process leaves an old answer behind.

A worker with a scoped delegation token sends its own updates. The daemon has no right to send them.

### Report activity

```ts
await projects.agentSessions.update(organizationId, sessionId, {
  activity: { text: 'Reading the plan', kind: 'reading', source: 'tool' },
})
```

From a hook, call `update()` on the hook client as often as you like. It combines and times the sends. Do not add a timer of your own.

A request with the header `x-876-agent-session` also counts as a sign of life, a read included. The API records it at most every 15 seconds for each session. A `304` counts too.

### How the API reads silence

| After                                        | A session reads as                                                          | Where                                                          |
| -------------------------------------------- | --------------------------------------------------------------------------- | -------------------------------------------------------------- |
| 2 minutes without a sign of work             | `idle`                                                                      | `AGENT_SESSION_ACTIVE_MS` in `sdk/src/types/agent-sessions.ts` |
| 3 minutes without a process heartbeat        | `stalled`, when it has a process                                            | `AGENT_PROCESS_STALE_MS`, same file                            |
| 5 minutes without an update or a task change | no progress                                                                 | `NO_PROGRESS_MS` in `agent-session.mapper.ts`                  |
| 5 minutes without an observer's heartbeat    | telemetry lost, when it promised telemetry                                  | `TELEMETRY_LOST_MS` in `agent-session.service.ts`              |
| 15 minutes without a sign of work            | `stalled`, when it has no process. The reconcile ends it if nothing owns it | `AGENT_SESSION_IDLE_MS`, `ORPHAN_SILENCE_SECONDS`              |

Keep every reporting interval below the first row it touches. Making one longer changes what people see before it saves much.

### What a report writes

Skip the write, never the clock.

- **Session update.** When it repeats what is stored, the API moves `lastServerActivityAt`, `lastSessionUpdateAt` and the time of the activity, and takes no lock on the Run. Anything new locks the Run and writes only what differs.
- **Process heartbeat** (`POST /delivery/executions/:executionId/runtime-update` with only `heartbeat`). One statement. It skips the write when the last heartbeat is less than 10 seconds old.
- **Machine heartbeat** (`POST /delivery/machines/:machineId/heartbeat`). Always moves the machine's clock. Writes only the reports that differ from the stored ones.
- **Runtime events** (`POST /runtime/events`). Writes the events of one request together: one write for each kind of row, however many events there are. Send one request with many events, not many requests.

### Ending silent sessions

Reads never end a session. The Worker cron `* * * * *` in `apps/api/wrangler.jsonc` calls `reconcileOpenTenants()` once a minute. It takes the tenants with an open execution, at most 500, one at a time. `reconcileTenantIfDue()` runs at most every 30 seconds for each tenant, under an advisory lock, and logs a failure for the next run to retry.

Only the Cloudflare Worker has this cron. The plain Node server does not end silent sessions.

### What each call costs

Local PostgreSQL, one Run of 15 sessions unless noted. Statements include the transaction's own. Processor time is the whole API process divided by the requests.

| Request                                     | Statements before | Now | Processor ms before | Now |
| ------------------------------------------- | ----------------- | --- | ------------------- | --- |
| Read a session, worker                      | 56                | 12  | 154                 | 34  |
| Read a session, orchestrator                | 46                | 7   | 162                 | 29  |
| Read a session, unchanged (`304`)           | 56                | 13  | 154                 | 25  |
| `view=status`, changed or not               | none              | 8   | none                | 22  |
| List live sessions, 50 (Run of 300)         | 46                | 6   | 332                 | 90  |
| Start a session under a worker (Run of 300) | 125               | 23  | 270                 | 25  |
| Fleet, 12 machines                          | 17                | 5   | 75                  | 12  |
| Update, nothing new                         | 72                | 17  | 158                 | 36  |
| Update, new note                            | 72                | 33  | 188                 | 49  |
| Runtime events, 5 in a request              | 62                | 19  | 65                  | 36  |
| Runtime events, 25 in a request             | 242               | 19  | 165                 | 44  |
| Machine heartbeat, nothing changed          | 20                | 11  | 30                  | 24  |
| Process heartbeat                           | 31                | 8   | 46                  | 23  |

None of these grows with the number of sessions in a Run. About 8 statements are the floor: the tenant, the credential and the project of every request.

### Before you add a call

1. Can the daemon answer it over its socket? Then it costs the API nothing.
2. Does it only need the state? Use the status.
3. Will several processes ask at once? Share the answer with `cachedRead()`.
4. How late may the answer be? Take the longest interval that stays below the table of silence.
5. Count it: requests an hour, times machines, times workers. One worker polled every 15 seconds is 240 requests an hour.

## Verification

| Check                                                                                              | Result                                     |
| -------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| 48 intervals, limits and storage paths in the guide compared with the constants in the merged code | All match                                  |
| Every file path in the guide exists                                                                | Pass                                       |
| Every route in the guide compared with its router                                                  | All match                                  |
| The SDK examples compiled against `@876/projects` with the CLI's TypeScript settings               | Pass                                       |
| Costs compared with the reports they come from                                                     | Read side by side, not measured again      |
| Tests, live API                                                                                    | Not run. This pull request changes no code |

## Deviations

- None in scope: the pull request holds only this file.

## Known limitations

- **The activity window is close to its limit.** A session reads as `idle` after 120 seconds without a sign of work, so the activity line goes out every 105 seconds. That leaves 15 seconds for the daemon's 5 second check and the request. A daemon or network slower than that can still let a busy session read as idle for a moment.
- `02-fewer-tool-calls.md` counts the activity line every 120 seconds. At 105 seconds the modelled hour is about 721 requests instead of 704, 71% fewer than 2,476 instead of 72%.
- **A managed worker's process can read as stalled between heartbeats.** The daemon sends its heartbeat every 5 minutes, and the API calls a process stale after 3. Both values are older than this plan. This follows from the code; it was not seen on a live system.
- The costs come from the reports of phases 1 and 2 of `projects-api-load-follow-ups` and phase 1 of this plan. They were not measured again here. The list, start and fleet rows come from a larger test set than the others.
- The modelled hour in `02-fewer-tool-calls.md` leaves out the MCP server's notice checks and `eight76 watch`.

## Follow-up actions

1. Publish the `## Guide` part to 876 Projects.
2. Decide whether a managed worker's heartbeat goes out more often or the API waits longer before it calls the process stale.
3. Let `eight76 watch` back off as `eight76 wait` does.
