# Accounts read for the usage summary

Issue: PROJ-1177 · Report: `plans/ai-usage-ring-reliability/reports/04-accounts-read-for-the-usage-summary.md`

## Objective

`GET /api/usage/summary` reads only accounts, resolves access once, accepts every time zone the runtime can format, and tells the sheet correctly whether the usage page is available. Follow D06.

## Scope

- `apps/api/src/modules/delivery/delivery.machine-service.ts`, `delivery.machine-controller.ts`, `delivery.machine-repository.ts`, `delivery.routes.ts` and tests
- `sdk/src/machines.ts`, `sdk/src/resources/machines.ts` and tests
- `src/app/api/usage/summary/route.ts` and `route.test.ts`
- `src/lib/auth/api-permission.ts` and its test

## Requirements

### 1. One function builds accounts

`fleetStatus` (`delivery.machine-service.ts:596`) loads six things at once and then builds `fleetAccounts` at line 715. Move the account part into a function in the same module folder and call it from both reads:

```ts
export async function readFleetAccounts(input: {
  organizationId: string
  tenantId: string
  now: number
  viewer?: FleetViewer
  includeDisabled?: boolean
}): Promise<ServiceResult<FleetAccount[]>>
```

`fleetStatus` also needs the machines, routes, limits and accounts for other parts of its answer. Do not make it query them twice: split loading from building, so the builder takes loaded rows and `fleetStatus` passes the ones it has. Its output must not change; the existing fleet tests are the proof.

The builder keeps every present rule: `canSee`, `hiddenAccountRefs`, canonical machine ids, `readAccountTrends`, plan summaries, the collector visibility check, and `fleetAccountReadiness`.

### 2. The small read

`canonicalizeMachines` needs machine identity, not heartbeats. Add `listMachineIdentities(tenantId)` beside `listMachines` (`delivery.machine-repository.ts:192`) that selects only what `MachineIdentityRow`, `isMachineOnline` and `canSee` read, with the same `retiredAt: null` filter. Do not include `observedProcesses` or `harnessInstallations`.

It must not query bindings, locks or executions.

Route, beside the fleet one at `delivery.routes.ts:129`, with the same guard:

```ts
router.get('/delivery/fleet/accounts', machineOperator, machines.fleetAccounts)
```

The controller parses the optional `includeDisabled` query as `fleet` does and passes the actor as viewer.

### 3. SDK

In `sdk/src/machines.ts`:

```ts
export const fleetAccountListSchema = z.object({
  object: z.literal('fleet_accounts'),
  accounts: z.array(fleetAccountSchema),
})
export type FleetAccountList = z.infer<typeof fleetAccountListSchema>
```

In `createFleetResource`, add `accounts(organizationId, query: RequestOptions & { includeDisabled?: boolean } = {})` next to `retrieve`, calling `${base(organizationId)}/fleet/accounts`. Search for a list of routes or operations that must match the API (an OpenAPI file, an MCP catalogue or a route inventory test) and add it there if one exists.

### 4. Access

`requireApiAccess` always refuses when neither `permission` nor `anyPermission` is given, so the route's second call can never pass. Keep that safe default. Add an option for modules that are reported, not required:

```ts
export async function requireApiAccess<const M extends string = never>(requirement: {
  module: string | readonly string[]
  permission?: string
  anyPermission?: readonly string[]
  feature?: string
  /** Modules to report on without requiring them. */
  report?: readonly M[]
}): Promise<ApiContext & { modules?: Record<M, boolean> }>
```

Shape the return type so that `modules` is present when `response` is `null`, and existing callers compile unchanged. Fill it with `canAccessModule(access.context, module)`.

### 5. Route

```ts
const auth = await requireApiAccess({
  module: 'delivery',
  permission: 'delivery.view',
  feature: AGENTS_FLAG,
  report: ['usage-dashboards'],
})
```

Call `projects.delivery.fleet.accounts(auth.orgId, { signal: request.signal })` and set `allUsage: auth.modules['usage-dashboards']`. Remove the second access call.

Replace the time zone check. `Intl.supportedValuesOf('timeZone')` leaves out `UTC`, `Asia/Kolkata` and `Europe/Kyiv`, which browsers report:

```ts
function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
    return true
  } catch {
    return false
  }
}
```

Limit the parameter to 64 characters. Search for other uses of `supportedValuesOf('timeZone')` that validate input. Fix the ones that reject valid zones in the same way with one shared function; leave lists of choices alone.

## Constraints

- No provider read is started by this request.
- No cached response: keep `Cache-Control: no-store`.
- The access rules for who sees which account do not change.

## Out of scope

The Fleet page keeps `fleet.retrieve`.

## Verification

| File | Case | Expected |
| --- | --- | --- |
| delivery fleet tests | existing | pass unchanged |
| delivery fleet accounts test (new) | same data through both reads | equal `accounts` |
| same | another member's private account | not returned |
| same | repository spies | bindings, locks and executions not called |
| `api-permission` test | `report` with a module that is off | `response: null`, value `false` |
| same | no permission given | still 403 |
| `route.test.ts` | module on, then off | `allUsage` true, then false |
| same | `UTC`, `Asia/Kolkata`, `America/Jamaica` | 200 |
| same | `Mars/Olympus` | 422 |
| same | access | `requireApiAccess` called once |

`route.test.ts` mocks `requireApiAccess`, which is how the permanent 403 went unnoticed. Mock the access context below it instead.

```bash
pnpm --filter @876/projects exec vitest run src/resources
pnpm --filter @876/projects typecheck
pnpm --filter @876/projects-api exec vitest run src/modules/delivery
pnpm --filter @876/projects-api typecheck
pnpm exec vitest run --config vitest.config.ts src/app/api/usage src/lib/auth
pnpm exec tsc --noEmit
```

## Deliverables

- The code and tests above
- The report, listing the database queries the new read makes
