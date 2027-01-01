---
title: Report of the phase on safe setup and working checks
---

Issues: PROJ-1583, PROJ-1582, PROJ-1585, PROJ-1588, PROJ-1587, PROJ-1589, PROJ-1592, PROJ-1610, PROJ-1611, PROJ-1612

## Summary

All ten faults of the Brief were still true and are repaired. Nothing is committed.

One thing needs attention first: the existing `connect` tests rewrote the real Claude Code settings of this machine during a test run. The file was restored. See "What happened on this machine".

## Faults

| Issue | Cause found | Repair |
| --- | --- | --- |
| PROJ-1583 | `parse` of `jsonc-parser` repaired errors silently. | `parseJsonConfig` refuses the file and names the line, also for YAML and TOML. `eight76 setup` goes on with the other tools and ends with 1. |
| PROJ-1582 | An entry with one command of ours was removed whole. | Only our commands leave an entry. Settings beside the events inside `hooks` are kept too; they were dropped before. |
| PROJ-1585 | `editedPaths` read only `tool_name` and `tool_input`. | `readToolCall` in `hook-call.ts` reads every form, for both checks, and refuses in the form of the tool. |
| PROJ-1588 | 300 ms for the whole input, and a parse of all of it with each part. | Waits for the end or a closed document, 300 ms when nothing arrives and 1.5 s in all otherwise. |
| PROJ-1587 | `path-check` loaded the whole command line, then the daemon barrel with `zod`. | Routed in `bin.ts`; imports `@876/projects/agent-daemon/client` and `/protocol` alone. |
| PROJ-1589 | One entry of ours, or the word "hook", was enough. | `missingHooks` compares with what setup would write; doctor names each missing part. |
| PROJ-1592 | The command pointed into `dist/`. | `cli/bin/eight76.js` loads the build, and says what to run without one. |
| PROJ-1610 | Read, change and write without a lock or a comparison. | One lock for each process id for every writer, and `updatePidEntry` takes the conversation of the caller. |
| PROJ-1611 | Any flag before `rc` made it look like the subcommand. | The flags of Claude Code that take one value or a list are listed. |
| PROJ-1612 | The registry did not know the servers that the observer knew. | `isSharedHost` knows `codex app-server` and `opencode serve`; the observer asks it. |

To-do entries that are not valid: already skipped, nothing changed, as the Brief says.

## After the review

- A call with `toolName`, `toolInput` or `input`, and `sessionId` reached the path check before this phase and then passed unchecked. Both checks read these names again; Grok sends them.
- `remote-control` behind a list flag stays one chat: Claude Code 2.1.358 takes the word as a value of the flag and says that the line starts a session, not the server (run without a login).

## Forms of the tools

Read 2027-01-01.

| Tool | Page | Call | Refusal |
| --- | --- | --- | --- |
| Claude Code | code.claude.com/docs/en/hooks | `tool_name`, `tool_input` | `hookSpecificOutput` with `permissionDecision: deny`, exit 0 |
| Codex | learn.chatgpt.com/docs/hooks | the same; patches in `tool_input.command` | the same |
| Gemini CLI | geminicli.com/docs/hooks/reference | `BeforeTool`, `mcp_<server>_<tool>` | `{"decision":"deny"}` |
| agy | antigravity.google/docs/hooks | `toolCall.name`, `toolCall.args`, `conversationId` | `{"decision":"deny"}`, exit 0; any other code lets the call through |
| Cursor | cursor.com/docs/hooks | not read: it redirects to docs.grok.com, which was not followed | setup installs no check for Cursor |

## My own decisions

- The path check refuses with a JSON answer and exit 0 for every tool. It used exit 2 before, which agy ignores.
- The agy hook page names `write_file` and `edit_file` with the key `Path`. The installed `agy` 1.6.7 also still names the older tools, so the matcher and the check know both. The example in `mcp/templates/hooks/agy` follows.
- Comments and trailing commas are accepted in every JSON config. Nothing is lost by it.
- `jsonc-parser` writes `[12]` when it removes the last item of `[1,2]`. Its removal is not used any more; `config-file.ts` has its own. Without this, a second setup could have written a broken settings file.
- Setup now edits only what differs, so comments elsewhere stay.
- A config that cannot be read for another reason than being absent now stops setup. It was taken as absent and overwritten.
- The repair at the start of a session (`sync.ts`) already refused a file that does not parse. It now writes with the same backups and in one step.
- The lock of the registry is per process id, not per session: the late hook and the new conversation are two sessions of one process.
- A hook under a shared server finds no process of its own, so the T3 detection now starts at the hook itself.
- `staleHooks`, `lacksRecordCheck` and `hooksPresent` are deleted; `missingHooks` covers them.

## Codex threads without an entry

Shown by reading the code, not with a running app server. Work authorization takes the thread id of each request (`mcp/src/work-session.ts`), hooks take `session_id` of each call, and shell commands have `CODEX_THREAD_ID`. None of these reads the registry. An MCP server shared by threads no longer takes a default session from the entry of whichever thread registered last, so a call there names its session.

