# Provider readers

## Objective

Each provider has one reader that returns the contract. The daemon sends the results with its heartbeat.

## Scope

- New folder `cli/src/daemon/ai-readers/`, one file per provider, `registry.ts` and `run.ts`
- `cli/src/daemon/usage-collector.ts` (`readHarnessUsage`), `usage-readers.ts` (the parts about limits), `usage-snapshot.ts`, `usage-ledger.ts`, `usage-reader-state.ts`, `buckets.ts`, `buckets.json`, `t3-usage-source.ts`
- `cli/src/daemon/heartbeat.ts`, `machine-monitor.ts`, `outbox.ts`, `api.ts`, `usage-capture.ts`, `cli/src/runtimes/rex-forwarder.ts`

Read `apps/api` nothing more than the endpoint you remove. Phase 4 describes the server.

## Requirements

### 1. Interface

```ts
export type AiReader = {
  /** `anthropic`, `openai`, `google`, `xai`, `vercel`, `openrouter`. */
  provider: string
  /** Whether this reader can read the install. */
  matches(install: InstallRoute): boolean
  read(input: {
    install: InstallRoute
    run: RunCommand
    fetch: typeof fetch
    env: Readonly<Record<string, string>>
    now: () => number
    signal: AbortSignal
  }): Promise<
    | { result: 'ok'; plan?: DetectedPlan; limits: ReportLimit[]; balances?: ReportBalance[] }
    | { result: 'failed'; reason: ReadFailure; nextTryAt?: number; log?: string }
  >
}
```

- A reader reads and converts. It does not store, log, retry or decide about other accounts.
- `run.ts` runs a reader with its time limit, turns an exception into `unexpected-answer`, checks the result against the schema, and writes `log` to the machine's diagnostic log through the existing cleaner, at most 2,000 characters.
- Keep what is reliable today: the collection interval, the lease that lets one machine read an account, the waiting times after failures, the check that the signed-in person did not change, and reading in a way that uses no model where one exists.

### 2. Readers

| Provider | Source today, which stays | Limits |
| --- | --- | --- |
| Anthropic | `claude -p /usage`, `readClaudeUsage` | `five_hour`, `weekly`; per model `weekly` with `covers` models |
| OpenAI | Codex app server rate limits, `readCodexRollout` as fallback | From `window_minutes`: 300 is `five_hour`, 10080 is `weekly`, 28 to 31 days are `monthly`, others `<n>m`. A missing window is left out |
| Google | `agy usage --json`, from version 1.5.22; before that `agy -p "/usage"`. `readAgyUsage`, and `agy models` | `weekly` and `five_hour` as reported, per model group; the models of the account |
| xAI | `readGrokBilling` | `weekly` as a percentage, the period from its start and end |
| Vercel | `GET /v1/credits` | `five_hour` money when the pass has a window; `monthly` money with a billing period; balance `credits` |
| OpenRouter | `/api/v1/key`, `/api/v1/credits` | `key_limit` money with the period of `limit_reset`, `unlimited` when it is null; balance `credits` |

- Use the text or number of the provider as decimal text. Do not send it through a float.
- The minutes of a window come from the provider's own field, or from its start and end. When neither exists, take them from the plan or `buckets.json`, and do not add a reset time.
- Vercel with an idle window answers `resets_at: null` and `used: "0"`: a `rolling` limit without a reset.
- `limits: []` is a good read without limits. Claude's report without limit lines is this case, when the report itself is recognised. Keep the recognition in `isClaudeUsageReport`.
- What the account reports about its plan and models beats what was entered. `accountModels` in the machine inventory exists: move that observation into the report and keep its rules.
- Reasons follow D12. Today's text checks for a missing sign-in and a rate limit stay.
- A provider's error in the middle of work, and a finished turn that proves the account works, are signals and not readings. Keep them in the local state for launch advice, and do not send them.

### 3. Sending

- The daemon keeps the last report per account in its local file, with the hash of everything but the read time.
- On each heartbeat it puts an account in `accounts` when its hash differs from the last one the server accepted, and in `unchanged` when only the read time is newer. It leaves out accounts that were not read since the last heartbeat.
- After an answer with `sendAgain` or `unknownAccounts`, it sends these accounts in full next time, at most five times in an hour each.
- After a start, all accounts go in full once.
- `usage-capture.ts` and the Rex forwarder find limits in Codex files. They write them to the local file for the daemon and send nothing themselves. Two processes write that file: use the existing lock.
- Remove the outbox kind `limits`, `DAEMON_ENDPOINTS.limits`, the endpoint `POST /delivery/limit-snapshots`, `recordLimitSnapshots`, its schemas and the SDK method. Old entries in an outbox are dropped at the start.
- The size of `ai` with 20 changed accounts stays under 64 KB. Test it.

### 4. Remove what is replaced

`LedgerRow`, `normalizeLedgerRow`, `mergeRows` and the branches of `readHarnessUsage` go when nothing uses them. Launch advice in the CLI reads the stored reports through `accountState`. Where that would grow this phase too much, convert at one place in `usage-ledger.ts` and name it in the report for Phase 6.

## Constraints

- Never open a file with tokens, never print a key, and never send a raw answer.
- No reader starts a paid model request.

### 5. More that the tools already report

- Codex: `rateLimitsByLimitId` has one entry per limit; read all of them, and not only `primary` and `secondary`. `credits.balance` is a balance, and `individualLimit` is a limit in money or credits that the workspace set.
- Grok: `config.prepaidBalance` is a balance. Zero is a real value.
- Each reader returns the identity that the same session gives for free (`identity`, optional). Phase 10 uses it. Drop it here when the level does not allow it.
- Every reader names its `source` from the provider registry when Phase 8 is merged.

## Out of scope

New providers, screens and command output.

## Verification

- Each reader against the recorded answers in `cli/src/daemon/__fixtures__/usage/`, with a good answer, an answer without limits, a refused sign-in or key, and an unknown shape.
- `run.ts`: an exception, a time limit, a result that breaks the schema, and a key in the text of an error, which must not reach the log.
- Sending: first start, no change, a change, `sendAgain`, no connection for an hour.
- Existing collector tests. Those that check rows of the old shape are rewritten for the new one; list them in the report.
- Typecheck of `sdk`, `cli` and the API.

## Deliverables

The code, the tests, a changeset, and `plans/ai-accounts-and-usage/reports/05-provider-readers.md`.
