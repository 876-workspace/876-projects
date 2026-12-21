# Usage readers and fresh usage readings

## Summary

Complete. Run from source on hz-main, `usage snapshot --local --refresh` now reads every
`claude*`, `agy*` and `codex` account. The installed CLI and daemon are not rebuilt, and
powerhouse still runs the old build.

## Root cause

Three separate causes.

**1. powerhouse held every collection lease while its own reads failed (main cause).**

- The lease endpoint, asked at 2026-12-21 22:25 UTC with hz-main's credential, reported
  `agy`, `agy2`, `agy3`, `agy4`, `claude`, `claude2`, `claude3` and `codex` held by
  `838bd542` (powerhouse).
- Each request renews the 10 minute lease, even when the holder's read failed, so hz-main
  was never granted one and paused those accounts.
- A watch of one hz-main daemon cycle showed one reader process, for `claude4`.
- powerhouse's failed reads marked the shared rows `reader-failed`. The `claude` rows carry
  its readings from 00:22 UTC and marks written after that. hz-main showed those marks
  while paused, and with no reader state it printed "no retry scheduled".
- Not determined: why powerhouse's readers fail. This worker did not access that machine.

**2. The default `agy` install ran with the wrong `HOME`.** `installRouteOf` set
`HOME=/root/.gemini`, so `agy` looked in `/root/.gemini/.gemini`, printed a sign-in prompt
and hung until the timeout.

**3. The 15 s Claude timeout was too short.** Reads took 5 to 12.6 s at load 12 to 17 on
4 cores, and `claude3` timed out at 15 s in one run.

## Changed files

- `cli/src/daemon/usage-snapshot.ts`: lease rules, stored reader state, failure cause,
  replacement on a new sign-in, waiting for the reader lock, error and old-reading text.
- `cli/src/daemon/usage-reader-state.ts` (new): reader state shared between processes.
- `cli/src/daemon/usage-debug.ts` (new): runs one reader and prints how.
- `cli/src/daemon/usage-command.ts`: plain view reads first; `check --verbose`.
- `cli/src/daemon/usage-collector.ts`: timeouts (Claude 45 s), failure cause,
  `runnerEnvironment`.
- `cli/src/daemon/usage-installs.ts`: digest of the signed-in identity.
- `cli/src/daemon/accounts.ts`: `agy` `HOME` is the parent of `.gemini`.
- `cli/src/fleet-context.ts`: a failed read shows its error, then the old number and age.
- Tests: `usage-snapshot`, `usage-preflight-command`, `accounts`, `fleet-context`,
  `account-launch-feedback`.

## How it works now

1. `eight76 usage` reads this machine's accounts that are older than 5 minutes or marked
   failed, records them, then reads the fleet again and shows it. A local failure appears
   on the account line.
2. `--local` reads this machine and records nothing to the ledger. `--refresh` reads every
   account and records.
3. A read someone asked for takes no lease and waits up to 60 s for a running collection.
   It ignores the collector's backoff but obeys a rate limit's retry time.
4. The daemon asks for a lease only on accounts it can read and did not last fail on.
5. Without the lease, it skips an account only while the ledger holds an unmarked reading
   under 10 minutes old. Otherwise it reads.
6. A failing account retries after 5, 10, then every 15 minutes. State is kept in
   `usage-reader-state.json` in the daemon directory.
7. When the signed-in identity differs from the last one read, the stored rows are cleared
   and earlier quota refusals are lifted. Codex is not checked, because Projects does not
   open its token files.

## Contracts

- New: `eight76 usage check --harness <h> --account <a> --verbose` (no `--model`).
- New local file `usage-reader-state.json`.
- JSON output gains `lastError.cause` and `lastReading` on fleet-context windows.
- Plain `eight76 usage` now writes to the shared ledger.

## Debug path for claude2 after the fix

