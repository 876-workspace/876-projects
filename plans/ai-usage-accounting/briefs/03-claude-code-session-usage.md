# Claude Code session usage

## Objective

Projects captures every request in the session files of Claude Code, for every account on the machine and for every sub-agent, and can read old sessions again.

## Scope

Read D01, D02, D04 and D08, and the Claude Code part of `../research/01-how-coding-tools-report-usage.md`.

- `cli/src/daemon/usage-readers.ts`: `readClaudeSession` moves to a new file `cli/src/daemon/usage-claude.ts`
- `cli/src/daemon/session-artifacts.ts`: `findTranscript`
- `cli/src/daemon/usage-capture.ts`, and its callers in `engine.ts` (`captureUsage`) and `cli/src/runtimes/rex-forwarder.ts`
- `cli/src/daemon/usage-command.ts`: the new `rescan` command
- `cli/src/daemon/taps/claude-stream.ts`: the `result` line
- Fixtures: copy `plans/ai-usage-accounting/fixtures/claude-*` and the matching part of `expected.json` to `cli/src/daemon/__fixtures__/usage-sessions/`

The fixtures come from real sessions. They hold counts, times and models; ids are hashed and all content is removed.

## Requirements

### 1. Find the files

Replace `findTranscript` with `findSessionFiles`:

```ts
export type SessionFiles = {
  /** Every copy of the main file, newest first. */
  main: string[]
  /** Sub-agent files, with the agent id from the name. */
  agents: { path: string; agentId: string }[]
}

export async function findSessionFiles(input: {
  homeDir: string
  harness: string
  nativeSessionId: string
  /** The folder this launch used, when known. It is searched first. */
  configDir?: string | null
}): Promise<SessionFiles>
```

Folders to search for Claude, in this order and each once by real path:

1. The launch's own `CLAUDE_CONFIG_DIR`, when it is known.
2. The `configDir` of every `claude` instance in `readAccountsConfig(homeDir)`, through `expandConfigLocation`.
3. `~/.claude` and `~/.config/claude`.

In each, look in `projects/*/<session>.jsonl` and `projects/*/<session>/subagents/**/*.jsonl`. Do not guess folder names such as `~/.claude-account2`: an account that is not configured is not ours to read. `findSessionFiles` for Codex does the same with `CODEX_HOME`; Phase 4 adds its details.

Other callers of `findTranscript`, among them the transcript upload, take `main[0]`. The upload must keep choosing one file and must not start to upload sub-agent files.

### 2. Read the requests

`readClaudeUsage(files)` returns records and is pure over `{ text, agentId }[]`.

| Field | From the line |
| --- | --- |
| `requestKey` | `claude:<requestId>`, otherwise `claude:msg:<message.id>`; a line without both is skipped |
| `grain`, `source` | `request`, `transcript` |
| `rawModel` | `message.model`; skip `<synthetic>` |
| `inputTokens` | `input_tokens` + `cache_read_input_tokens` + `cache_creation_input_tokens` |
| `cachedInputTokens` | `cache_read_input_tokens` |
| `cacheWrite5mTokens`, `cacheWrite1hTokens` | `cache_creation.ephemeral_5m_input_tokens` and `ephemeral_1h_input_tokens`; without `cache_creation`, everything is five minutes; when the two do not add up to `cache_creation_input_tokens`, the difference is five minutes |
| `outputTokens` | `output_tokens` |
| `reasoningTokens` | `output_tokens_details.thinking_tokens`, null when the field is missing |
| `webSearchRequests` | `server_tool_use.web_search_requests` |
| `speed` | `fast` or `standard`; anything else is left out |
| `nativeAgentId`, `querySource` | From a file under `subagents/`: the line's `agentId` or the file name, and `subagent`. A line in the main file with `isSidechain: true`: `subagent`. Otherwise `main` |
| `nativeSessionId` | The session of the main file, also for its sub-agents |
| `observedAt` | `timestamp` |

