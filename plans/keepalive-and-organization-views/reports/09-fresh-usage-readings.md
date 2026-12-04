# Fresh usage readings

## Summary

Quota windows now recover on their own and show `fresh`, `stale` or `unreadable` with a reason. Not committed. Issue: PROJ-300.

## Changes

- A failed read backs off 5, 10, then 15 minutes. The last good reading is kept with `lastError`.
- A signed-out account is retried every 15 minutes. The daemon checks the sign-in file's modification time every 15 seconds and reads at once when it changes. The files are never opened.
- Spent buckets are read on every cycle. The daemon wakes 5 seconds after a reset time, and a passed reset overrides a failure backoff.
- A rate-limited read (`429` or rate-limit text without spent-quota text) keeps the last reading and waits for the provider's retry time, or backs off when none is given.
- Installs with a sign-in file, or a recorded Claude or Antigravity identity, are read without a launch profile (`cli/src/daemon/usage-installs.ts`).
- Windows carry `observedAt`, `receivedAt`, `unreadableReason` and `unreadableAt`. Status is computed from these when viewed (fresh under 10 minutes), so it is not stored. Migration `20261204000000_usage_window_freshness` only adds columns.
- Status appears in `eight76 fleet status` (which now lists every window, not one per bucket), `eight76 usage snapshot --local`, `fleet_status` and both Fleet page views.

## Readers

By code and the verification recorded in it on 2026-11-15, the readers are read-only: `agy -p /usage`, `claude -p /usage` (zero turns and tokens), Codex `account/rateLimits/read` (no thread or turn), and OpenRouter `GET /key` and `GET /credits`. They were not run again here.

## Verification

Run with `vitest run --maxWorkers=1`.

| Check | Result |
| --- | --- |
| CLI `src/daemon/usage`, `keepalive`, `fleet-command`, `accounts`, `profiles` | Passed: 175, 1 skipped |
| CLI `daemon.integration`, `fleet-acceptance.usage` | 7 failed; the same tests fail on an export of `HEAD` `aaf1ecad8` |
| SDK, full suite (before formatting) | 7 failed, 2425 passed; the same test names fail on that export |
| API `delivery.usage*`, `delivery.fleet*` | Passed: 49, 10 skipped |
| API `delivery.accounts` | 1 failed (account visibility); fails on that export too |
| MCP `fleet`, `usage-tools` | Passed: 13 |
| Web `src/features/fleet` | 2 failed, 45 passed; both fail on that export too (plan label text) |
| Failing `machines.test` and Fleet page tests, in temporary copies with the outdated label assertions changed or removed | Passed |
| Prettier | Run on the changed files that were already formatted, and the new file |
| ESLint on changed files | 2 `prefer-const` errors on unchanged declarations in `cli/src/daemon/index.ts`; unused-variable warnings |
| `prisma validate` | Passed |
| Typechecks | Not run, as the Brief says |
| Migration against a database, running daemon, Fleet page in a browser | Not run |

## Known limitations

- Deploy the API and migration before restarting daemons on this code. The old API rejects the new snapshot fields, which would hold back the machine's reading outbox.
- An account that has never been read has no window, so Fleet cannot show why. The local snapshot shows its authentication state and last error.
- Backoff and retry times live in daemon memory and reset on restart. `usage check` and keep-alive reads do not share them.
- On macOS, a Claude sign-in kept in the keychain changes no file, so the 15-minute retry covers it.

## Follow-up actions

- The tests listed as failing above need their own fix.
- Other work was changing `engine.ts`, `offline-*` and `processes*` in this worktree during the run. Those files are not part of this change.
