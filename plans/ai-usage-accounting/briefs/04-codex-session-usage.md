# Codex session usage

## Objective

Each Codex response counts once, with the model that produced it, also in resumed, forked and sub-agent sessions.

## Scope

Read D01, D02 and D04, and the Codex part of the research file.

- `readCodexRollout` in `cli/src/daemon/usage-readers.ts`: its usage part moves to `cli/src/daemon/usage-codex.ts`. The part that reads rate limits and the plan stays where it is and keeps its behaviour.
- `findSessionFiles` from Phase 3, for Codex
- `cli/src/daemon/usage-capture.ts`
- Fixtures: `plans/ai-usage-accounting/fixtures/codex-*`, copied beside those of Phase 3

## Requirements

### 1. Files

Search `sessions/<year>/<month>/<day>/rollout-*.jsonl` and `archived_sessions/rollout-*.jsonl`, in the launch's `CODEX_HOME`, then every configured `codex` instance, then `~/.codex`. Match the session id at the end of the file name, not anywhere in it. A `.jsonl.zst` file is read when the Node version in `engines` can decompress it without a new dependency; otherwise it counts as a missing file, and the report says so.

The `parent_thread_id` in `session_meta` names the parent of a sub-agent session. When the parent session belongs to an execution and the child has none of its own, the child's records belong to the parent's execution, with the child's thread id as `nativeAgentId` and `querySource` `subagent`. Find children by reading only the first line of files that are not older than the parent session.

### 2. Two generations of records

Work through a file in order and keep: the current model, the model per `turn_id`, and whether a usable record was seen.

| Line | Action |
| --- | --- |
| `session_meta` | The first one gives the session, `forked_from_id` and `parent_thread_id`. A later one belongs to copied history and changes nothing |
| `turn_context` | Sets the current model, and the model of its `turn_id` |
| `token_usage_record` with `response_id` and a numeric `usage` | One record. From here on, ignore `token_count` |
| `event_msg` with `token_count` | One record only while no usable `token_usage_record` was seen, and only when the running total differs from the previous one |

When a file starts with events and changes to records, the records may repeat the last events. Drop an event when a record with the same input, cached input and output follows it before the next event.

| Field | From `usage` or `last_token_usage` |
| --- | --- |
| `requestKey` | `codex:<response_id>`; for events, `codex:<root>:<running total>:<running input>:<running output>`, where `root` is `forked_from_id` or the session id |
| `inputTokens` | `input_tokens`, which includes the cache |
| `cachedInputTokens` | `cached_input_tokens` |
| `cacheWrite5mTokens` | `cache_write_input_tokens` |
| `cacheWrite1hTokens` | null |
| `outputTokens`, `reasoningTokens` | `output_tokens`, which includes reasoning, and `reasoning_output_tokens` |
| `rawModel` | The model of the record's `turn_id`, else the current model, else the launch's model |
| `harnessTotalTokens` of the session | The last running total |

### 3. Copied history

A forked file can begin with its parent's records.

- A record with a `response_id` is safe: the server refuses the same key from another session as a conflict, so the parent keeps it.
- Do not send records that are known copies: those before `subagent_history_start_ordinal`, when that field exists, compared with `ordinal`.
- For events in a fork, the key uses the parent's session, so an exact copy meets the parent's record. A copied prefix advances the running total without a record of its own: skip events whose timestamp is earlier than the `session_meta` of the fork.
- When the running total of a fork starts above 0 because it carries the parent's total, subtract that start before using it as `harnessTotalTokens`.

ccusage describes the same rules in `rust/adapters/codex/src/replay.rs`, and codeburn in `docs/providers/codex.md`. D11 says how to credit them if you follow the code closely.

### 4. Speed and paid use

Take the service tier from the launch configuration, as `executionServiceTier` does. Store `speed: 'fast'` only when a record or the configuration says so.

## Expected values

| Fixture | Result |
| --- | --- |
| `codex-repeated-events` | 2 requests, 45,247 tokens; today's reader counts the repeated event again |
| `codex-model-switch` | 6 requests, 238,192 tokens: 5 with 182,851 on `gpt-6.1-terra`, 1 with 55,341 on `gpt-6.3-astra` |
| `codex-records-exceed-events` | 5 requests, 151,801 tokens; the events hold only 111,252 |
| `codex-events-only` | 2 requests, 45,247 tokens, from events |
| `codex-fork`, `codex-subagent` | Parent and child add up to the sum of both, and no response id occurs twice |

In the fourth fixture, the records were removed from the first one to stand for an older version. The rest are real sessions without content.

## Constraints

As in Phase 3: counts only, and streamed reading.

## Out of scope

Codex telemetry, and how limits are read.

## Verification

- Reader tests for every fixture in the table.
- A test that you build from `codex-events-only`: a fork whose file starts with a copy of the parent's lines, followed by one new event. Only the new event adds usage.
- A file that changes from events to records in the middle.
- The existing tests of `readCodexRollout` for limits stay as they are.
- `eight76 usage rescan` with a Codex session in a temporary home folder.
- Typecheck of `cli` and `sdk`.

## Deliverables

The code, the tests, a changeset, and `plans/ai-usage-accounting/reports/04-codex-session-usage.md`.
