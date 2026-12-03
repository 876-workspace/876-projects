# Keep-alive in the daemon

Issue: PROJ-297. Decisions: D01, D02, D04.
Repository: /root/wt/delegation-service (branch feat/delegation-service-defaults). Edit only there. Do not commit.
Read `AGENTS.md`, `cli/README.md` and the plan `plans/keepalive-and-organization-views/plan.md` first.
Never open or read token files: `oauth_creds.json`, `antigravity-oauth-token`, `.credentials.json`, or token fields in `auth.json`.
Write your report to `plans/keepalive-and-organization-views/reports/` and finish with the execution report.

## Objective
With both preferences on, the daemon starts each active subscription's next 5-hour window with one ping per bucket when the last ends. With either off, it never pings.

## Current code
- Reference behaviour (port it, don't call it): `/usr/local/bin/window-active` (Python), `/usr/local/bin/claude-window-keepalive`, `codex-window-keepalive`, `agy-window-keepalive`. Read them in full.
- Usage ledger: `/root/.876/daemon/usage.json`, written by the usage reader in `cli/src/daemon/usage-preflight.ts`. That file also has `lease(accountRefs)` (line about 51 and 178), which returns the refs this machine may read.
- Accounts: `cli/src/daemon/accounts.ts` (status `active`, `exhausted`, `suspended`, `disabled`; config dir per account).
- Preferences: `sdk/src/preferences/catalog.ts` (entries with `key`, scope, default), read through `sdk/src/delegation-policy.ts`.
- Buckets: `cli/src/daemon/buckets.ts` after Phase 1 (`ping`, `isPingModelOffered`).
- Exit classes for the ping result: `cli/src/daemon/request-exit-class.ts`, `cli/src/end-reason.ts`.

## Target shape
1. Preferences in the catalog: `usage.keepAlive.allowed` (organization scope, boolean, default false) and `usage.keepAlive.enabled` (user scope, boolean, default false). Describe them in plain words.
2. `cli/src/daemon/keepalive.ts`:
   - `decideKeepAlive(input): {action: 'ping'|'skip'|'read-first', reason: string}`. Pure. Input: the bucket's latest ledger reading (used percent, reset time, read time), the last pings for this account and bucket, and now. Rules from D02: running when used > 0 and reset in the future; running when a ping succeeded within 5 hours and no reading contradicts it; `read-first` when the reading is older than 30 minutes; at most one ping per 15 minutes, 3 per 4 hours, and 1 per 5 hours without a fresh reading.
   - `buildPingCommand(harness, account, ping)`: no tools, no MCP, no hooks, empty working folder under the daemon state folder, 120 s timeout, prompt `ping`, system prompt `Reply with exactly: pong`. Claude: `--safe-mode --strict-mcp-config --tools "" --system-prompt … -p ping --model <m> --effort low --output-format json` with `CLAUDE_CONFIG_DIR` of the account. Codex: `codex exec` with the account's `CODEX_HOME`, `-m <m>`, `-c model_reasoning_effort=low`, read-only sandbox, `--skip-git-repo-check`. agy: `agy -p ping --model <m>` with the account's home. Copy the working flags from the cron scripts.
   - `runKeepAliveTick(deps)`: does nothing unless both preferences are true for the account owner. Takes the lease for active account refs; for each leased account and each bucket of its harness whose ping model is offered, decides; on `read-first`, asks the usage reader for that account, then decides again; on `ping`, runs the command and records `{at, account, bucket, model, outcome, pong: boolean}` in `keepalive.json` in the daemon state folder (keep the last 50 per account and bucket). A `quota-exhausted` outcome marks the bucket and isn't retried until its reset.
3. Schedule the tick every 5 minutes in the daemon, after usage collection, never in parallel with itself.
4. `eight76 keepalive status`: per account (masked name if present, else harness and plan) and bucket, the decision and reason now, last ping and outcome. `--json` too.

## Tests
- `keepalive.test.ts`: decision table (idle slide, running, stale reading, rate limits, exhausted until reset); the tick does nothing when either preference is false; pings only leased refs; skips `disabled` and `suspended`; one ping per bucket; a missing ping model is skipped.
- Command building for each harness (no real model call in tests).

## Verification on hz-main (orchestrator)
Set both preferences for the owner, restart the daemon, watch `eight76 keepalive status` for an hour.

## Out of scope
Removing the cron scripts (Phase 5).
