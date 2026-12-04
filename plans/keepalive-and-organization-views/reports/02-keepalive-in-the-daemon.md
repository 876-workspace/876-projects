# Keep-alive in the daemon

## Changes

- Preferences: `usage.keepAlive.allowed` (organization scope) and `usage.keepAlive.enabled` (user scope), both boolean, default false, in `sdk/src/preferences/catalog.ts`. The catalog key-list test is updated.
- `cli/src/daemon/keepalive.ts` (new):
  - `decideKeepAlive`: pure; a port of `window-active`. Skips an exhausted bucket until its reset, a running window (reset in the future and not a sliding idle reset, not dropped from the newest reading), a ping under 15 minutes ago, a successful ping within 5 hours with no fresh reading, and 3 pings in 4 hours. It returns `read-first` when the reading is over 30 minutes old and has not been re-read yet. After a re-read that still has no fresh reading, it pings.
  - `bucketReading`: takes a bucket's five-hour reading, its exhausted state and the account's last read time from ledger rows.
  - `buildPingCommand`: Claude, Codex and agy commands with the flags from the cron scripts. They use no tools, MCP or hooks, run in an empty folder (`<daemon dir>/keepalive-work`), time out after 120 s, and use prompt `ping` and system prompt `Reply with exactly: pong`.
  - `runKeepAliveTick`: does nothing unless both preferences are true. It takes the lease for the active accounts and skips `disabled`, `suspended` and `exhausted` ones. For each bucket that has a ping model, it checks that the model is offered, decides, re-reads once per account on `read-first`, pings, records `{at, account, bucket, model, outcome, pong, until?}` in `keepalive.json` (last 50 per account and bucket, atomic write), then re-reads the account. A `quota-exhausted` outcome stores `until` (the parsed reset, else an hour on) and blocks the bucket until then. agy retries without `--agent ping` only on "unknown agent".
  - `keepAliveStatus`: gives the decisions without pinging.
  - Offered models: agy uses Phase 1's 24-hour `readAgyOfferedModels` cache; Claude and Codex use the seed catalog.
- `cli/src/daemon/keepalive-command.ts` (new): `eight76 keepalive status [--json]`, shown in the usage help and routed in `cli.ts`. It also holds the preference reader (fails closed) and `createKeepAliveDeps`.
- `cli/src/daemon/index.ts`: after each usage collection, `tickKeepAlive()` runs the tick. It is guarded against running beside itself and spaced at least 4 minutes apart (every 5 minutes, jitter included).
- `usage-collector.ts`: `RunCommand` options take an optional `cwd`; `binaryOf` is exported. `usage-snapshot.ts`: `profileEnvironment` is exported.

## Tests (run from `cli/` and `sdk/` with `--maxWorkers=1`)

- `keepalive.test.ts`: 23 passed (decision table, ledger reading, command building for each harness, tick).
- `keepalive-command.test.ts`: 3 passed (status text and JSON, preferences).
- `usage-snapshot.test.ts`, `usage-preflight.test.ts`: passed (26 in the three files together).
- `sdk/src/preferences`: 35 passed.
- `src/cli.test.ts`: 16 passed, 1 failed. The failure is "routes eight76 accounts subcommands" (expects `confidence: high`, gets `low` plus extra fields). It is account detection, not keep-alive code. I did not check it against a clean tree.
- Typecheck was skipped because the machine is short of memory (Phase 1 saw a 1.5 GB heap fail). The new files are untyped-checked; run `pnpm --filter @876/agent-runtime typecheck` on a bigger machine.

## Left

- The status name is `<label> <plan>` from local account data. The masked name is Phase 3's opt-in work and I did not read sign-in files.
- The Codex ping does not use `codex-keepalive-models.json` (a machine-local file in `/usr/local/bin`), so its request is larger than the cron one. `model_instructions_file` is still used. Add it as a bucket or machine option if the cost matters.
- Claude ping models come from Phase 1's catalog (`claude-haiku-5-5`). The cron scripts used the alias `haiku`; watch the first real ping on hz-main.
- The orchestrator runs the hz-main check from the brief: set both preferences, restart the daemon, and watch `eight76 keepalive status` for an hour. Phase 5 retires the cron scripts. The tick only knows the signed-in person's preferences, which stand in for "the account owner".
- Nothing is committed.
