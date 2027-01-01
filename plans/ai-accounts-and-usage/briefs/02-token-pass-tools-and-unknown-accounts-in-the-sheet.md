# Token Pass, tools and unknown accounts in the usage sheet

## Objective

The usage sheet has no raw references, no account named after a model, no limit that ended weeks ago, and no window that looks open when it is not.

## Scope

- `sdk/src/usage-summary.ts`, `gateway-usage.ts`, `fleet-readiness.ts`, `usage-ledger.ts` (`formatUsdAmount`)
- `apps/api/src/modules/delivery/delivery.quota-windows.ts` (`buildGroupedAccounts`), `delivery.fleet-access.ts` (`hiddenAccountRefs`), `delivery.accounts-service.ts`
- `cli/src/daemon/accounts.ts` and `accounts-command.ts`, only for the label and provider of a gateway account
- `src/features/usage/` and `src/features/fleet/`, where they print these values

Read D13 and D20. This phase goes into `main` by itself. Phase 6 replaces part of this code later, so keep the change small.

## Current code

- `buildGroupedAccounts` makes a group for each reference that has a reading, and uses `account?.label ?? accountRef`.
- `hiddenAccountRefs` hides only references that have an account. A reading whose account is missing is shown to every member of the organization, also when it came from a private machine.
- The gateway account has a label that was typed by hand and the provider `openai`, from its tool.
- `gatewayUsageCard` decides `exhausted` for each row alone.
- A reading without a reset becomes `old` after 15 minutes and stays in the sheet with its percentage for ever.

## Target design

| Case | Shown |
| --- | --- |
| A reading without an account | Not in the ring, the sheet or Fleet. The owner of the machine that sent it sees one line in Fleet usage: "1 reading belongs to no account", with the machine and the time. Nobody else sees it |
| An account read from the Vercel gateway | Name "Token Pass" or "Token Pass Plus", or "AI Gateway credits" without a pass. Provider Vercel, with its logo. "Used in Codex" is a detail. A label that the person typed stays only when it is not the name of a model or of the tool |
| Two keys of one Vercel team | Two entries until Phase 11. If the answer names the team, use it as the identity now |
| Month used up, 5-hour window with room | The window says "Blocked until the month resets". The account is used up until the later reset |
| Month used up and the balance is above 0 | "Pass used up. Paid credit of $4.10 is used next." The account can work |
| Month used up and no balance | "Used up until 19 January. No credit to fall back on." |
| A used-up reading without a reset | After 24 hours it is no longer shown. Before that: "Used up, reset not known" with its age |
| A reading older than 7 days | The account says "No reading since 9 December". No percentage and no meter |
| A reading between 15 minutes and 7 days old | The value with its age, as today |
| OpenCode without an account | One row under "Tools": "No published limit", with the number of machines |
| The names `claude`, `Claude` and `anthropic` | One group, by the provider |
| Amounts | `$0.00` for nothing, `<$0.01` for less than a cent, otherwise two decimals. The existing test that expects `$0.0000` changes |

Use one function for the amount everywhere: search for `formatUsdAmount`, `formatAmount` and `toFixed(4)`.

## Tests to write

One recorded example for each row of the table, and one member who does not own the machine and does not see its unknown reading.

## Out of scope

Which account the ring chooses, and the new layout (Phase 20).

## Verification

The tests, the existing tests of `usage-summary`, `gateway-usage`, `fleet-readiness`, `delivery.fleet-accounts`, `src/features/usage` and `src/features/fleet`, the typecheck and lint. Pictures of the sheet and Fleet usage.

## Deliverables

The code, the tests, a changeset, and `reports/02-token-pass-tools-and-unknown-accounts-in-the-sheet.md`.
