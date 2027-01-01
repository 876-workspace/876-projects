# Storage and heartbeat

## Objective

The server accepts account reports in the heartbeat and stores them with exact amounts. Everything that reads limits today keeps working.

## Scope

- `apps/api/prisma/schema/delivery.prisma`: `AgentLimitSnapshot`, `AgentLimitReading`, its hourly table, and a new `AccountRead`; one migration
- `sdk/src/machines.ts`: `machineHeartbeatSchema` and its answer
- `apps/api/src/modules/delivery/`: `delivery.machine-service.ts` (`machineHeartbeat`), `delivery.machine-repository.ts`, `delivery.usage-history.ts`, `delivery.quota-windows.ts`, `delivery.fleet-repository.ts`, and a new `delivery.account-reports.ts`
- `recordLimitSnapshots` in `delivery.usage.ts`

## Requirements

### 1. Tables

`AccountLimit` replaces `AgentLimitSnapshot`:

| Column | Type | From |
| --- | --- | --- |
| `accountRef`, `limitKey`, `coversKind`, `coversName` | text; name is `''` for the account | Unique together with the tenant |
| `providerKey`, `toolKey` | text | Report |
| `unit` | `percent`, `money`, `count` | |
| `countOf`, `currency` | text or null | |
| `used`, `limitAmount` | `Decimal(28,12)` or null | |
| `unlimited` | boolean | |
| `periodKind`, `periodMinutes`, `periodStartedAt`, `resetsAt` | | |
| `state`, `observedAt`, `observedOnMachineId` | | |

`within`, `raisedFactor` and `raisedUntil` follow the contract, and `Account` gets `poolKey`.

`AccountBalance`: account, key, currency, amount, `observedAt`.

`AccountRead`: one row per account with `lastAttemptAt`, `lastOkAt`, `result`, `reason`, `nextTryAt`, `machineId`.

`AgentLimitReading` and its hourly table keep their purpose. Replace `harnessKey`, `bucket`, `windowKind` and `scopeModel` in their keys with `limitKey`, `coversKind` and `coversName`. Keep `usedPercent`, and add `used` and `currency` for money.

Migration of rows:

| Old | New |
| --- | --- |
| `window_kind` `five_hour`, `weekly`, `daily`, `monthly`, `<n>m` | The same text as `limit_key`, with the minutes |
| `weekly_model`, or a `scope_model` | `covers_kind` `models`, `covers_name` = the model name |
| `raw_id` `vercel-gateway:window` | `five_hour`, unit money, USD |
| `raw_id` `vercel-gateway:pass` | `monthly`, unit money, USD |
| `raw_id` `vercel-gateway:balance`, or `window_kind` `balance` or `credits` with an amount | `AccountBalance` `credits` |
| `raw_id` `vercel-gateway:total`, `total_used` | Dropped: it is spend and not a limit |
| `successful_turn`, `unknown`, `cleared` rows | Dropped |
| `unreadable_reason` | The account's `AccountRead` with result `failed`: `auth-required` → `sign-in-needed`, `rate-limited` → the same, `reader-failed` → `unexpected-answer` |
| Several buckets of one account, such as Antigravity's groups | `covers_kind` `models` with the bucket's name, unless it is the account's only bucket |

When two old rows give the same new key, the newest reading wins. Test it with rows of each kind.

### 2. Heartbeat

- `machineHeartbeatSchema` gets `ai: aiReportSchema.optional()`.
- A read time in the future by more than 60 seconds is refused as for other parts. Refuse only the account, not the heartbeat: name it in the answer.
- For an account in `accounts`, in one transaction:
  1. The account must exist in the tenant and have an instance on this machine, or have been created by it. Otherwise it goes into `ai.unknownAccounts` of the answer, and the daemon syncs its accounts and sends it again.
  2. A read that is older than `AccountRead.lastAttemptAt` changes nothing. At equal times, an `ok` read wins.
  3. `failed`: update `AccountRead` only. A failure on one machine does not hide a good read from another machine while that one is fresh. The rule exists in `recordLimitSnapshots`; move it.
  4. `ok`: replace the account's limits and balances with the list, and write history for limits that changed by the rule in `delivery.usage-history.ts`.
- For an account in `unchanged`: set `observedAt` of its limits and balances and the times in `AccountRead`, if newer. One statement for all of them.
- When the server has no stored limits for an account in `unchanged`, it names it in `ai.sendAgain`.
- The heartbeat answer gets `ai: { unknownAccounts: string[], sendAgain: string[], refused: { ref, code }[] }`, only when one is not empty.
- A failure while storing accounts does not fail the heartbeat, because it also carries commands. Log it and answer with `sendAgain`.

Count the queries of a heartbeat with ten unchanged accounts: at most two more than without them. Write the number in the report.

### 3. Old readers of limits

Write `toUsageLimitReading(limit)` as the only bridge to today's `UsageLimitReading`, so that the fleet, summary, history and statistics code works until Phase 6. The bridge fills `rawId` for gateway rows, because the gateway card needs it. Mark the function for removal in Phase 6 in the report, not with a comment that nobody reads.

`POST /delivery/limit-snapshots` stays in this phase and writes to the new tables through a small conversion. Phase 5 removes it.

### 4. Privacy

`canSee` and `hiddenAccountRefs` decide who sees an account, its limits, balances and reason, as today. A dollar amount of a private account is as private as its limits.

## Out of scope

The daemon and the screens.

## Verification

- Database tests: the migration with a row of each kind in the table; a full report, the same again, a changed one, a removed limit, a failed read; an older report after a newer one; two machines, one failing; an unknown account; storage that fails while the commands of the heartbeat still arrive.
- Existing fleet, usage summary, history and heartbeat tests pass with their expectations unchanged. If one must change, explain it.
- Typecheck of every package.

## Deliverables

The code, the migration, the tests, a changeset, and `plans/ai-accounts-and-usage/reports/04-storage-and-heartbeat.md`.
