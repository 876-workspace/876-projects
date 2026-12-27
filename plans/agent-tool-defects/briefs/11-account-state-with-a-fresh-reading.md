# Account state with a fresh reading

Issue: PROJ-1480. Report: `reports/11-account-state-with-a-fresh-reading.md`

## Objective

The Fleet summary never calls an account signed out while a newer reading of its usage exists.

## Scope

- `sdk/src/fleet-digest.ts`: only `accountEntries`
- the test file beside each of them

## Current code

- `signedOut` is true when `fleet.suspendedRoutes` has a suspended route with reason "auth" for the account.
- The reading beside it can be newer than that route: on 2026-12-27 two accounts showed "signed out" with a reading of two minutes before.
- Read the type of `suspendedRoutes` for the time it was suspended, and the type of the reading for `observedAt`.

## Requirements

1. An account is signed out only when no reading that is not stale was observed after the route was suspended.
2. When the route has no time, a reading that is not stale and younger than 15 minutes wins.
3. A reading that itself was refused does not count as fresh. Check for its refusal field.
4. The value that decides the revision follows the same rule.

## Tests to write

- Suspended at 100, reading at 200, not stale: "89% left".
- Suspended at 200, reading at 100: "signed out".
- Suspended at 100, refused reading at 200: "signed out".

## Verification

`pnpm --filter @876/projects exec vitest run src/fleet-digest --maxWorkers=2`. Read `guidance/worker-rules.md` of this plan first.
