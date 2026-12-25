# Request telemetry and interactive sessions

## Objective

A run shows the usage of the orchestrator that a person started by hand, and Claude requests that never reach a session file are counted.

## Scope

Read D02, D04 and D08, and the Claude Code part of the research file.

- `cli/src/integration/hook-normalize.ts`, `hook-run.ts`, `hook-identity.ts`
- `cli/src/daemon/engine.ts` (session registration near line 1360, `captureUsage`), `cli/src/runtimes/rex-forwarder.ts`
- `cli/src/daemon/run-command.ts`, `child-env.ts` and the launch recipes for Rex
- `sdk/src/runtime/claude-otlp.ts`, `otlp-shared.ts`
- `apps/api/src/modules/runtime/runtime.otlp.service.ts`, `delivery.usage-records.ts`

## Requirements

### 1. Sessions that a person starts

The hooks already receive the session id, `transcript_path` and, for sub-agents, `agent_transcript_path`. `hook-normalize.ts` reads both.

- Find out first which interactive sessions the daemon already tracks with a `nativeRef`, and write it in the report. Close the gap, and do not build a second tracker.
- When a session is registered or updated through a hook, its execution gets the native reference, and the daemon keeps the session file's folder in its local state. The path stays on the machine.
- The daemon reads the usage of these sessions on the schedule it uses for workers, and once more after `SessionEnd`. When no end arrives, use the existing rule for ended sessions.
- A native session can move from one execution to the next, for example after `projects_session start --issue`. Keep each execution's native reference, so that the owner rule of Phase 2 can divide the session by time.
- The same path works for Codex and OpenCode hooks where they give a session id.

### 2. Rex workers

`captureUsage` in the forwarder needs `entry.nativeRef`. When a worker ends without one, use the session id from the launch command, then the hook registration of the same execution. If all are missing, send `fileMissing: true` and log the tool and the execution. Test each way.

### 3. Switch telemetry on for launched Claude sessions

Add these variables to the environment of a launched Claude session:

| Variable | Value |
| --- | --- |
| `CLAUDE_CODE_ENABLE_TELEMETRY` | `1` |
| `OTEL_LOGS_EXPORTER` | `otlp` |
| `OTEL_METRICS_EXPORTER` | `none` |
| `OTEL_EXPORTER_OTLP_LOGS_PROTOCOL` | `http/protobuf` |
| `OTEL_EXPORTER_OTLP_LOGS_ENDPOINT` | `runtimeOtlpEndpoint()` |
| `OTEL_EXPORTER_OTLP_LOGS_HEADERS` | The observer credential, in the form that `requireRuntimeObserver` expects |
| `OTEL_LOGS_EXPORT_INTERVAL` | `60000` |
| `OTEL_LOG_USER_PROMPTS`, `OTEL_LOG_ASSISTANT_RESPONSES`, `OTEL_LOG_TOOL_DETAILS`, `OTEL_LOG_TOOL_CONTENT`, `OTEL_LOG_RAW_API_BODIES` | `0` |

- Only when `usage.tracking` is on for the project, the launch has an observer credential, and the API reports that it accepts OTLP.
- Not when the person already uses telemetry: `CLAUDE_CODE_ENABLE_TELEMETRY`, any `OTEL_*EXPORTER` or any OTLP endpoint is set in the environment or in the account's `settings.json`. Their setup stays as it is. Read only those names from the settings file.
- `OTEL_EXPORTER_OTLP_LOGS_HEADERS` joins `MANAGED_TELEMETRY_VARS`. Its value never reaches a log, an error or `--json` output.
- One request per minute and session is the limit for the API, because each one costs compute time. Do not lower the interval.
- Check the names against the [monitoring page](https://code.claude.com/docs/en/monitoring-usage).
- Interactive sessions get no telemetry in this phase. It would need a change to the person's own settings.

### 4. Read the events

`mapClaudeScope` maps no log records today. Map `claude_code.api_request`, also under the short name `api_request` in `event.name`. Count everything else as before.

| Field | Attribute |
| --- | --- |
| `requestKey` | `claude:<request_id>`; an event without `request_id` is skipped and counted |
| `source`, `grain` | `telemetry`, `request` |
| `inputTokens` | `input_tokens` + `cache_read_tokens` + `cache_creation_tokens` |
| `cachedInputTokens` | `cache_read_tokens` |
| `cacheWrite5mTokens`, `cacheWrite1hTokens` | `cache_creation_5m_tokens`, `cache_creation_1h_tokens`; when both are 0 or missing and `cache_creation_tokens` is above 0, both are null and the total goes to five minutes only if no session file gives the split |
| `outputTokens` | `output_tokens`; null when `request_status` is `cancelled` or `failed`, because it can be an estimate |
| `speed` | `fast`, and `normal` as `standard` |
| `harnessEstimate` | `cost_usd_micros` ÷ 1,000,000, else `cost_usd` |
| `querySource` | `repl_main_thread` and `sdk` are `main`; a name that starts with `agent.` or an event with `agent_id` or `agent.name` is `subagent`; the rest is `background` |
| `nativeAgentId` | `agent_id` |
| `rawModel`, `nativeSessionId` | `model`, `session.id` |

- Numbers can arrive as text. Accept both, and refuse negative and fractional counts.
- For the unsplit write: store the total in `cacheWrite5mTokens`. When a session file later gives the split, the merge must not keep the larger five-minute value. Treat the two write counts as one pair: a pair with a one-hour part from a session file replaces the pair from telemetry. Extend the merge rule and its SQL.
- The handler passes the records to the function that stores a batch in Phase 2, for the execution of the observer's credential. The credential's execution decides, not an attribute in the event.
- The events do not also create `ModelCall` rows when the live tap reports the same request.
- An unsupported version of Claude Code keeps today's behaviour: counted, not mapped.

### 5. Background requests

A request that only telemetry reports, such as a compaction or a title, has `querySource` `background`. It counts in the execution's total. The state stays `complete`, and the harness total check now includes it.

## Constraints

- No prompt, answer, command, path or tool name is sent or stored.
- Switching telemetry on must never stop a launch. A failure leaves it off and writes one line.

## Out of scope

Codex telemetry, spans, and metrics.

## Verification

- An OTLP request with `api_request` events as JSON and as protobuf, built from the attributes above. Then the same request from a session file, in both orders: one record, the split from the file, the estimate from telemetry.
- An event that names another session or execution in its attributes is stored for the credential's execution.
- The environment: tracking off, no credential, existing telemetry in the environment and in the settings, and a normal launch. The header value appears in no output.
- Hooks: a session registered by hand is read and ends `complete`; two executions of one session get their own requests.
- Rex: native reference present, from the command, from the hook, and missing.
- Typecheck of `sdk`, `cli` and the API.

## Deliverables

The code, the tests, a changeset, and `plans/ai-usage-accounting/reports/07-request-telemetry-and-interactive-sessions.md`. State in the report that no event of a real Claude session was available, so the orchestrator checks one after the release.
