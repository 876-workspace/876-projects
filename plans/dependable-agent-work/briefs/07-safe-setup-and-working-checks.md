# Safe setup and working checks

Issues: PROJ-1583, PROJ-1582, PROJ-1585, PROJ-1588, PROJ-1587, PROJ-1586, PROJ-1589, PROJ-1592, PROJ-1610, PROJ-1611, PROJ-1612. Report: `reports/07-safe-setup-and-working-checks.md`.

## Objective

Setup never costs a person a setting, and each check works in every tool it is installed for.

## Scope

- `cli/src/integration`: `setup.ts`, `hook-config.ts`, `hook-run.ts`, `doctor.ts`, `hook-normalize.ts`
- `cli/src/path-check-hook.ts`, `record-check-hook.ts`, `hook-stdin.ts`, `bin.ts`
- `sdk/src/agent-lineage.ts`
- `cli/package.json`, `mcp/package.json`

## Faults to repair

| Issue | Fault | Where | What is wrong | Wanted |
| --- | --- | --- | --- | --- |
| PROJ-1583 | Settings lost when setup meets a syntax error | `cli/src/integration/setup.ts:347`, `applyHooks`, and `applyMcpEntry` | The parser recovers from errors without saying so, and the result is written back. | Setup refuses the file and names the line, as it does for YAML. |
| PROJ-1582 | Own hook of a person removed by setup | `cli/src/integration/hook-config.ts:168`, `isOursNested`, and `mergeHooks` | An entry counts as ours when one of its commands is ours, and the whole entry goes. | Only our command is replaced. |
| PROJ-1585 | Edits of claimed files not seen in agy | `cli/src/path-check-hook.ts:47`, `editedPaths` | It reads `tool_name` and `tool_input`. agy sends `toolCall.name` and `toolCall.args`. | The edit is refused in the form that agy understands. |
| PROJ-1588 | Checks skipped when a tool sends its call slowly | `cli/src/hook-stdin.ts:4` | It parses what has arrived, fails and says nothing. It also parses the whole text again with each part. | The check waits for the end of the input within its own time limit. |
| PROJ-1587 | Slow start of the check before each edit | `cli/src/bin.ts` and `cli/src/cli.ts`, `hook path-check` | It loads the whole command line. The record check takes 62 milliseconds on the same machine. | Under 150 milliseconds. |
| PROJ-1586 | Notices lost for a list with an invalid to-do | `cli/src/integration/hook-run.ts:610`, `sentTodoList` | The list is cast and not checked, and an entry that is null throws. | The entry is skipped and the notices are shown. |
| PROJ-1589 | Doctor satisfied with incomplete hooks | `cli/src/integration/setup.ts:370`, `hasHooks`, and `hook-config.ts:307`, `hooksPresent` | For OpenCode any file with the word hook is enough, and for the others one entry of ours. | Doctor compares with what setup would write and names what is missing. |
| PROJ-1592 | Missing command after a first install | `cli/package.json:10`, used by `mcp/package.json:32` | The command points to `dist/cli.js`, which exists only after a build. | The command points to a file in Git, or the link is not made. |
| PROJ-1610 | Late hook able to restore an ended conversation | `sdk/src/agent-lineage.ts:409`, `updatePidEntry` | It reads the entry, changes it and writes all of it, without a lock and without comparing the conversation. | The entry changes only when it still belongs to the conversation of the hook. |
| PROJ-1611 | Chat with the name rc taken for a server | `sdk/src/agent-lineage.ts`, `isSharedHost` | A value of a flag cannot be told from the subcommand. | Flags with a value are known. |
| PROJ-1612 | Registry entry shared by the threads of a Codex app server | `sdk/src/agent-lineage.ts`, `isSharedHost`; `cli/src/daemon/observer.ts:128` | The observer knows `codex app-server` and `opencode serve` as servers of many sessions, and the registry does not. | Such a server never has an entry of its own. |

Confirm each one in the code first. Where an entry is not true any more, write that in the report and change nothing for it.

## Current code

- `applyHooks` uses `parse` of `jsonc-parser`, which repairs errors silently, and writes the result back.
- `mergeHooks` removes each entry for which `isOursNested` is true. The plan `dependable-agent-tools` already takes only its own command out of an entry for the old record check. That code is the pattern.
- `hook-normalize.ts` already reads `toolCall` of agy for other hooks. `editedPaths` does not use it.
- The record check is routed in `bin.ts` before the command line loads, and answers agy with `{"decision":"deny"}`.

## Target design

1. `parse` collects its errors. A file with one is not written: setup names the file, the line and the error, goes on with the other tools and ends with a code other than 0. Comments and trailing commas that the tool itself allows are no error. The same holds for `applyMcpEntry` and for the repair at the start of a session.
2. Before each write, a copy of the present file goes to `.876-backup`, and the last five are kept. The write goes to a temporary file first and then takes its place, with the same rights and the same link.
3. `mergeHooks` takes only our commands out of an entry and keeps the rest of it. An entry with nothing left goes.
4. `editedPaths` and the record check read a call through one function that knows the form of each tool. The refusal is written in the form of the tool: look at the pages of agy, Codex, Gemini CLI, Cursor and Claude Code, and name them with the date in the report.
5. `readHookStdin` waits for the end of the input or a whole document, up to 1.5 seconds when something has arrived and 300 milliseconds when nothing has. It does not parse the whole text with each part.
6. `path-check` is routed in `bin.ts` and loads only what it needs.
7. `sentTodoList` drops entries that are not objects with a title.
8. `hasHooks` compares with what setup would write for that tool and returns the missing parts. Doctor names them.
9. The command of the package points to a small file in Git that loads the built one, and says what to run when that is missing.
10. `updatePidEntry` changes an entry only under the lock of the session and only while it still names the conversation of the hook.
11. `isSharedHost` knows which flags of Claude Code take a value, and treats `codex app-server` and `opencode serve` as servers of many sessions. Show first that the tools of a Codex thread find their own session without the entry.

## Tests to write

| Case | Expected |
| --- | --- |
| A settings file with a missing comma | Unchanged, the line is named, the other tools are set up |
| A file with comments | Set up, comments kept |
| Our command and `my-lint` in one entry | `my-lint` stays, also after a second run |
| An edit of a claimed file in the form of each tool | Refused in the form of that tool |
| A call that arrives in two parts, 400 milliseconds apart | Checked |
| Nothing arrives | The check ends after 300 milliseconds |
| `tasks: [null, {"title":"a","status":"pending"}]` | The notices are shown |
| One of our hooks is missing for Codex | Doctor names it |
| `pnpm install` in a fresh clone | No warning about the command |

## Acceptance criteria

- [ ] `path-check` takes under 150 milliseconds as the median of 20 runs on your machine; the report has both numbers.
- [ ] A second `eight76 setup` changes no byte.
- [ ] Each fault of the table is repaired, or the report says why not.

## Verification

The tests of `cli/src/integration`, `path-check-hook`, `record-check-hook`, and the typecheck of `cli` and `mcp`. Try the forms of the tools with recorded calls; the orchestrator tries them in the real tools.
