# Calls while 876 is slow or unavailable

## Objective

An agent is never held for long by 876 Projects, and is told plainly to carry on when it is unavailable.

## Scope

- `mcp/src/request-guard.ts`, `mcp/src/server.ts`, `mcp/src/http.ts`, `mcp/src/format.ts`
- `sdk/src/request-timeout.ts`, `sdk/src/http.ts`, `sdk/src/agent-tools/tool-timeout.ts`
- `cli/src/daemon/outbox.ts`, `offline-executions.ts`, `cli/src/integration/hook-run.ts`, `hook-client.ts`
- The tests beside these files

Read `../plan.md` and `../decisions/D07-behaviour-when-876-is-unavailable.md` first.

## Requirements

### 1. Time limits per kind of call

`createRequestGuard` gives every tool 50 seconds. Replace that with a limit by effect:

| Call | Limit |
| --- | --- |
| `projects_read`, `projects_context`, `projects_describe` | 12 seconds |
| `projects_write`, `projects_session` | 25 seconds |
| `projects_workflow` | 25 seconds, except the operations that need longer |
| `delegate.wait`, run finalize, plan import, docs publishing and any other operation that waits on purpose | Their own limit, as today |

Keep the long ones in one table beside the limits, taken from what the operations do today. `PROJECTS_MCP_TOOL_TIMEOUT_MS` still overrides everything. Retries inside the SDK stay within the limit of the tool.

A batch write of 25 items may run longer than 25 seconds. Give it 25 seconds plus 2 for each item after the first. When the limit is reached, report the items that finished, and mark the one in progress as "may have been saved".

### 2. Pause after repeated failures

Keep a small state in the MCP process:

| State | Meaning | Next |
| --- | --- | --- |
| Open | Calls go through | Two failures in a row: paused |
| Paused | Calls answer at once | After 60 seconds: one trial call |
| Trial | One call goes through, others answer at once | Success: open. Failure: paused for another 60 seconds |

Only a timeout, a network error or status 502, 503 or 504 counts as a failure. A refusal, a validation error or a missing record is an answer, and resets the count. Calls that need no API, such as `projects_describe` from memory, are never paused. Calls that wait on purpose do not count.

While paused the answer has the code `mcp/projects-unavailable` and this text: "876 Projects is unavailable. Carry on with your work and do not retry now. Mention it in your report. It will be tried again after HH:MM:SS." It is marked as not retryable.

The HTTP server serves many people, so its state is per API address, never per person, and holds no request data.

### 3. Hooks

A hook may take 10 seconds, and it runs on many tool uses. When the API failed for one hook, later hooks of that session skip the network for 60 seconds, keep their update in the existing outbox and exit at once. Use a file in the daemon folder, since each hook is its own process. A hook that must block, such as the record check, needs no network and still runs.

### 4. Offline launches

The daemon warns on every tick about an offline execution with no parent or Run (`still pending`). Warn once when it is found and once a day after that. After 7 days, close it as `lost` in the local store, with one last line that names the command to recover it. Keep its files.

## Constraints

- Never repeat a write by itself, unless it has an idempotency key.
- No new dependency.
- Texts are plain and short: agents act on them.

## Out of scope

The speed of the API.

## Verification

- `vitest run` on every test file you change and the existing tests of every file you change, with fake timers. No test waits for real seconds.
- Typecheck of `sdk`, `cli` and `mcp`.
- New tests cover each row of both tables, a batch cut short, two servers with different API addresses, and a hook that skips the network.

## Deliverables

The code, the tests and `plans/low-friction-agent-launches/reports/03-calls-while-876-is-slow-or-unavailable.md`.
