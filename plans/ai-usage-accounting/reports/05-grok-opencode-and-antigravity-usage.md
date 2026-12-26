# Grok, OpenCode and Antigravity usage

## Summary

Grok, OpenCode and Antigravity sessions now have usage records with the counts that the tools keep themselves. Every tool that stores its usage is read through one table of readers, also by `eight76 usage rescan`. A tool outside the table sends nothing, and its usage stays unavailable.

## Changes

- `usage-sources.ts` holds `SESSION_USAGE_READERS`. The capture and the rescan no longer branch on the tool. A read answers `read`, `missing` or `failed` with a reason, and the reason is logged once per session.
- `usage-grok.ts` reads the turns of `usage.json`, one record per turn, or per model when a turn used several.
- `usage-opencode.ts` reads one session from `opencode.db` with `node:sqlite`, which Node has since 22.5 without a dependency and since 22.13, the version in `engines`, without a flag. Only the role, tokens, cost, model and times of a message leave the database.
- The parser of Antigravity runs hands on the usage of each step, or of the result when no step has any. The tool's total is compared, not added.
- The records of a tool's output have the execution in their key and the source `harness-output`.

### Source of usage of each tool

| Tool | Source |
| --- | --- |
| Claude Code (`claude`) | Session files, sub-agents included |
| Codex CLI (`codex`) | Session files, sub-agents included |
| Grok Build (`grok`) | `usage.json` of the session |
| OpenCode (`opencode`) | `opencode.db`, sub-agents included |
| Antigravity (`agy`) | Output of a run that Projects launched. Interactive sessions: Unavailable |
| Cline (`cline`) | Unavailable |
| Command Code (`command-code`) | Unavailable |
| Muse Code (`muse`) | Unavailable |
| Cursor (`cursor`) | Unavailable |
| GitHub Copilot (`copilot`) | Unavailable |
| Amp (`amp`) | Unavailable |
| Goose (`goose`) | Unavailable |
| Aider (`aider`) | Unavailable |
| Qwen Code (`qwen`) | Unavailable |
| Kimi Code (`kimi`) | Unavailable |
| Kiro (`kiro`) | Unavailable |
| Factory Droid (`droid`) | Unavailable |
| Hermes (`hermes`) | Unavailable |
| Amazon Q Developer (`q`) | Unavailable |
| Kilo Code (`kilo`) | Unavailable |
| Warp Agent (`warp`) | Unavailable |
| OpenHands (`openhands`) | Unavailable |

An agent of any tool can still report its own usage. That report counts only when nothing else exists.

## Changed files

- `cli/src/daemon/usage-sources.ts`, `usage-grok.ts`, `usage-opencode.ts` (new)
- `cli/src/daemon/usage-capture.ts`, `usage-rescan.ts`, `usage-session.ts`, `usage-claude.ts`, `usage-codex.ts`, `session-artifacts.ts`, `launch-tap.ts`, `engine.ts`
- `cli/src/daemon/taps/agy-stream.ts`, `runner.ts`, `types.ts`, `cli/src/runtimes/rex-forwarder.ts`
- `cli/src/daemon/usage-grok.test.ts`, `usage-opencode.test.ts` (new), `usage-capture.test.ts`, `usage-claude.test.ts`, `usage-codex.test.ts`, `taps/agy-stream.test.ts`
- `cli/src/daemon/__fixtures__/usage-sessions/`
- `.changeset/other-tools-usage.md`

## Verification

| Command | Result |
| --- | --- |
| `vitest run src/daemon/usage- src/daemon/taps src/daemon/session-artifacts src/runtimes` in `cli` | 317 passed, 1 skipped |
| `vitest run src/daemon/engine` in `cli` | 115 passed |
| `tsc --noEmit` in `cli` | No errors. The SDK did not change |
| ESLint on the changed files | No errors |

The Grok fixture gives the values of `expected.json`. In the older OpenCode table, input plus output equals the tool's own `total` for every message.

Existing expectations that changed:

| Test | Change | Why |
| --- | --- | --- |
| `agy-stream.test.ts`, `tokensIn` of the second and third step | 2,172 is now 10,961, and 3,447 is now 12,379 | Input includes the cache, see Deviations |
| `agy-stream.test.ts`, `tokensIn` of a result without steps | 400 is now 425 | Same reason |

Not run: a read of a real OpenCode database or a real Antigravity run. This environment has neither.

## Deviations

- The Brief says that `input_tokens` of Antigravity includes `cache_read_tokens`. It does not. The recorded run in the repository has a step with 2,172 input and 8,789 cached tokens, and the documentation has one with 278 and 30,214. The reader adds them. The live view does the same, as Phase 1 did for Claude.
- Antigravity steps of other kinds also use tokens; the documentation shows a checkpoint with usage. Every step with usage is a record, and the steps then add up to the result.
- A Grok session that was forked repeats the turns of its source. Turns that ended before `forked_at` in `summary.json` stay with the source session. Without a `summary.json`, the session's total is not used for checking.
- A Grok turn is split by model only when the models add up to the turn. Otherwise it is one record with its main model.
- An OpenCode session includes the sessions it started, unless such a session has its own execution. The Brief did not mention them.
- The interface of a reader also takes the state between two reads, the launch's model and whether a sub-agent has its own execution, because the Claude and Codex readers need them.
- `node:sqlite` is loaded with `process.getBuiltinModule`, because the bundler removes `node:` from an import and no module exists without it.

## Known limitations

- Node prints one line on standard error the first time the OpenCode database is opened, because its SQLite module is marked experimental.
- When the OpenCode database is locked at the last read of a session, its newest messages are missing until a rescan.
- An Antigravity run cannot be read again after it ended, so a rescan leaves its records alone.
- Models without a catalog entry, such as `grok-4.7-build` or free OpenCode models, have tokens but no price.