## Files outside the Scope

- `cli/src/config-file.ts`, `cli/src/hook-call.ts`, `cli/bin/eight76.js`: new.
- `cli/src/sync.ts`, `cli/src/cli.ts`, `cli/src/integration/commands.ts`: writer, removed route, the loop of setup.
- `cli/src/daemon/observer.ts`, `cli/src/daemon/harness-integration-inventory.ts`: callers.
- `mcp/src/handlers.ts`: new argument of `updatePidEntry`.
- `sdk/package.json`, `sdk/public-exports.json`: two exports.
- `mcp/templates/hooks/agy/hooks.example.json`.

`mcp/package.json` needed no change.

## Checks

Every run went through `eight76 heavy`; the test runs unset `CLAUDE_CONFIG_DIR`. The first five rows are of the finished tree, except the `mcp` tests.

| Command | Result |
| --- | --- |
| `cli`: `vitest run src/integration src/path-check-hook.test.ts src/record-check-hook.test.ts src/hook-stdin.test.ts src/bin.test.ts src/sync.test.ts src/daemon/observer.test.ts src/delegation.test.ts src/daemon/harness-integration-inventory.test.ts` | 25 files, 353 tests passed |
| `sdk`: `vitest run src/agent-lineage.test.ts src/boundaries.test.ts src/publication.test.ts` | 3 files, 62 tests passed |
| `pnpm typecheck` in `sdk`, `cli` and `mcp` | passed |
| `eslint` on the changed `.ts` and `.js` files | 0 errors, 1 warning that `HEAD` has too (`readFile` unused in `agent-lineage.test.ts`) |
| New tests against the code of `HEAD` | `cli`: 5 of 8 fail (missing comma, comments, shared entry, call in two parts, agy edit). `sdk`: 5 of 47 fail (two `rc` rows, two servers, the late update) |
| `mcp`: `vitest run src/live-native-session.test.ts src/handlers.delivery.test.ts src/gateway/session.test.ts` | 112 passed; only test typing and the imports of `path-check` changed after it |
| `pnpm install --offline --frozen-lockfile --ignore-scripts` in a clean copy | `HEAD` warns `Failed to create bin … eight76`; this phase does not |
| `eight76 setup --yes` twice with the built command in a temporary home | second run changes no byte of 12 files |
| Recorded calls against the built command | refused in the form of Claude Code, Codex and agy; record check also of Gemini CLI; no input ends after 370 ms |

The test of the missing hook has no old form: the function is new. The test of the late update fails on `HEAD` also because the signature changed. `pnpm generate` was not run; no check here needs it.

Not run: the whole repository, database tests (the phase has none), the refusals in the real tools, and `prettier` on the nine changed files that were not formatted in `HEAD`.

## Timing

Median of 20 runs on this machine (16 cores, load about 20), `node <cli> hook <check>` with an empty temporary home, so with no daemon to answer.

| Build | `path-check` | `record-check` |
| --- | --- | --- |
| Code of `HEAD` | 1182 ms | 85 ms |
| This phase | 97 ms | 81 ms |
| This phase through `cli/bin/eight76.js` | 90 ms | 83 ms |

## What happened on this machine

My first run of the CLI tests included `connect.test.ts` with `CLAUDE_CONFIG_DIR=/root/.claude` set. At 14:05:07 it changed every hook command in `/root/.claude/settings.json` from `eight76 …` to `npx -y eight76 …`. The new writer had saved the earlier file. I compared the two, which differed only in that prefix, restored the earlier file byte for byte and gave the older backup its name back. Later test runs unset the variable. The cause is older than this phase and is the urgent entry of the findings.

At 15:05:53 somebody else changed that file again, adding a hook `/usr/local/bin/876-subagent-reminder` and keeping the restored version as `settings.json.bak-20270101`. I left it as it is. Until the test is repaired, any worker that runs it with this variable set rewrites the file in the same way.

## 876 Projects

The 876 tools (`projects_context`, `projects_session`, `execution.report`) were not available in this session: a search for them found nothing. I worked from the Brief file in the plan folder, and no execution report is filed. This file stands for it.

## What is left

- The orchestrator tries the refusals in the real tools. I tried them with recorded calls against the built command and a stand-in daemon.
- After the release, run `eight76 setup` on each machine: doctor will report the agy hooks as incomplete until then.

## Known limitations

- The read of the input (up to 1.5 s) and the question to the daemon (up to 1 s) can together pass the 2 s limit of the check hook, when both are slow. The tool then lets the call through.
- Under `codex app-server` and `opencode serve`, a hook registers no process and does not start the daemon.
- A newer Claude Code flag that takes a value, and is not in the list, hides a `remote-control` subcommand that follows it.
- Setup installs no hooks for Codex at all, so "one of our hooks is missing for Codex" cannot happen; the doctor test uses agy. See the findings.
