# Heavy commands in the background

## Objective

An agent can hand a heavy command to the machine, go on with other work, and read the result. A session that waits shows why.

## Scope

- `cli/src/heavy.ts`, `cli/src/daemon/remote-job.ts` (it already runs a command and keeps its output), `cli/src/daemon/index.ts`
- `sdk/src/agent-daemon/protocol.ts`
- `sdk/src/runtime/display-state.ts`, and the reader that sets the state in `apps/api/src/modules/delivery`
- `mcp/src/operations/catalog.ts` and the tool that lists heavy work

## Requirements

### 1. Command

| Command | Result |
| --- | --- |
| `eight76 heavy --background -- pnpm typecheck` | Prints an id and returns at once |
| `eight76 heavy result <id>` | State, exit code, peak memory, time, and the last 100 lines |
| `eight76 heavy result <id> --wait` | Returns when it ends. No polling: the daemon answers when it is done, for at most 10 minutes |
| `eight76 heavy cancel <id>` | Ends the command and its children |

- The daemon owns the process, so the command goes on when the session of the agent ends. It gets the working directory and the environment of the caller, without secrets in the stored record.
- The output goes to a file under `~/.876/daemon/heavy/<id>.log`, mode 0600, cut at 20 MB, and removed after 24 hours.
- A command in the background follows Phases 2 and 3 like any other.
- A command whose session ended goes on, but at most for 60 minutes.

### 2. States

Add two values to `executionDisplayStateSchema`: `waiting-memory` and `running-check`.

- The daemon sends them with the activity that `HeavyQueue.sendActivity` already writes. Use a typed field, not the text.
- A session in one of them is never `quiet`, stalled or idle, and does not count for the check of silent workers (`cli/src/daemon/engine.ts`, and `eight76 wait`).
- Labels: "Waiting for memory" and "Running a check".
- Search for each `switch` and each map over the display states in the SDK, API, MCP and web app, and add both values.

### 3. Agent tools

`projects_read` for the heavy work of a machine shows id, state, command, session and result. Look for the existing operation in `mcp/src/fleet.ts`, and extend it. Add no new tool.

## Constraints

- No model call while a command waits or runs.
- Off: `--background` works, without waiting for memory.

## Out of scope

The message that tells the agent about the result (Phase 7).

## Verification

- Tests: the command goes on after its caller ends, the output is cut, cancel ends the children, and `--wait` returns without a second request.
- A test that a waiting session is not reported as silent.
- The typecheck of `sdk`, `cli`, `apps/api`, `mcp` and the web app.

## Deliverables

The code, a changeset, and `reports/05-commands-in-the-background.md`.
