# Report 02: correct, zero-token, deduplicated usage readings

Nothing is committed. A Codex run did most of this brief and left 42 changed paths with no report. I reviewed the full diff, kept it, and added no code of my own. The checks below are what I ran.

## What changed

- **Model-turn probe deleted.** `cli/src/daemon/usage-probe.ts` and its test are gone, along with `PROBE_PROMPT`, the 12-per-day budget, its lock and `Engine.recordProbeUsage` (`engine.ts`). `usage-collector.ts` keeps only the zero-token readers: agy `/usage` JSON, `claude -p /usage`, Codex `account/rateLimits/read`, OpenRouter and T3 windows. `probed` rows no longer count as readings (`usage-ledger.ts`, `usage-snapshot.ts`). The agy guidance that told agents to run `/quota` now says to use `eight76 usage snapshot` (`.agents/skills/delegation/references/cli.md`). The probe code is gone from `cli/src`, `sdk/src`, `apps/api/src` and `.agents`.
- **Profile guard.** `ACCOUNT_CONFIG_VARIABLES` and `missingAccountConfig` are in `cli/src/daemon/accounts.ts:827-851`. A profile for a harness with more than one configured location must set `CLAUDE_CONFIG_DIR`, agy `HOME` or `CODEX_HOME`. `checkAccountConfig` (`preflight.ts:1230`) fails `runPreflight` and `checkLocalProfileBeforeLaunch` with the new code `account-config-required`. Routing drops candidates without a location. `profiles check` goes through the same preflight. Guidance entry in `sdk/src/guidance/seed.ts`. The snapshot marks such an account `paused`, with `set <VAR>`.
- **One account per login.**
  - agy identity now comes only from the login store (`google_accounts.json`). Generic `id`, `userId` and `sub` fields in other files are ignored.
  - Where the CLI exposes no identity, a user-confirmed `linkId` on the account entry gives a stable ref: `computeLinkedAccountRef` (`sdk/src/agent-daemon/account-ref.ts:19`) and `localAccountEntrySchema.linkId` (`accounts.ts:55`). `accounts-command.ts` confirms and maps the link.
  - A configured `providerAccountId` now outranks detected metadata.
  - An environment-pinned config location now wins over a `profile.account` name when resolving the instance.
  - Snapshot grouping is by `(harness, accountRef)`, plus the location only at low confidence. This replaces the old machine id + config path grouping.
- **Separate dimensions.** `collectUsageSnapshot` (`usage-snapshot.ts:116`) reports per account `authentication` (authenticated / auth-required / unknown), `quota` (available / exhausted / unknown), `freshness` (fresh / aging / stale) and `collectorHealth` (healthy / failing / unsupported / paused). Each window also gets its own `quota` and `freshness`. After a known reset passes, the window reads `needs verification` (`quotaOf`, `usage-snapshot.ts:80`). `bucketStatus` no longer treats a window as available past its `resetsAt` (`usage-ledger.ts`).
- **Clearing.** `reconcileUsage` (`usage-snapshot.ts:102`) writes `cleared` tombstone rows for windows that a complete read no longer returns. Partial reads (OpenRouter, T3) never clear. A tombstone survives an older replay of the same window. The `cleared` flag runs through `LedgerRow`, `mergeRows`, `currentUsageReadings`, the SDK schemas (`sdk/src/types.ts`, `sdk/src/usage-ledger.ts`, `sdk/src/machines.ts`, `clearedWindows` on the fleet status) and the API (`delivery.usage.ts` `recordLimitSnapshots`, `delivery.quota-windows.ts`, `delivery.machine-service.ts`). Cleared rows are hidden from `usage show`.
- **Skip while exhausted.** `deferredBuckets` (`usage-snapshot.ts:94`) skips a bucket exhausted with a reset more than 5 minutes away. If every bucket is deferred, the account is not read.
- **One reader at a time, own timeout and backoff, jitter.**
  - A machine-wide `usage-reader.lock` is taken with `acquireLock`, which now publishes the lock atomically with `link` (`lock.ts`).
  - Reads run in sequence, with a per-harness timeout. Failures back off per reader (5 minutes doubling, capped at 1 hour). Auth-required and unsupported readers are not retried.
  - The daemon schedules with `setTimeout` and `usageRefreshDelay()`, ±10% of 5 minutes (`daemon/index.ts`).
- **Quota never refuses a launch.** It only ranks. The guard above refuses on missing account config, which is not a quota rule.

## Migration

