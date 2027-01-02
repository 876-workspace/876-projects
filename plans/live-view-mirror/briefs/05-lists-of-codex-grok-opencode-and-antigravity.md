# Lists of Codex, Grok, opencode and Antigravity

Issues: PROJ-1814, PROJ-1664, PROJ-1815, PROJ-1816, PROJ-1540. Report: `reports/05-lists-of-codex-grok-opencode-and-antigravity.md`. Follow D01.

## Objective

Each of the four tools has a `ToolSource`, and a launched worker and a manual session of each show their steps.

## Scope

- `cli/src/daemon/mirror/sources`
- `cli/src/integration/connect.ts`, `doctor.ts`, `hook-config.ts`, `hook-normalize.ts` (`mapNativeTodos` only)
- `sdk/src/ai-catalog/seed/harnesses/launch-profiles.ts`
- `cli/src/daemon/taps`: the to-do parts of the stream readers
- `apps/api/src/modules/agent-sessions/live-record.mapper.ts`: `supportsNativeTodos`

## Sources

Read on hz-main on 2027-01-02. The lead puts sample files without private text into `cli/src/daemon/mirror/sources/__fixtures__`, with a `README.md` that says what was settled and what was not. Where a point is still open, build the way that the README names and list it in the report.

| Tool | List | Key | State |
| --- | --- | --- | --- |
| Grok 1.0.122 | `~/.grok/sessions/<folder>/<session>/resources_state.json`, `state["grok_build.Todo"].todos`, an object of `{ content, priority, status }` | The name in the object | Seen. Order: that of the object, compared with the last `plan` update in `updates.jsonl` |
| opencode 1.18 and 1.19 | table `todo` in `opencode.db`: `session_id, content, status, priority, position` | `position` | Seen. Version 2 may leave it out; to settle on powerhouse |
| Codex 0.169 to 0.180 | None while the plan tool is off. With it, `codex exec --json` prints items `todo_list` with `{ text, completed }`. The app server sends `turn/plan/updated` with the whole plan | Position | To settle: whether the session file under `~/.codex/sessions` holds the plan for a chat |
| Antigravity 1.6.7 | Calls of `update_steps` in `brain/<conversation>/.system_generated/logs/transcript.jsonl`. `steps` can be a list written as text | Position | Seen in the transcript. To settle: the stream and the hook |

Folders differ between accounts: `GROK_HOME`, `CODEX_HOME`, the home folders `agy2-home` to `agy4-home`, and `opencodeDataDir()` in `session-artifacts.ts`. Take them from the process, as `accountInstance` does.

## Target design

1. **Grok** `sources/grok.ts`: the file above. A missing key is absent. Status `completed`, `in_progress`, `pending`, `cancelled`. Activity and model from the end of `events.jsonl` (`tool_started`) and `summary.json` (`current_model_id`, `reasoning_effort`).
2. **opencode** `sources/opencode.ts`: open read only, with the busy timeout, as `usage-opencode.ts` does, and keep one connection for each database. Places: the database and its `-wal` file. A session is found by its native id. A missing table is absent.
3. **Codex** `sources/codex.ts`:
   - Setup writes `[tools.update_plan]` with `enabled = true` to the configuration of each Codex profile, keeps what stands there, and `doctor` names a profile without it. A launch passes the same with `-c tools.update_plan.enabled=true`.
   - A worker takes the list from its stream; `taps/codex-stream.ts:182` reads it already and now gives it to the source instead of a hook.
   - A chat takes it from the session file if step one finds it there. Otherwise the `PostToolUse` hook for `update_plan` hands the whole plan to the service, and the source keeps it in `~/.876/mirror/<native id>.json`. This is the only tool that may depend on an event. The report says so, and the card shows `hand` or `tool` truthfully.
   - Add the `hooks` of Codex to its launch profile, with the events that `learn.chatgpt.com/docs/hooks` lists (PROJ-1664).
4. **Antigravity** `sources/antigravity.ts`: the last `update_steps` from the end of the transcript, as with `TodoWrite` in Phase 3. `mapNativeTodos` parses `steps`, `todos`, `plan` and `items` also when they are text with a JSON list, and answers null for other text.
5. **Server.** Replace the list of names in `supportsNativeTodos` by `liveCapabilities.todos` of the launch profiles, and set it for Grok.
6. A tool without a source is `absent`, so a list by hand counts.

## Tests to write

For each tool, on its fixtures: read, one change, an empty list, a missing file, a broken file (unreadable). In addition:

| Case | Expected |
| --- | --- |
| Setup on a Codex configuration with comments and an own `[tools]` table | Only the one key is added, a second run changes nothing |
| `steps` as a list and as text | The same to-dos |
| A locked opencode database | Unreadable for that pass, no change |
| Two accounts of Grok with a session each | Each from its own folder |

## Constraints

- Never write into the files of a tool, except the one configuration key.
- Accounts can be out of usage: see `eight76 usage snapshot --refresh`. A tool that cannot be tried is "not run" in the report, with the account and the time of its reset, and Phase 7 tries it again.

## Acceptance criteria

- [ ] Each source reads its sample files, and the report names each point that only a run with the real tool can prove. The lead does these runs.

## Verification

The tests of `cli/src/daemon` and `cli/src/integration`, `eight76 doctor` on both machines, and the typecheck of `cli`, `sdk` and `apps/api`.

## Switching a tool to mirrored

`MIRRORED_HARNESSES` in `sdk/src/session-states.ts` (from Phase 6) names the tools whose sessions are marked as out of date when the machine does not confirm them. Add each tool there together with its source, and not before.

## Every tool can be the orchestrator

The mirror and the check know only Claude Code today, in four places outside the folder of the sources. These files belong to this phase too:

- `mirror/sessions.ts`: `isClaude` decides which processes are listed, `locate` knows only the folders of Claude Code, and `harness` is set to `claude-code`. Each source now says how its sessions are found, and the list takes chats, orchestrators and workers of every tool with a source.
- `cli/src/daemon/index.ts` and `cli/src/check-live-view.ts` each build `createClaudeSource` alone. Make one function that gives all sources, and use it in both, so that the check can never read fewer tools than the mirror.
- `taps/runner.ts`, `mirrored`: reads the same list of tools in place of the name `claude-code`.

`listWithoutSource` stays for a tool that gets no source. A session in it is printed as "not compared", and the last line of the check counts these.

| Case to test | Expected |
| --- | --- |
| An orchestrator in each of Codex, Grok, opencode and Antigravity, with a worker of Claude Code under it | Its own list and activity arrive, the worker stays under it, and the check compares both |
| An orchestrator in Claude Code with a worker of each other tool | The same |
