# Keep-alive settings per account

Issue: PROJ-301. Repository: this worktree. Do not commit. Read only the files named here and the ones you change.

## Objective
Keep-alive is a per-account policy the user configures; Projects ships no model choice for anyone.

## Current code
- `cli/src/daemon/buckets.json`: each bucket has a fixed `ping: { model, effort }` (claude-haiku-5-5 low, gpt-6-luna low, gemini-4-hydrogen-low, claude-sonnet-5-5-low).
- `cli/src/daemon/keepalive.ts`: tick every 30 min (`KEEPALIVE_TICK_MS`), pings when the window has closed, at most 3 tries in 4 hours, 15 min apart; uses Phase 1's offered-model cache.
- Preferences `usage.keepAlive.allowed` (organization) and `usage.keepAlive.enabled` (user) in `sdk/src/preferences/catalog.ts`.

## Target behaviour
1. Account setting `keepAlive` on the account record (server, SDK, `eight76 accounts keepalive <account> ...`, Fleet account page):
   `{ enabled: boolean, policy: 'after-reset' | 'schedule' | 'before-work', model: string | null, effort: string | null, schedule: string[] /* HH:MM local */ }`.
2. `after-reset`: today's behaviour. `schedule`: ping at the listed times if the window is closed. `before-work`: ping when a launch for this account is queued and its window is closed.
3. Model and effort come only from the setting. If unset, the tick skips that account and `eight76 keepalive status` says "no keep-alive model set". Remove `ping` from `buckets.json`; keep a `suggestedPing` there used only to prefill the setting in the UI and CLI.
4. A model the account doesn't offer (offered-model cache) is refused when saving, with the offered list.
5. The org and user preferences still gate everything. Default off.
6. One machine pings an account at a time (existing lease). Record each ping's observed quota change where the reading shows it.
7. Owner's own accounts: set `after-reset` with the four suggested models via a one-off command in the report (don't hard-code them).

## Tests (vitest, `--maxWorkers=1`)
Each policy; unset model skips; refused unoffered model; prefill from `suggestedPing`; preferences still gate. Additive migration if a column is needed. Skip typechecks.

## Report
`plans/keepalive-and-organization-views/reports/10-keepalive-settings-per-account.md`, short, including the command to set the owner's accounts.
