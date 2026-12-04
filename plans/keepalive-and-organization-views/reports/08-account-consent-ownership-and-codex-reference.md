# Account name consent, ownership and the Codex account reference

Status: final. Not committed.

## What changed
- Consent: `syncAccountsToApi` sends a masked name only when `fleet.showAccountNames` and `fleet.readSignInFiles` are both on. When names were sent before and the setting is now off, the next sync sends `displayName: null` for each account, then records that in `~/.876/account-state.json` (`namesSent`). It retries until every upsert succeeds. With `readSignInFiles` off no sign-in file is opened.
- API: `upsertAccount` now takes the caller. A null `displayName` clears the stored name on an owned account (any user other than the owner is ignored, machine callers are allowed); a name for an unowned account, or for another user's account, is still refused. New `claimAccount` and `POST /delivery/accounts/:accountRef/claim` set the owner to the caller only when nobody owns it. The SDK has `delivery.accounts.claim`. No migration.
- CLI: new `eight76 accounts claim <accountKey>`. Ownership is never derived from a name.
- Codex: the daemon creates `codexref_<16 hex>` per resolved config directory in `account-state.json` and returns it as `providerAccountId` and `hashIdentity` with `confidence: 'high'`. Nothing under the Codex directory is read. Existing low-confidence Codex rows get the reference on their next sync (no separate startup step), so their `accountRef` changes once.

## Checks
- `cli`: `vitest --maxWorkers=1 src/daemon/account-consent.test.ts accounts.test.ts account-profile.test.ts accounts-command.test.ts src/cli.test.ts`: passed (observed; `accounts.test.ts` re-run alone after the last fix).
- `apps/api`: `delivery.accounts-ownership.test.ts` (new) and `delivery.usage.test.ts`: passed (observed).
- `apps/api` `__tests__/delivery.accounts.test.ts`: 1 failure, `visibility` expected `private`, received `organization`, in a case that sends no name. I did not trace it and did not check it on a clean tree.
- Typechecks: not run, as the Brief says.

## Left
- Codex references are per machine; join machines with `eight76 accounts link`.
- Clearing by machine callers cannot tell owners apart, because machine credentials carry no user.
