# Sign-in refusals and failed reads report

## Summary

A good reading now ends an older sign-in refusal, and a failed read on one machine no longer spoils a fresh reading from another.

## Changes

- **Readiness:** `authRefusal` ignores a refusal that is older than a good reading of the same account.
- **Fleet accounts:** the same rule applies to suspended models and the account's status, through the shared `signedInSince`.
- **Recording:** `recordLimitSnapshots` skips a failed read from another machine while the stored reading is still fresh.

## The question in step 3

The Brief asks whether a failed read can also replace a good percentage. It can. A machine whose local ledger holds a newer row without a percentage, for example one a session reported, sends that row with its failure, and it replaced the server's percentage with nothing. The same rule now covers this case and has a test.

## Changed files

- `.changeset/usage-sign-in-refusals.md`
- `apps/api/src/modules/delivery/delivery.quota-windows.ts`
- `apps/api/src/modules/delivery/delivery.usage.test.ts`
- `apps/api/src/modules/delivery/delivery.usage.ts`
- `sdk/src/fleet-readiness.test.ts`
- `sdk/src/fleet-readiness.ts`

## Verification

Run on this phase's branch.

| Check | Result |
| --- | --- |
| `pnpm --filter @876/projects exec vitest run src/fleet-readiness.test.ts src/usage-summary.test.ts` | 37 passed in 2 files |
| `pnpm --filter @876/projects typecheck` | No errors |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery` | 1679 passed, 167 skipped in 120 files (16 skipped) |
| `pnpm --filter @876/projects-api typecheck` | No errors |

The skipped tests need a database.

## Deviations

- One existing test, which marks the stored reading unreadable, now says that the failure came from the machine that made the reading. That is the case it describes.

## Known limitations

- A suspended route is not removed from storage by a good reading. It is only ignored where accounts are read, until it expires or is cleared.

## Follow-up actions

None.
