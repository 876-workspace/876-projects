# Account names and plan details

## Summary

Partial implementation. Do not merge as complete: consent, ownership, account reference stability and verification need further work.

## Changes

Added masked profile extraction for Claude `.claude.json` and agy `google_accounts.json`, machine settings, account schema and migration, Fleet presentation, and an API guard against adding names to unowned accounts. The Codex reader no longer accesses `auth.json` token fields. The daemon sync reads profile metadata only when `fleet.readSignInFiles` is true and sends names only when `fleet.showAccountNames` is also true.

Claude metadata offers `oauthAccount.emailAddress` and `subscriptionType`; agy's non-token `google_accounts.json` offers `active` but no plan. Codex's history usage parser recognizes `plan_type` but does not retain it; no non-token email source was found in the inspected readers. These observations are from code, not personal account files.

## Known limitations

- Account sync happens at enrollment or account commands, so changing preferences does not immediately clear or refresh a previously stored name. The existing identity paths outside sync can still read non-token metadata without the new consent setting.
- The daemon does not establish an account owner when it syncs. The API rejects a non-null name on an unowned account to avoid exposing it organization-wide. Owner assignment and authorization need integration before names work for those records.
- Removing Codex token-field access breaks the existing cross-machine identity test. With sign-in reads disabled, resolving a previously metadata-derived account reference may also produce a different machine-local reference. A safe migration or persisted non-secret reference strategy is needed; account linking was out of scope.
- Codex plan extraction from the existing usage data and agy plan extraction remain incomplete. The flag-off test asserts no name is sent but does not prove all sign-in reads are absent. API ownership, full email rejection, opt-out revocation, and end-to-end rendering need tests.
- The new setting is local machine configuration; it is not integrated with the PROJ-288 setting, which was not present in the inspected code. Formatting affected existing lines in changed files.

## Verification

| Check | Result |
| --- | --- |
| `pnpm --filter @876/agent-runtime exec vitest run src/daemon/account-profile.test.ts src/daemon/accounts.test.ts` | Failed: 11 passed, 1 failed. Codex shared account identity now falls back to low confidence. |
| `pnpm --filter @876/projects-api generate` | Passed. |
| `pnpm --filter @876/agent-runtime typecheck` | Failed: Node heap exhausted at approximately 1 GB. |
| `pnpm --filter @876/projects typecheck` | Failed: Node heap exhausted at approximately 1 GB. |
| `pnpm --filter @876/projects-api typecheck` | Failed: Node heap exhausted at approximately 1 GB. |
| `pnpm --filter @876/projects-api exec vitest run --config vitest.config.ts src/modules/delivery/delivery.usage.test.ts` | Not run: host capacity guard returned exit 75 and requested a delayed retry. |
| `git diff --check` | Passed. |
| `docs.check` | Completed with 10 open documentation requirements. |
| Root `pnpm typecheck`, full CLI and SDK tests | Not run: host capacity and the failures above. |

## Follow-up actions

Resolve identity and owner binding before enabling the name flow, make opt-out revoke existing names, connect the actual machine consent setting, complete the remaining provider readers, resolve the documentation requirements, and run privacy, API and end-to-end tests.
