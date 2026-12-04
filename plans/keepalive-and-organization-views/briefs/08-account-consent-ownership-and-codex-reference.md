# Account name consent, ownership and the Codex account reference

Issue: PROJ-295. Repository: this worktree, branch feat/delegation-service-defaults. Do not commit.
Never open token files (`oauth_creds.json`, `antigravity-oauth-token`, `.credentials.json`) or token fields in `auth.json`.
Read only the files named here and the ones you change.

## Objective
Account names show only with consent and only to their owner's organization, and a Codex subscription keeps one stable identity without reading secrets. The owner accepted the three recommendations raised in the Phase 3 and Brief 10 reports.

## Current code
| Concern | Where | Today |
|---|---|---|
| Consent setting | `cli/src/daemon/machine.ts` ~106/137 (`fleet.showAccountNames`, `fleet.readSignInFiles`); passed in `daemon/index.ts` ~443 and `accounts-command.ts` ~148 | Read on the machine; when on, `accounts.ts` ~1183 sends `profile.email` as the name. Turning it off stops sending but leaves stored names on the server. |
| Name storage | `apps/api/src/modules/delivery/delivery.accounts-service.ts` `upsertAccount()` ~83 | Refuses a `displayName` when the stored account has no `ownerUserId` (`projects/forbidden`). |
| Codex identity | `cli/src/daemon/accounts.ts` ~337 | Codex/OpenAI returns `providerAccountId: null, hashIdentity: null, confidence: 'low'`. Before Phase 3 it read `tokens.account_id` from `auth.json`, which is now forbidden. |
| Local state | `cli/src/daemon/state.ts` | The daemon's state file under the eight76 runtime directory. |

## Target behaviour
### 1. Consent
| Event | Result |
|---|---|
| `fleet.showAccountNames` false | No sign-in file is read for a name; `displayName` is never sent. |
| Setting turned from true to false | On the next collection the daemon sends `displayName: null` for each of this machine's accounts; the API clears stored names for accounts owned by the caller. |
| `fleet.readSignInFiles` false | No sign-in file is opened for any metadata (names or plan details). |
Add a `clearDisplayName` path in `upsertAccount` (null clears; owner check applies).

### 2. Ownership
`ownerUserId` is set only from the authenticated caller when its machine first enrols the account, or by an explicit `eight76 accounts claim <name>` (new subcommand, sets owner to the caller if none). Never set or change ownership from a display name. Keep the existing refusal of names for unowned accounts.

### 3. Codex account reference
On first sight of a Codex config directory, generate a random reference (`codexref_<16 hex>`), store it in the daemon state keyed by the resolved config directory, and return `{ providerAccountId: <ref>, hashIdentity: <ref>, confidence: 'high' }` from then on. `eight76 accounts link` still joins references across machines. On startup, existing Codex rows with `confidence: 'low'` get the new reference (one-time, idempotent).

## Tests (vitest, `--maxWorkers=1`)
- Consent rows in 1, including the true-to-false clear.
- `upsertAccount`: clear name; refuse name for unowned; claim sets owner once.
- Codex reference: generated once, stable across calls, high confidence, no file under the Codex directory read beyond what `expandConfigLocation` resolves.
- Update the failing cases in `cli/src/daemon/accounts.test.ts`, `account-profile.test.ts` and `cli/src/cli.test.ts` ("routes eight76 accounts subcommands without dropping the subcommand") to the new behaviour.
- `apps/api/src/modules/delivery/delivery.usage.test.ts` still passes.
Additive Prisma migration only if a column is needed. Skip typechecks.

## Report
`plans/keepalive-and-organization-views/reports/08-account-consent-ownership-and-codex-reference.md`, short.
