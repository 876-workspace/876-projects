# Request telemetry and interactive sessions

## Summary

A Claude worker that the daemon launches now sends its `api_request` events to Projects. They become the same records as those from the session file, so a request is counted once, and background requests count too. Sessions that a person starts are read from the folder of their own tool, with the last read for each execution. Managed Codex workers are read as well.

**No event of a real Claude session was available.** The event shape comes from [Claude Code's documentation](https://code.claude.com/docs/en/monitoring-usage), read on 2026-12-26. The orchestrator has to check one real event after the release: one row in `UsageObservation` with the source `telemetry` or a `harness_estimate`, for a delegated Claude run.

## What was tracked before

| Session | Registered by | Usage |
| --- | --- | --- |
| Claude worker of the daemon | The launch, with its session id | Read |
| Codex worker of the daemon | The launch, without a session id | Never read |
| Worker in a Rex block | The launch | Read only at the end; Codex never |
| Started by hand | A hook (`watch.register`) at the session start or the first prompt, or the scan of the pid registry every 30 seconds | Read, but not from another tool folder than the default or a configured one |
| A second conversation in the same process | A hook | Read, but the first one never got its last read |
| Started by hand in a Rex terminal | A hook, by block | Never read: the reference to the session was dropped |

The API could also never have received telemetry: no launch gets an observer credential any more, because the daemon registers the observer later and mints on demand.

## Changes

- **Launch.** `claude-telemetry.ts` registers the observer that the daemon would register anyway, mints a credential for 24 hours and adds the variables of the Brief to the worker's environment. The end of the launch revokes the credential. Any failure leaves telemetry off and writes one line without the token.
- **When it stays off.** Tracking is off, the API does not say `acceptsLogs`, or the person uses telemetry in the environment or in `settings.json` of the account.
- **Receiver.** `/runtime/otlp` takes log records as protobuf and as JSON. Requests go to the usage records of the execution that the credential belongs to. A session named in an event changes nothing. The text of an event and the person's address are never read.
- **Merge.** The two cache-write counts are one pair: a pair with the split replaces a total without it. Telemetry fills in model, agent and origin only where the session file said nothing.
- **Sessions by hand.** Hooks report the tool folder of the session; it stays on the machine. A process that goes on with another execution gives the ended one its last read.
- **Rex.** The forwarder keeps the session and its folder for terminals started by hand, reads every ten minutes, reads a session a last time when it ends before its terminal does, and follows the next one.
- **Missing reference.** The daemon records the session that a tool names on its output. The last read uses the reference, then the id in the command, then the pid registry and the session state of the hooks. If all are missing for a tool with a reader, the usage is `unavailable` and the log names the tool and the execution.

## Changed files

- `sdk/src/runtime/claude-usage-event.ts` (new), `claude-otlp.ts`, `otlp-shared.ts`, `runtime-contracts.ts`, `agent-lineage.ts`, `agent-daemon/protocol.ts`
- `apps/api/src/modules/runtime/runtime.otlp.json.ts` (new), `runtime.otlp.service.ts`, `runtime.observer.service.ts`, `runtime.repository.ts`, `apps/api/src/application.ts`
- `apps/api/src/modules/delivery/delivery.usage-records.ts`, `index.ts`
- `cli/src/daemon/launch/claude-telemetry.ts` (new), `launch/exit.ts`, `delegations.ts`, `child-env.ts`, `engine.ts`, `usage-capture.ts`, `session-artifacts.ts`, `launch-tap.ts`, `taps/runner.ts`, `hook.ts`, `heartbeat.ts`, `index.ts`, `state.ts`
- `cli/src/integration/hook-run.ts`, `cli/src/runtimes/rex-forwarder.ts`, `cli/src/projects.ts`
- `.changeset/request-telemetry.md`

## Verification

| Command | Result |
| --- | --- |
| `vitest run -c vitest.delivery-db.config.ts src/modules/runtime/runtime.usage-telemetry.integration.test.ts` on a throwaway Postgres 16 | 2 passed: one request as JSON and as protobuf, from telemetry and the session file in both orders; an event that names another session |
| The same configuration for the other usage suites | 18 passed |
| `vitest run src/modules/runtime src/modules/delivery/delivery.usage-records.test.ts` in `apps/api` | 118 passed, 2 skipped |
| `vitest run src/runtime src/runtime-contracts` in `sdk` | Passed |
| `vitest run` for the engine, the delegations, the launch, the taps, the hooks, the usage files and the Rex runtimes in `cli` | Passed. "picks up a worker limit override change while running" in `daemon.integration.test.ts` failed once while several suites ran together, and passed alone |
| `tsc --noEmit` in `sdk`, `cli`, `mcp` and `apps/api` | No errors |
| ESLint on the changed files | No errors from this phase |

Existing expectations that changed:

| Test | Change | Why |
| --- | --- | --- |
| `runtime.otlp.service.test.ts`, "rejects non-protobuf content and empty payloads" | The refused JSON request is now one with traces | Log records are accepted as JSON |
| `usage.fixture.ts` | The status of a Run is a real one | The API reads the Run when it registers an observer |

Not run: a real Claude Code session with telemetry, a real Rex terminal, and a real Codex worker. None can run here.

## Deviations

- Launches had no observer credential, so this phase mints one, only for Claude workers and only when telemetry can be used. It is separate from the credential of the live tap, which is replaced while a run goes on.
- "The API reports that it accepts OTLP" had no field. The minted credential now says `acceptsLogs`.
- `PROJECTS_USAGE_TELEMETRY` marks a session whose telemetry a launch switched on. Claude Code can pass `CLAUDE_CODE_ENABLE_TELEMETRY` to what it starts, and a nested launch must not take that for the person's own setup.
- `query_source` can carry a suffix, `repl_main_thread:…`; it counts as `main`. An event without it says nothing about the origin.
- The `[1m]` suffix that Claude Code adds to a model name is removed, so the request finds its price.
- JSON is accepted only for log records. Traces stay protobuf.

## Known limitations

- A session that a person starts does not send telemetry: Projects does not start it and does not change its settings. Its background requests that are not in the session file stay unknown.
- A credential lasts 24 hours. A Claude worker that runs longer keeps its session file as the only source from then on.
- For a Codex session that registers only through MCP, without hooks, the tool folder is not known. It is found in the default folder and in the folders of the configured accounts.
- A worker of a standalone Rex launch, without the daemon, does not revoke its telemetry credential; it expires.
