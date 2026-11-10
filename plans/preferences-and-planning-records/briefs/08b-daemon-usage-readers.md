# Phase 8b: Daemon usage readers for Codex and Claude Code

Size: M. Worker: Gemini (agy2). Index: `briefs/08-usage-foundation.md`. Depends on 08a and Phase 09 (accepted).

## Goal

When an agent session that the daemon launched or watches ends, the daemon reads that session's own history file, turns each model turn into a usage observation, and posts it with the account's limit readings. It also does this every 10 minutes for long runs. It never reads anything when usage tracking is off. Proven by the CLI tests below, which use fixture files.

## Context

- Formats verified on this host (the index brief has the full shapes):
  - **Codex** rollout JSONL. Each `event_msg` with `payload.type === 'token_count'` has `payload.info.last_token_usage` (the per-turn delta) and `payload.rate_limits` (`primary` and `secondary` windows with `used_percent`, `window_minutes`, `resets_at` epoch seconds, plus `plan_type`). The model comes from the session meta or turn context lines. Find a `payload.model` field in the first lines of a rollout (`session_meta` or `turn_context`); if absent, use the launch target model.
  - **Claude Code** session JSONL. Each line with `message.usage` is one API response: `requestId`, `message.id`, `message.model`, `usage.{input_tokens, cache_creation_input_tokens, cache_read_input_tokens, output_tokens}`, and `isSidechain` (subagent turns). Skip `message.model === '<synthetic>'`.
- Session file paths: `cli/src/daemon/session-artifacts.ts` records transcript or rollout paths per harness in runtime-binding metadata (agent-delegation Phase 09). Reuse its path-finding functions; do not reimplement them.
- Exit path: `finalize(entry)` (`cli/src/daemon/engine.ts` ~595) and the outbox (`cli/src/daemon/outbox.ts`, kinds after 09b: `bind, runtime-update, report, end-session, changes`). Delivery: `cli/src/daemon/api.ts` `deliver(op)` (made a `switch` in 09b). Endpoints: `DAEMON_ENDPOINTS` (`sdk/src/agent-daemon/http-api.ts`).
- Heartbeat timer: `cli/src/daemon/heartbeat.ts`. Find the 60 s loop over live entries; usage runs every 10th tick.
- Host id: find how the daemon identifies its host (`hostId` in runtime bindings; `grep -rn "hostId" cli/src/daemon/*.ts | head`).
- Preferences: `projects.preferences.list(org, { projectId, keys: ['usage.tracking'] })`. Fail closed for privacy: on error, do **not** read.
- SDK methods (08a): the ingest bodies `usageObservationInputSchema` and `limitSnapshotInputSchema`.

## Scope

You may change only: `cli/src/daemon/usage-readers.ts` (new) and its test with fixtures under `cli/src/daemon/__fixtures__/usage/`, `cli/src/daemon/engine.ts` (`finalize` plus one hook into the heartbeat), `cli/src/daemon/heartbeat.ts` (every 10th tick), `cli/src/daemon/outbox.ts`, `cli/src/daemon/api.ts`, and `sdk/src/agent-daemon/http-api.ts`.

## Steps

1. **`usage-readers.ts`**:

