# Command line and MCP

## Objective

`eight76 live` and the MCP operation `session.live` read the live records, one level at a time, as short text or as the JSON of the API. The old nested shape and its route are removed.

Read `../guidance/02-worker-setup.md` first: where to work, what you may run and what other workers hold.

## Built beside the API phase

This phase starts on 2026-12-26 with only the contract (Phase 2) in the branch. Another worker builds the API (Phase 3) at the same time.

- Write everything against the SDK client `projects.live` and the types of `sdk/src/types/live-records.ts`, with a fake client in the tests.
- Change nothing in `apps/api`. Do not delete `sdk/src/live-view.ts`, `liveAgentSchema`, `agentSessions.live` or the old route, although the table below names them: the API still uses them. The orchestrator removes them after Phase 4.
- The type stays `LiveAgentRecord`. Read `LiveAgent` below as that name. Do not rename it.
- Another worker builds the browser data (Phase 6) at the same time, in `src/` and one new SDK file, `sdk/src/live-order.ts`. Do not touch those.

## Scope

| File | Change |
| --- | --- |
| `sdk/src/live-text.ts` | New: the text of each level |
| `cli/src/live-command.ts`, `cli/src/cli.ts` (lines 563 and 3186), `cli/README.md:208` | The command |
| `mcp/src/agent-session-tools.ts` (lines 584, 660 to 725) | The operation |
| `sdk/src/live-view.ts`, `sdk/src/live-view.test.ts` | Delete |
| `sdk/src/resources/agent-sessions.ts` (lines 385 and 470) | Delete `liveAgentSchema` and `live` |
| `apps/api/src/modules/agent-sessions/agent-session.live.ts` and its test, `agent-session.routes.ts:113`, `agent-session.controller.ts:84`, `agent-session.schemas.ts:186` | Delete the old route |
| `.changeset/compact-live-view.md` | Say what is true now |

Phase 3 must be in your branch. Phase 4 is only needed for `since`: if it is not merged yet, start from its branch.

## Current behaviour

- `commandLive` prints `formatLiveLines`, or with `--json` only the array inside the answer.
- `session.live` takes `team` and `machine`, and returns `{ agents }`.
- `mcp/src/gateway/read.ts:84` (`pagingFor`) maps the `cursor` of `projects_read` to an input named `starting_after`, and `nextCursorOf` finds the last id of a list with `has_more`. The new format fits both without a change there.

## Requirements

### 1. Text

`sdk/src/live-text.ts`, one line for each record, no line break inside:

```ts
export function formatLiveOrchestrators(list: LiveList<LiveOrchestrator>): string
export function formatLiveAgents(list: LiveList<LiveAgent>): string
export function formatLiveTodos(list: LiveList<LiveTodo>): string
export function formatLiveChanges(list: LiveCursorList<LiveOrchestrator | LiveAgent | LiveDeleted>): string
```

```text
agex_01a2… running idle PROJ-1356 Merge the finished My Work and command li… [claude-code, claude-opus-5-6, low, claude3] agents 5 running, 10 queued, 20 finished; todos 3/7 Review the short reads
agex_01a3… queued PROJ-1357 Size check [MACHINE_AT_CAPACITY]
[x] Read the Brief
[>] Write the tests
[ ] Write the report
```

- Print the full id: it is what the reader types next. The example is shortened for this page.
- The health is printed only when it is not `active`. The state is always printed.
- Titles are cut to 48 characters and the current todo to 36, with `liveText`.
- Counts of zero are left out, and so is a part without a value.
- An agent whose parent is not the orchestrator ends with `under <parent id>`.
- A skipped todo is `[-]`. A deleted record is `<id> gone`.
- `has_more` adds the last line `More: continue after <last id>.`
- An empty list is `No agents running.`, `No agents.` or `No todos.`; for changes `Nothing changed.`
- Expanded records do not change the text.

The first level of the 6 orchestrators of the plan's example is at most 1,500 characters.

### 2. Command

```text
eight76 live [--team] [--project <id>] [--machine <machineId>] [--harness <name>]
eight76 live <id> [--state <state>]... [--todos]
Both: [--limit <n>] [--after <id>] [--expand <path>]... [--json]
```

| Call | Request |
| --- | --- |
| `live` | `live.orchestrators.list` |
| `live <orchestrator>` | `live.orchestrators.agents` |
| `live <agent>` | The answer above is `live/not-found`, so `live.agents.todos` |
| `live <id> --todos` | `live.agents.todos` at once |

- `--state`, `--after` with an agent's id, and `--expand` that do not fit the level: print the usage and return 2. The SDK's constants are the list of allowed values.
- `--json` prints exactly the list object of the API, `JSON.stringify(result.data, null, 2)`, and nothing else on standard output.
- An unknown option, or an option without its value, prints the usage and returns 2. A failed request prints its message and returns 1. Both stay as today.
- `live/not-found` for both requests prints: "No live agent <id>, or you cannot read its Project."

### 3. MCP operation

`session.live` keeps its name, its feature `liveSessions` and its right `execution.self.read`. Its inputs, all optional:

| Input | Meaning |
| --- | --- |
| `scope`, `project`, `machine`, `harness` | Level 1, as in the API |
| `orchestrator` | Its agents |
| `agent` | Its todos |
| `state` | List of states, only with `orchestrator` |
| `since` | Changes, alone, with the level 1 filters or with `orchestrator` |
| `limit`, `starting_after`, `expand` | As in the API |

`team` is removed: `scope: "team"` replaces it. Inputs that do not fit together are refused with a message that names both. The text is the text of the command line, plus a last line `cursor <cursor>` when the list has one. `structuredContent` is the list object itself, without a wrapper. Describe the levels in one sentence of the operation's description, so that an agent asks for a level and not for everything.

Update the descriptions that `projects_describe` shows. `mcp/src/operations/catalog.ts:1563` stays as it is.

### 4. Removal

Delete the files and parts named under Scope, then rename `LiveAgentRecord` to `LiveAgent` everywhere. Move `ownerOf` and `nameOwners`, which Phase 3 uses, from `agent-session.live.ts` into `live-record.service.ts`. `rg "toLiveView|formatLiveLines|agentSessions\.live|agent-sessions/live"` finds nothing outside `plans/`.

Keep what the deleted API test protects: each case of `agent-session.live.test.ts` has a counterpart in the tests of Phase 3. Name it in the report. The case "keeps every running agent past the session list limit" needs one too.

## Constraints

- No alias for the old option or the old shape.
- `eight76 live` is not the only reader: `cli/src/daemon/independent.ts:137` lists sessions with `agentSessions.list`. Leave it.

## Out of scope

`session.list`, `eight76 children` and `eight76 wait`.

## Verification

Tests to write or change:

- `sdk/src/live-text.test.ts`: the example of 6 orchestrators within 1,500 characters, with ids of real length; a queued agent; an agent under another agent; `has_more`.
- `cli/src/live-command.test.ts`: which request each form of the call makes, with a fallback to todos; `--json` equals the API object; the refused options of today.
- `mcp/src/agent-session-tools.test.ts:1124`: the case for `session.live` with the new answer; two inputs that do not fit together; through `projects_read`, a second page with `cursor`.

Commands: `vitest run` for the changed files and for `mcp/src/operations/registry.test.ts` and `mcp/src/gateway`, then the typecheck of `@876/projects`, `@876/projects-api`, `@876/agent-runtime` and `@876/projects-mcp`.

## Deliverables

The code, the tests, a changeset for the four packages (minor), and `plans/live-view-data/reports/05-command-line-and-mcp.md`.
