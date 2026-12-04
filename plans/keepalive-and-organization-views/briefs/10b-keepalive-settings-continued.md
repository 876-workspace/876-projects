# Keep-alive settings per account, continued

Issue: PROJ-301. Repository: this worktree. Do not commit.

Read `plans/keepalive-and-organization-views/briefs/10-keepalive-settings-per-account.md` for the target behaviour. A first worker did only part of it, in commit `37db3dd7c`:
- `sdk/src/accounts.ts`: `keepAliveSettingsSchema`, `KeepAliveSettings` and `DEFAULT_KEEP_ALIVE_SETTINGS` (off by default, no model or effort).
- `sdk/src/accounts-keepalive.test.ts`: 8 schema tests, passing.

Use that schema as it is. Implement everything else in Brief 10, in this order:

1. **Storage.** Add a nullable JSON `keepAlive` column to the account model in `apps/api/prisma/schema/`, with an additive migration under `apps/api/prisma/migrations/` (`ALTER TABLE ... ADD COLUMN`). Return the setting on the account read in the delivery accounts module (`apps/api/src/modules/delivery/delivery.accounts*.ts`), parsed with the schema and falling back to `DEFAULT_KEEP_ALIVE_SETTINGS`. Add an update endpoint next to the existing account updates, with the same permission checks. Add the matching SDK client method beside the other account methods.
2. **Offered models.** When saving, refuse a model the account doesn't offer, and include the offered list in the error. On the server, use the offered models the daemon already reports for that account. If none are recorded, accept the model and say so in the response. Don't invent a second cache.
3. **CLI.** Add `eight76 accounts keepalive <account> [--enable|--disable] [--policy after-reset|schedule|before-work] [--model <m>] [--effort <e>] [--at HH:MM ...]`, next to the existing `accounts` subcommands. With no flags, print the current setting and the bucket's `suggestedPing` as a hint.
4. **Buckets.** In `cli/src/daemon/buckets.json`, rename each bucket's `ping` to `suggestedPing`. Update its readers: use it only as a hint and to prefill the setting, never as the model a ping runs with.
5. **Daemon.** In `cli/src/daemon/keepalive.ts`, read each account's setting.
   - `after-reset`: today's behaviour.
   - `schedule`: ping at the listed local times when the window is closed.
   - `before-work`: ping when a launch for the account is queued or held and its window is closed. Expose a function the launch path calls; call it from the existing queue or hold point in the daemon.
   - No model set: skip the account, and make `eight76 keepalive status` (or the existing keep-alive status output) show "no keep-alive model set".
   - The org and user preferences in `sdk/src/preferences/catalog.ts` still gate everything.
   - Keep the existing lease, so one machine pings an account at a time.
   - Record the quota change a ping produced when the next reading shows it, using the existing ledger record.
6. **Fleet page.** Add a keep-alive settings section to the account page, editing the same fields, with `suggestedPing` prefilled when the model is empty. Another worker is changing the Fleet page in this worktree right now (`src/features/fleet/*`, `src/ai/branding/*`, `account-card.tsx`). Do this step last, and keep it to a separate new component file plus a minimal mount point.

## Tests (vitest, `--maxWorkers=1`)

- Each of the three policies.
- An unset model skips the account.
- An offered-model refusal.
- `suggestedPing` prefill.
- The preference gate.
- API save and read round trip.
- The CLI flag parsing.

Skip typechecks.

## Report

`plans/keepalive-and-organization-views/reports/10-keepalive-settings-per-account.md`, short. Include the exact commands to set the owner's accounts (claude, claude2, claude3, codex, agy2, agy3) to `after-reset` with the suggested models.
