# Sign-in refusals and failed reads

Issue: PROJ-1096 · Report: `plans/ai-usage-ring-reliability/reports/02-sign-in-refusals-and-failed-reads.md`

## Objective

An account that reads correctly is never shown as signed out, and one machine's failed read does not spoil another machine's good reading. Follow D04.

## Scope

- `sdk/src/fleet-readiness.ts` and test
- `apps/api/src/modules/delivery/delivery.quota-windows.ts` and tests
- `apps/api/src/modules/delivery/delivery.usage.ts` (`recordLimitSnapshots`) and `delivery.usage.test.ts`

## Requirements

### 1. Newest evidence decides readiness

`authRefusal` in `sdk/src/fleet-readiness.ts` returns any suspended `auth` route for the account:

```ts
return routes.find(
  (route) =>
    route.status === 'suspended' &&
    route.reason === 'auth' &&
    route.accountRef === account.accountRef
)
```

Give it the uncleared windows and ignore a refusal when a good reading is newer. A good reading has `unreadableReason` empty, or an `unreadableAt` that is not after `observedAt`.

```ts
const lastGood = Math.max(
  ...windows.filter(readCleanly).map((row) => row.observedAt),
  Number.NEGATIVE_INFINITY
)
// keep the refusal only when route.observedAt >= lastGood
```

| Refusal at | Last good reading at | State |
| --- | --- | --- |
| 100 | none | `signed-out` |
| 100 | 90 | `signed-out` |
| 100 | 100 | `signed-out` |
| 100 | 101 | decided by the remaining rules |

This applies to account-wide and `install:` refusals alike. The other rules and their order stay the same, including `allSignedOut`.

`fleetReadyNow` uses the same function, so it changes too. Check its tests.

### 2. Suspended models on the account

In `buildGroupedAccounts` (`delivery.quota-windows.ts:311`) routes are kept unless they are a `quota` refusal with a newer available reading. Read how `routes` feeds `suspendedModels`, `status` and `nextAvailableAt` below that point. Leave out an `auth` route from those account-level values when the account has a newer good reading. Export the good-reading test from `fleet-readiness.ts` and use it in both places.

Do not remove the route from the `suspendedRoutes` the service returns, and do not write to route health. Launches still need to know that the install is refused.

### 3. Failed reads from another machine

`recordLimitSnapshots` marks the stored row when a failed read arrives for the same `observedAt`:

```ts
if (
  existing &&
  existing.observedAt === values.observedAt &&
  values.unreadableAt !== null &&
  (existing.unreadableAt === null || existing.unreadableAt < values.unreadableAt)
)
```

Before that update, skip the mark with `continue` when both are true:

- `existing.observedOnMachineId !== values.observedOnMachineId`
- the stored reading is still fresh: `values.unreadableAt - existing.observedAt < USAGE_FRESH_SECONDS` (from `sdk/src/usage-ledger.ts`)

Compare numbers of the same type; the stored columns are `bigint`. A failed read from the same machine still marks the row. A failed read from another machine marks it once the reading is no longer fresh.

Then check the case where a failed read arrives with a newer `observedAt` than the stored row. If that can replace a good percentage with an empty one, apply the same rule there and cover it with a test. If it cannot happen, say why in the report.

## Constraints

- No schema change.
- Do not add a time after which refusals expire.

## Out of scope

How a launch clears its own refusal, which was fixed earlier and stays install-scoped.

## Verification

| File | Case |
| --- | --- |
| `sdk/src/fleet-readiness.test.ts` | each row of the table in step 1, once with bucket `null` and once with `install:mch_a:~/.x` |
| same | every window has `auth-required` newer than its reading: still `signed-out` |
| `delivery.quota-windows` tests | auth refusal older than a good reading: not in `suspendedModels`, status not blocked |
| `delivery.usage.test.ts` | other machine, reading 5 min old: not marked |
| same | other machine, reading 20 min old: marked |
| same | same machine, reading 5 min old: marked |

```bash
pnpm --filter @876/projects exec vitest run src/fleet-readiness.test.ts src/usage-summary.test.ts
pnpm --filter @876/projects typecheck
pnpm --filter @876/projects-api exec vitest run src/modules/delivery
pnpm --filter @876/projects-api typecheck
```

## Deliverables

- The code and tests above
- The report, including the answer to the last paragraph of step 3
