---
title: Findings of the phase on safe setup and working checks
---

Noticed while working on the phase. None of these is repaired, unless the entry says so.
Line numbers are those of the branch with this phase.

## Urgent

### `connect` tests write the real Claude Code settings

- **Where:** `cli/src/integration/connect.ts:117`, `detectTargets(env)` without `io.env`; `cli/src/integration/connect.test.ts`.
- **What is wrong:** with `CLAUDE_CONFIG_DIR` set, as in every Claude Code worker, the test keeps its temporary home but writes the hooks into the real `settings.json`. It changed all hook commands of this machine from `eight76 …` to `npx -y eight76 …`. Two tests of the file also fail for the same reason.
- **Wanted:** `configureHarnesses` passes `io.env` to `detectTargets`, and the tests give an empty one.
- **Seen:** ran it. The real file was restored byte for byte from the `.876-backup` of the run, and the older backup got its name back.
- **Sure:** certain. The code was the same before this phase.

## Others

| Where | What is wrong and who notices | Wanted | Ran or read | Sure |
| --- | --- | --- | --- | --- |
| `sdk/src/ai-catalog/seed/harnesses/launch-profiles.ts:118` | The Codex profile has no `hooks`, so `MATCHERS.codex` in `hook-config.ts` is never installed. A Codex user gets no path check, no record check and no to-do sync from setup, and doctor says nothing. | A hooks entry for Codex, or the dead matchers removed. | Ran: setup reports `codex: … hooks n/a`. | Certain. Not confirmed: whether it is meant; no Decision names it. |
| `cli/src/integration/hook-run.ts`, case `session-end` | `removePidEntry` does not compare the conversation, so a late `SessionEnd` of the old conversation can delete the entry of the next one after `/clear`. | Remove only the entry of the ending conversation, under the same lock. | Read. | Likely. |
| `mcp/src/agent-session-tools.ts:1358`, `syncRootPidEntry` | Reads the entry, then writes all of it. A conversation change between the two is undone, as in PROJ-1610 but from MCP. | `updatePidEntry` with the conversation of the entry. | Read. | Likely. |
| `sdk/src/agent-lineage.ts`, `runsRemoteControl` | `node …/claude-code/cli.js remote-control` is not seen as a server: the script path is the first plain word. It was not seen before either. | Skip the script after an interpreter. | Read. | Certain for the code; not confirmed that npm installs start it so. |
| `cli/src/integration/setup.ts`, `applyMcpEntry` | A key that a person added to the 876 MCP entry, such as `env`, is removed by setup. It was so before. | Keep keys that setup does not write. | Read. | Certain. |
| `cli/src/integration/setup.ts`, `hasMcpEntry`; `doctor.ts` | A broken YAML config throws out of doctor, and a broken JSON config reads as "entry present". | Doctor names the file and the line. | Read. | Likely. |
| `cli/src/sync.ts`, `writeJsonConfig` | Refuses a JSON config with comments even where the tool allows them, and rewrites the whole file with `JSON.stringify`. The refusal names no line. | `parseJsonConfig` and `patchJson` of `config-file.ts`. | Read. | Certain. |
| `cli/src/integration/hook-config.ts`, `isOurHookCommand` | A shell line such as `my-lint && eight76 hook path-check` counts as ours, and setup removes all of it. | Match a command that only invokes the CLI. | Read. | Certain. |
| `cli/src/daemon/taps/agy-stream.ts:25` and `:50` | The tap knows only the old names of the file tools of agy, not `write_file`, `edit_file` or the key `Path`. Activity of those edits has no file. | Add the names. | Read, with the agy hook page. | Likely. |