`apps/api/prisma/migrations/20261201010000_usage_window_clearing/migration.sql` adds `"cleared" BOOLEAN NOT NULL DEFAULT false` to `projects_agent_limit_snapshots`. It is additive and not applied. The model change is in `apps/api/prisma/schema/delivery.prisma`.

## Ledger merge for existing agy refs (described, not run)

The old agy ref was derived from machine id and config path, so one login could appear as several refs. The next snapshot reads each agy account under its new ref. Old-ref rows stop being refreshed and go stale. They are not deleted. If a stale old row has the same bucket and window as a fresh read on the new ref, the fresh row wins. To merge deliberately, set one shared `linkId` on every machine entry for the same login. All of those entries then resolve to one ref. A follow-up data step could remove the old-ref rows. That step is not part of this brief.

## Checks

I ran every check one at a time through `eight76 heavy --class check`. The `eight76` binary printed "this build is stale", so I did not rebuild it.

| Check | Command | Result |
| --- | --- | --- |
| CLI tests (usage, accounts, profiles, preflight) | `vitest run --maxWorkers=1` on `usage-collector`, `usage-snapshot`, `usage-agy-buckets`, `usage-preflight`, `usage-preflight-command`, `accounts-command`, `profiles-cli`, `preflight` | 8 files, 99 passed, 1 skipped (the skip was already there) |
| CLI tests (delegations, daemon integration) | `vitest run --maxWorkers=1 src/daemon/delegations.test.ts src/daemon/daemon.integration.test.ts` (the other two paths I passed don't exist) | 2 files, 60 passed |
| API tests | `vitest run --maxWorkers=1 delivery.usage.test.ts delivery.accounts.test.ts` | 2 files, 33 passed |
| CLI typecheck | `pnpm typecheck` in `cli` | First two attempts were OOM-killed (exit 137; host had 0.9 to 2.4 GB available). Third attempt, at 3.1 GB available with `NODE_OPTIONS=--max-old-space-size=4096`, ran to completion: **fails** with 9 errors, none in a changed hunk or reported against a changed file: `delegations.test.ts:1411`, `engine.ts:3113`, `proc-scan.ts:691-692`, `root-sandbox.test.ts:44`, `hook-lineage.test.ts:424-454`. The one error in an edited file (`delegations.test.ts:1411`, `engine.ts:3113`) is outside the lines I changed. I take them as already there, probably from a stale SDK build, but did not confirm that against a clean tree. |
| Typecheck of `apps/api` and `sdk` | not run | Skipped as instructed because hz-main is shared and these projects exceed its memory |
| CLI build | `pnpm build` (tsup) | ESM build succeeded. The type-declaration step was OOM-killed. `dist` is untracked and not installed. |

Fixture coverage:
- agy `/usage` JSON, `claude -p /usage` and Codex `account/rateLimits/read` are parsed from captured output (`cli/src/daemon/__fixtures__/usage/`, `usage-collector.test.ts`).
- The profile guard is covered in `profiles-cli.test.ts` and `preflight.test.ts`.
- Dimensions, clearing and skip-while-exhausted are in `usage-snapshot.test.ts`.

I did not write a dedicated test for the agy link-confirmation flow (`linkId`); `accounts-command.test.ts` changed but I did not check how much of it that covers.

## Live check (zero tokens)

I ran the worktree's built CLI (`node cli/dist/cli.js usage snapshot`) with `CLAUDE_CONFIG_DIR` set to `/root/.claude`, `/root/.claude-account2` and `/root/.claude-account3`. After removing timestamps and ages, the three outputs are byte-identical, so the result no longer depends on the caller's login. Each run took about 27 to 29 seconds.

The per-account Claude windows match `CLAUDE_CONFIG_DIR=<dir> claude -p /usage`:

| Config dir | Snapshot account | Snapshot reading | Native `claude -p /usage` |
| --- | --- | --- | --- |
| `/root/.claude` | `claude` | 5-hour 0%, weekly 100% (exhausted) | session 0%, week 100%, resets Dec 3 |
| `/root/.claude-account2` | `claude2` | 5-hour 13%, weekly 69% | session 13%, week 69% |
| `/root/.claude-account3` | `claude3` | 5-hour 17%, weekly 15% | session 17%, week 15% |

The snapshot lists every configured account, so one output covers all three. The `agy` account (agy1) is shown as `collector paused · set HOME`: the guard working, since several agy logins exist and its profiles set no `HOME`. Its rows are older readings. One earlier first run, before the 3-way comparison, hit my 90-second `timeout` on `/root/.claude`; the three runs above all finished.

I did not install the build or restart the daemon. I removed the temporary snapshot outputs. No worker, tmux session or dev server was launched, and `dist` stays untracked in the worktree.
