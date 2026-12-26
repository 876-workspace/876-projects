# Grok, OpenCode and Antigravity usage

## Objective

Sessions of these three tools show the token counts that the tools themselves record. Any other tool shows that its usage is unavailable.

## Scope

Read D01, D02 and D04, and the matching parts of the research file.

- New files `cli/src/daemon/usage-grok.ts` and `usage-opencode.ts`
- `cli/src/daemon/taps/agy-stream.ts` and `usage-capture.ts`
- Fixtures `plans/ai-usage-accounting/fixtures/grok` and `opencode`, copied beside the others

`captureUsage` returns early today for every tool except Claude and Codex.

## Requirements

### 1. One interface

```ts
export type SessionUsageReader = {
  harness: string
  read(input: {
    homeDir: string
    configDir: string | null
    nativeSessionId: string
  }): Promise<
    | { state: 'read'; records: UsageRecord[]; harnessTotalTokens: number | null }
    | { state: 'missing' }
    | { state: 'failed'; reason: string }
  >
}

export const SESSION_USAGE_READERS: Readonly<Record<string, SessionUsageReader>>
```

Put the Claude and Codex readers behind it too, so that `captureUsage` and `usage rescan` no longer branch on the tool. A tool that is not in the table sends nothing, and its execution stays `unavailable`.

### 2. Grok

Read `<GROK_HOME or ~/.grok>/sessions/*/<session>/usage.json`. Write one record per entry in `turns`, and per model when `modelUsage` has more than one.

| Field | From the turn |
| --- | --- |
| `requestKey` | `grok:<session>:<turnNumber>`, with `:<model>` when there are several models |
| `grain` | `request` when `modelCalls` is 1, otherwise `turn` |
| `source` | `transcript` |
| `inputTokens`, `cachedInputTokens` | `inputTokens`, which includes the cache, and `cachedReadTokens` |
| `cacheWrite5mTokens` | `cacheCreationTokens` |
| `outputTokens`, `reasoningTokens` | `outputTokens`, which includes reasoning, and `reasoningTokens` |
| `harnessEstimate` | `costUsdTicks` ÷ 10,000,000,000, in decimal arithmetic |
| `observedAt` | `endedAt` |

- `session` includes history taken over by a resume or fork. Use its `totalTokens` as `harnessTotalTokens` only when `summary.json` beside it names no source session.
- When `usageIsIncomplete` or `costIsPartial` is true on a turn, leave out the estimate and set the missing counts to null.
- The fixture: 24,817 input with 10,112 cached, 74 output with 73 reasoning, 0.0118694 USD.

### 3. OpenCode

The database is `<OPENCODE_DATA_DIR, or $XDG_DATA_HOME/opencode, or ~/.local/share/opencode>/opencode.db`. It can be several gigabytes and in use.

- Open it read-only, with a busy timeout of 2 seconds. Use `node:sqlite` when the Node version in `engines` has it; otherwise the `opencode` command itself if it can print one session as JSON. Do not add a native dependency. Say in the report which way you chose.
- Look at the columns of `session_message` and `message` with `PRAGMA table_info` before you query them. Select by session id only, and never scan the table.
- Read `message` first, then the messages of `session_message` whose id was not seen. Version 2 copies old sessions and can leave messages out.

| Field | From the message |
| --- | --- |
| `requestKey` | `opencode:<message id>` |
| `inputTokens` | `tokens.input` + `tokens.cache.read` + `tokens.cache.write` |
| `cachedInputTokens`, `cacheWrite5mTokens` | `tokens.cache.read`, `tokens.cache.write` |
| `outputTokens` | `tokens.output` + `tokens.reasoning` |
| `reasoningTokens` | `tokens.reasoning` |
| `rawModel` | `model.providerID/model.id`, or `providerID/modelID` in the old table |
| `harnessEstimate` | `cost` when it is above 0; a 0 with tokens means unknown |
| `observedAt` | `time.completed`, else `time.created`, in milliseconds |

Only finished assistant messages with `tokens` count. In the old table of the fixture, `total` equals the sum of the five parts; test that.

### 4. Antigravity

There is no documented session file. Use the usage on the output of launched runs, which `agy-stream.ts` already reads.

- Store one record per step with usage: `agy:<execution>:<turn index>`, `source` `harness-output`, `grain` `turn`. When only the final result has usage, store that as one `session-total`.
- `inputTokens` is `input_tokens` and includes `cache_read_tokens`; `outputTokens` is `output_tokens` and includes `thinking_tokens`. In the published examples, the total equals input plus output.
- If steps and the result both have usage, the result is `harnessTotalTokens` and is not added.
- A sign-in or quota failure without usage stays unavailable.

### 5. Models without a price

Free OpenCode models and names such as `grok-4.7-build` may have no catalog entry. Keep the raw model and let it be unpriced. Do not add a price of 0.

## Constraints

- Never write to a tool's own files or database.
- A failed read is logged once per session with its reason and does not stop other captures.

## Out of scope

The protobuf storage of Antigravity, and readers for Cline, Hermes and other tools. The storage formats of those tools are described in codeburn for later work.

## Verification

- Grok: the fixture, a turn with two models, an incomplete turn.
- OpenCode: a small database that the test creates with both tables, a message in both, a busy database, and the sum check from the fixture.
- Antigravity: steps with a result, and a result alone. Use the existing fixtures of the tap.
- An unknown tool sends nothing.
- Typecheck of `cli` and `sdk`.

## Deliverables

The code, the tests, a changeset, and `plans/ai-usage-accounting/reports/05-grok-opencode-and-antigravity-usage.md`. The report has a table of every tool that `eight76` can launch, with its source of usage or "Unavailable". The guide uses it.
