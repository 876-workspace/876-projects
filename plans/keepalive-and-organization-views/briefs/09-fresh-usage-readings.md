# Fresh usage readings

Issue: PROJ-300. Repository: this worktree, branch feat/delegation-service-defaults. Do not commit.
Never open token files (`oauth_creds.json`, `antigravity-oauth-token`, `.credentials.json`) or token fields in `auth.json`.
Read only the files named here and the ones you change.

## Objective
Every quota window shows a reading that is as current as the provider allows, says how old it is, and recovers on its own after a sign-in or an early provider reset.

## Current code
| Concern | Where | Today |
|---|---|---|
| Collection loop | `cli/src/daemon/usage-snapshot.ts` `usageRefreshDelay()`, `readerState()` (~line 38) | Every ~5 min with jitter. A failure backs off `REFRESH_SECONDS * 2^(n-1)` up to `MAX_BACKOFF_SECONDS = 3600`. |
| Sign-in failure | `readerState()` case `auth-required` | Sets `retryAt: Infinity`: the account is never read again until the daemon restarts. |
| Exhausted bucket | `quotaOf()` / `accountQuota()` (~61-70) | An exhausted row with a future `resetsAt` stays `exhausted` until that time; nothing rechecks it early. |
| Which accounts | the collector groups configured launch profiles by harness and account | Accounts without a launch profile are never read. |
| Readings | `sdk/src/machines.ts` (~498, ~649-679) `observedAt`, `usageReadingAge()` | One `observedAt` per row; no separate received time. |
| Readers | `cli/src/daemon/usage-readers.ts` `readHarnessUsage()` | agy `/usage`, `claude -p "/usage"`, Codex app-server `account/rateLimits/read`. |

## Target behaviour
| Situation | New behaviour |
|---|---|
| Reader fails (not sign-in) | Back off 5, 10, then 15 min; never longer than 15 min. Keep the last good reading and record `lastError`. |
| `auth-required` | Retry every 15 min, and at once when the account's sign-in file changes (watch its mtime; don't read its contents). |
| Bucket exhausted with a future reset | Still read on every normal cycle (reading is read-only). If the provider shows capacity, mark it available immediately. |
| Reset time passes | Read within 1 min after `resetsAt`. |
| Account discovered but no launch profile | Read it too (use the discovered install's environment). |
| Provider rate-limits the read (HTTP 429 or similar text) | Obey its retry time, keep the last reading, record `rate-limited`. |

Freshness per quota window: store `observedAt` (when the provider produced the reading) and `receivedAt` (when Projects stored it). Status per window: `fresh` (younger than 2 collection intervals), `stale` (older), `unreadable` with the reason (`auth-required`, `rate-limited`, `reader-failed`). Uploading an old reading never makes it look new; viewing Fleet never changes freshness. Show the status in `eight76 fleet status`, `fleet_status` MCP and the Fleet page next to each window.

Never start inference to read usage. Confirm each reader above is read-only; if one isn't, report it.

## Tests (vitest, `--maxWorkers=1`)
One case per row of the table; per-window freshness; old reading not refreshed by upload; sign-in file change triggers a read. Additive Prisma migration for `receivedAt` and the status if needed. Skip typechecks.

## Report
`plans/keepalive-and-organization-views/reports/09-fresh-usage-readings.md`, short.