```ts
export type UsageObservationInput = { source: 'history-scan'; sourceEventId: string; sourceFingerprint: string; harnessKey: string; rawModel?: string; inputTokens: number; cachedInputTokens: number; cacheWriteTokens: number; outputTokens: number; reasoningTokens: number; quality: 'reported'; observedAt: number }
export type LimitInput = { hostId: string; harnessKey: string; accountRef: string; windowKind: 'session' | 'weekly' | 'weekly-model' | 'monthly'; scopeModel: string | null; usedPercent: number; resetsAt: number | null; observedAt: number }

export function readCodexRollout(text: string, ctx: { sessionId: string; fallbackModel?: string; hostId: string; accountRef: string; fingerprint: string }): { observations: UsageObservationInput[]; limits: LimitInput[] }
export function readClaudeSession(text: string, ctx: { sessionId: string; fingerprint: string }): { observations: UsageObservationInput[] }
export async function accountRef(raw: string): Promise<string> // sha256 hex of the account identifier
```

   - **Codex**: number the `token_count` events in file order `n = 1, 2, …`. `sourceEventId` = `codex:${sessionId}:${n}`. From `last_token_usage`:
     - `inputTokens` = `input_tokens`
     - `cachedInputTokens` = `cached_input_tokens`
     - `cacheWriteTokens` = `cache_write_input_tokens ?? 0`
     - `outputTokens` = `output_tokens`
     - `reasoningTokens` = `reasoning_output_tokens` (a subset of output; it is recorded, but not added to output)

     `observedAt` = the line's `timestamp` (ISO → seconds), else now. Skip events without `last_token_usage`. Limits from the **last** `rate_limits` in the file: `primary` → `windowKind` `session` when `window_minutes <= 360`, else `weekly`; `secondary` → `weekly`; `usedPercent` = `used_percent`; `resetsAt` = `resets_at`.
   - **Claude**: deduplicate by `${message.id}:${requestId}` (keep the first occurrence; streaming may repeat a response). `sourceEventId` = `claude:${sessionId}:${message.id}:${requestId}`.
     - `inputTokens` = `input_tokens + cache_read_input_tokens + cache_creation_input_tokens`, so `inputTokens` always means **all** input, cached included, matching Codex semantics and the 08a cost formula.
     - `cachedInputTokens` = `cache_read_input_tokens`
     - `cacheWriteTokens` = `cache_creation_input_tokens`
     - `outputTokens` = `output_tokens`
     - `reasoningTokens` = 0
     - `rawModel` = `message.model`

     Subagent (`isSidechain: true`) lines are included. They belong to this session's process, and Claude subagents are not separate Executions here; record it in the report. Claude limits: skip in this brief (format not verified); note it.
   - `fingerprint` = `${hostId}:${harness}:${<sha256 of the history file's directory>}`.
   - Malformed lines are skipped and never throw.
2. **Exit**: in `finalize`, after 09b's `changes` op and only when `executionId` is set:
   1. Fetch `usage.tracking` for the execution's project.
   2. When it is `on`, find the session file from session artifacts (Codex or Claude only), read it, run the reader, and enqueue:
      - `usage:${executionId}:${sha1 of the last sourceEventId}` with kind `usage`, body `{ observations }` (chunks of 500, each its own outbox op with a suffix `#k`);
      - for Codex limits, `limits:${hostId}:${observedAt}` with kind `limits` and body `{ snapshots }`.
3. **Periodic**: every 10th heartbeat tick, for live entries with an `executionId` and a known session file, do the same reading and enqueue. Idempotency keys depend on the last event id, so repeats are no-ops server-side as well.
4. **Outbox and API**: kinds `usage` → `DAEMON_ENDPOINTS.usage(executionId)` = `/delivery/executions/${id}/usage`, and `limits` → `DAEMON_ENDPOINTS.limits()` = `/delivery/limit-snapshots`.

## Tests to write

1. Codex fixture (3 `token_count` events, `rate_limits` with primary 300 min and secondary 10080 min) → 3 observations with exact numbers and ids, and 2 limits (`session`, `weekly`).
2. Claude fixture (5 usage lines, one duplicated, one `<synthetic>`) → 3 observations with exact numbers, including the input sum rule.
3. Malformed lines are skipped.
4. `finalize` enqueues `usage` ops when tracking is `on` and none when it is `off` or the preference fetch fails.
5. The periodic tick enqueues on every 10th tick only.
6. `deliver` routes the new kinds.

Fixtures are synthetic: write small JSONL files by hand with the verified field names. Never copy real session files into the repository.

## Done when

- `pnpm --filter @876/agent-runtime exec vitest run src/daemon/usage-readers.test.ts <touched engine and heartbeat tests>` passes. Observed.
- CLI typecheck clean, or could not run here.

## Report

`plans/preferences-and-planning-records/reports/08b-daemon-usage-readers-report.md`.