- The same request on several lines, in several copies or in the main and a sub-agent file is one record. Each count keeps its largest value. An agent id wins over none.
- A line that cannot be parsed, or has a negative or fractional count, is skipped and counted. The count goes to the log once per file, without the line.
- Read files as a stream, line by line. Skip a line without `"usage"` before parsing it. Session files can be larger than 100 MB.

### 3. Send only what changed

`UsageCaptureState.posted` is a position in a list today, so a changed earlier record is never sent again. Replace it with a map from `requestKey` to a short hash of the counts, and send records whose hash is new or different. Keep the reading position per file, and start again from 0 when a file becomes shorter. The map lives as long as the entry does.

- The outbox key is `usage:<executionId>:<sha1 of the sorted request keys and hashes>`, so the same batch is queued once.
- Batches hold 500 records.
- A read after the session ended sends `final: true` with its last batch, also when there are no new records.
- When no file is found: while the session runs, try again at the next read. After it ended, send `fileMissing: true` once and write one log line with the tool and the execution. This replaces the silent return in `captureUsage`.
- Keep the check of `usage.tracking`. Never read a file when it is off.

### 4. The tool's own total

The `result` line of a headless run has `modelUsage`: tokens per model for the whole run, sub-agents included. In `claude-stream.ts`, add up input, output, cache read and cache creation over all models, and keep it for the final capture as `harnessTotalTokens`. The last `result` line wins. The field names are in the [Agent SDK reference](https://code.claude.com/docs/en/agent-sdk/typescript#modelusage); check them there. `total_cost_usd` is an estimate of the whole run and is not stored per request.

A run that resumed a session reports earlier spend too. The server compares the total with everything stored for that native session, not only with this execution. Adjust `completenessOf` from Phase 2 for this.

### 5. Read stored sessions again

```text
eight76 usage rescan [--since YYYY-MM-DD] [--execution <id>] [--harness <h>] [--apply] [--json]
```

- It lists the executions of this machine that have a native reference, from the API, in pages. The default for `--since` is 30 days ago. Use an existing list endpoint; add a filter to it if needed instead of a new endpoint.
- For each it reads the files again. Without `--apply` it sends nothing and prints one line per execution: stored tokens, tokens in the files, and the difference. The last line is a total.
- With `--apply` it sends the records with one `scan.id`, and `done: true` with the last batch.
- An execution without a file gets `fileMissing: true`. Its stored usage stays.
- One session that several executions share is read and sent once.
- It works on one session at a time, continues after an error, and ends with exit code 1 when any session failed. Running it twice changes nothing the second time.

Add it to `USAGE_HELP`.

## Expected values

From `expected.json`, for the session in `claude-subagents`:

| File | Requests | Input | Output |
| --- | --- | --- | --- |
| Main | 54 | 6,269,256 | 26,527 |
| Six sub-agent files | 49 | See the file | See the file |

`claude-copied-session` has an older, shorter copy in `project-a` and the full one in `project-b`. Both together give the same 54 requests, whichever is found first.

## Constraints

- Counts only. No prompt, answer, path or tool input leaves the machine or reaches a log.
- Never open a file with credentials.

## Out of scope

Telemetry and sessions that a person starts by hand (Phase 7).

## Verification

- Reader tests with both fixtures against `expected.json`, a repeated line with a larger output, a missing `cache_creation`, and a line with a broken count.
- `findSessionFiles` in a temporary home folder with two configured accounts, a copy in two project folders, and an unconfigured folder that must not be read.
- Capture: a record that changes after it was sent is sent again; an unchanged one is not; a missing file is reported once.
- Rescan: dry run sends nothing; `--apply` twice; a shared session is sent once.
- Existing tests of every changed file. Typecheck of `cli`, `sdk` and the API.

## Deliverables

The code, the tests, the fixtures in the CLI, a changeset, and `plans/ai-usage-accounting/reports/03-claude-code-session-usage.md`.
