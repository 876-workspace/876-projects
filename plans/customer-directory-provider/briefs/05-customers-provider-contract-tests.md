# Add the customers provider conformance suite

## Objective

A reusable test suite checks any `CustomersProvider` against the contract rules, so the local and hosted providers behave the same. It runs against the local provider in this repository.

Tracking: Issue PROJ-821; plan "Customer directory independent of Billing", Phase 5; branch `feat/customers-provider/phase-5` → pull request into `feat/customers-provider`. Needs Phase 2 merged; can run beside Phase 3.

## Read first

Brief 02 section 1 (contract and rules). `sdk/src/testing/` (existing exported test helpers and how `package.json` exports them).

## Requirements

`sdk/src/testing/customers-provider-contract.ts` exports:

```ts
export function customersProviderContract(options: {
  name: string
  createProvider(): Promise<CustomersProvider> | CustomersProvider
  organizationId: string
  otherOrganizationId?: string  // enables tenant isolation cases
  reset?(): Promise<void>
}): void
```

It registers vitest cases (`describe`/`it` from `vitest`):

1. Operations present exactly when the matching capability is true.
2. Create then retrieve returns the same record; `name` follows the kind rule.
3. Invalid input returns `customers/invalid`, never throws.
4. Unknown id returns `customers/not-found`.
5. List orders by name then id; pagination with `limit: 2` visits every record once; `hasMore` false on the last page.
6. `search` true: `query` matches name, company and email case-insensitively.
7. `archive` true: archived customers leave the default list and appear with `status: 'all'`; restore brings them back.
8. `contacts` true: one primary at most; removing the primary leaves none.
9. Same `idempotencyKey` twice creates one customer.
10. With `otherOrganizationId`: records from one organization are not found from the other.

Export it from `@876/projects/testing`. Wire it in `apps/api/src/providers/customers/__tests__/local.contract.test.ts`, gated by `PROJECTS_CUSTOMERS_DB_TESTS=1`.

## Verification

Run the suite against an in-memory fake in `sdk/src/testing/customers-provider-contract.test.ts` so it runs without a database, and against local if a database is available (otherwise report not run). `pnpm --filter @876/projects typecheck`.

## Deliverables

- Pull request titled `test(customers): Add the customers provider conformance suite`.
- Report at `plans/customer-directory-provider/reports/05-customers-provider-contract-tests.md`.