```
reader claude · install claude2 · account claude2 (420a8772) · timeout 45s
argv: ["claude","-p","/usage","--output-format","json"]
binary: /root/.local/bin/claude
cwd: /root/wt/projects-usage
env set by the install: CLAUDE_CONFIG_DIR, HOME
env passed: CLAUDE_CONFIG_DIR, HOME, NODE_PATH, PATH, PWD
exit: 0 · 10317 ms · timed out: no · spawn error: none
stdout:
  You are currently using your subscription to power your Claude Code usage
  Current session: 82% used · 2h 18m of 5h · resets Dec 22, 1:20am (UTC)
  Current week (all models): 7% used · day 4 of 7 · resets Dec 25, 12am (UTC)
  What's contributing to your usage?
  Approximate · sessions on this machine only · shares overlap
  Last 24h · 716 requests · 13 sessions
  53% Start fresh when you switch tasks · run /clear
  13% Run fewer sessions at once · up to 4 at once
  12% Turn off 876-projects when you don't need it
  Top MCP servers: 876-projects 12%
stderr:
result: read · claude/five_hour 82% used, claude/weekly 7% used
```

## Verification

| Check | Result | Observation |
| --- | --- | --- |
| `vitest run` on usage, fleet-context, account, keepalive, doctor, preflight, t3 files (19) | 2 or 3 fail | Last run: 275 passed, 3 failed, 1 skipped. The run before: 276, 2, 1. |
| The 2 repeating failures | pre-existing | Both failed before any edit: `defaults bare usage to quota…` (expects "80% left", gets "20% used") and `publishes recovery from an explicit refresh…` (`writeRouteRemote` not called). |
| `preflight.test.ts` alone | passed | 34 of 34. Its one failure in the last full run was at load about 20. |
| `tsc --noEmit` in `cli` | passed | After one type error was fixed. Earlier attempts were OOM-killed. |
| `tsc --noEmit` in `sdk` | passed | No `sdk` files changed. |
| `eslint` on changed files | passed | 0 errors, 8 unused-name warnings. |
| `prettier --check` | passed | New files and those Prettier-clean before; the others were not reformatted. |
| `usage snapshot --local --refresh` from source | passed | All accounts `healthy` except `opencode` (no reader); 70 s. |
| Plain `usage` from source | passed | 5 s with fresh readings. |
| `docs.check` | not run | Refused: "project is outside the authorized scope". |

## Deviations and limitations

- The "different account" on `claude2` was not confirmed: its signed-in id matches the
  stored one. The 100% was the unrenewed 12-20 reading; a fresh read says 7% weekly.
- The account reference still follows the id stored in `accounts.json`, so readings of a
  new sign-in are filed under the old reference.
- Marks from another machine carry only `reader-failed`. Sending the cause needs an API and
  database change.
- Plain `usage` reads accounts one at a time, so it can take over a minute when stale.
- The live runs wrote real readings from hz-main to the shared ledger, took leases for the
  two `claude4` references, and created `~/.876/daemon/usage-reader-state.json`.
- A test run created `/home/test`; it was removed and that test now uses a temporary home.

## Follow-up actions

1. Rebuild the CLI and restart the daemon on hz-main **and powerhouse**. Until powerhouse
   is updated it keeps the leases and keeps marking rows; hz-main reads anyway when it sees
   a mark or an old reading.
2. On powerhouse, run `eight76 usage check --harness claude --account claude --verbose` to
   find why its reads fail.
3. The merged view still shows `agy2` and `agy4` signed out, from server refusals dated
   12-20 22:56 and 12-21 04:13 UTC. A read on another install does not lift them.
4. The ledger also holds a 12-character `claude4` reference (`ffcf86c807cd`) with a stale
   failed row. Its writer was not traced.
5. Consider having the API ignore a failure mark from one machine against another's fresh
   reading, and end a lease when its holder reports a failed read.
6. Run `docs.check` on the changed paths from the orchestrator session.
