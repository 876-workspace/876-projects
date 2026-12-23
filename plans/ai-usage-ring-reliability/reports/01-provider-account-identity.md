# Provider account identity report

## Summary

An AI account now has one reference on every machine that is signed in to it. Its plan name follows what the provider reports, old duplicates leave the usage list, and OpenCode shows as one tool without limits.

## Changes

- **Reference:** the daemon works an account's reference out from the provider identity first, then from a full saved reference, then from the install. A saved value that is not 64 characters is ignored and logged once per account.
- **Validation:** `accountRef` must be the full 64 characters wherever an account is written, in the API, the SDK and `--account-ref`. Reads stay loose, so older rows can still be found.
- **Plan name:** a detected plan wins over the saved label in the sync, the account command and keepalive. The API keeps a plan that a person chose on the server when a daemon only reports a label.
- **Abandoned accounts:** a subscription account with no install, no plan and no reading is left out of the fleet, unless disabled accounts are asked for.
- **Tools without limits:** `FleetUsageAccount.unlimited` marks them. Every install of the same tool becomes one entry, last in the list, and never sets the ring.

## Changed files

- `.changeset/usage-account-identity.md`
- `apps/api/src/modules/delivery/__tests__/delivery.accounts.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts`
- `apps/api/src/modules/delivery/__tests__/delivery.delegations-http.test.ts`
- `apps/api/src/modules/delivery/delivery.accounts-service.ts`
- `apps/api/src/modules/delivery/delivery.context-service.ts`
- `apps/api/src/modules/delivery/delivery.execution-sweep.test.ts`
- `apps/api/src/modules/delivery/delivery.fleet-status-access.test.ts`
- `apps/api/src/modules/delivery/delivery.quota-windows.ts`
- `apps/api/src/modules/delivery/delivery.usage.test.ts`
- `cli/src/daemon/accounts-command.test.ts`
- `cli/src/daemon/accounts-command.ts`
- `cli/src/daemon/accounts.test.ts`
- `cli/src/daemon/accounts.ts`
- `cli/src/daemon/keepalive-command.ts`
- `cli/src/daemon/keepalive.ts`
- `cli/src/daemon/usage-debug.ts`
- `sdk/src/accounts.ts`
- `sdk/src/usage-summary.test.ts`
- `sdk/src/usage-summary.ts`
- `src/features/usage/usage-fixtures.ts`

## Verification

Run on this phase's branch.

| Check | Result |
| --- | --- |
| `pnpm --filter @876/projects exec vitest run src/usage-summary.test.ts` | 12 passed in 1 file |
| `pnpm --filter @876/projects typecheck` | No errors |
| `pnpm --dir cli exec vitest run src/daemon/accounts.test.ts src/daemon/accounts-command.test.ts` | 43 passed in 2 files |
| `pnpm --dir cli typecheck` | No errors |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery` | 1673 passed, 167 skipped in 120 files (16 skipped). A first run beside two other commands had one timeout; run alone it passes. |
| `pnpm --filter @876/projects-api typecheck` | No errors |

The timeouts and the skipped tests are not from this work: the skipped ones need a database.

## Deviations

- Four API tests failed before this work and are fixed here, because the Brief's command runs them. Two described an older recipe and sweep. The other two showed a real fault: when an earlier report had both "Not done" and "Notes for the orchestrator", only the first reached the next Brief, and a "none" hid the other. Both now arrive, under "Follow-up actions".
- The fleet access test's accounts now have an install. They had none and no recent reading, which is what this phase leaves out.
- The keepalive and usage debug commands also print the full reference, because the decision on account identity asks every command to. The Brief names only the account command.
- The server-side rule that keeps a plan chosen by a person was needed so that reporting a label could not undo that choice.

## Known limitations

- A Codex identity is minted by the machine. It now outranks a full saved reference, as the Brief's table says, so a Codex account that relied on a saved reference starts a new history.
- With sign-in files turned off, Antigravity's sync uses the saved or install reference while its usage reads use the identity they see. This was already so.
- A duplicate that has a plan stays listed until it is removed by hand, which the runbook covers.

## Follow-up actions

- Follow the runbook's steps before the daemons are updated.
