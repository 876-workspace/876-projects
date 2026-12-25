# Spend in the report and in storage

## Objective

An account has spend per day from two sources, the provider and captured usage, and one function gives the month without counting anything twice.

## Scope

- `sdk/src/ai-report/contract.ts` and a new `sdk/src/ai-report/spend.ts`
- `apps/api/prisma/schema/delivery.prisma` and a migration
- `apps/api/src/modules/delivery/delivery.account-reports.ts` and a new `delivery.account-spend.ts`

Read every decision first. Check that these exist: `sdk/src/ai-report/contract.ts`, `accounts connect` in the CLI, `UsageDailyTotal` with `cash` and `accountId` in the schema. If one is missing, stop and report which plan is not merged.

## Requirements

### 1. Report

`accountReportSchema` gets:

```ts
spend: z.strictObject({
  days: z.array(z.strictObject({
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),   // UTC
    currency: z.string().regex(/^[A-Z]{3}$/),
    amount: decimalText,                            // after discounts, before credits; can be negative
    final: z.boolean(),
  })).max(70),
  /** When the provider last updated its data, if it says so. */
  refreshedAt: unixSeconds.optional(),
}).optional()
```

- `spend` is allowed only with an `ok` read. A day and currency occur once.
- Days are replaced one by one. A day that is not in the report keeps its value, because reports hold only the latest days.
- Some providers give only a total for the month. Then `spend.month` is used instead of `days`: `{ month: 'YYYY-MM', currency, amount }`. Exactly one of the two is present.

### 2. Storage

`AccountSpendDay`: tenant, account, day, currency, amount `Decimal(28,12)`, `final`, `refreshedAt`, `observedAt`. The key is tenant, account, day and currency. `AccountSpendMonth` holds the same for a month.

Captured cash is not copied. Read it from `UsageDailyTotal` by `accountId`.

The heartbeat rules for older reports, unknown accounts and `unchanged` apply to spend too. A failed read keeps what is stored.

### 3. Month

```ts
export type AccountMonth = {
  month: string                    // YYYY-MM, UTC
  currency: string
  amount: Decimal
  basis: 'reported' | 'estimated' | 'mixed'
  soFar: boolean                   // the present day is in it
  captured: Decimal | null         // cash of captured usage in the same days
  incompleteSessions: number       // from the captured part
  asOf: number                     // the oldest time among the figures used
}
export function accountMonth(days: {
  day: string; reported: { amount; final } | null; captured: { amount } | null
}[], month: string, today: string): AccountMonth
```

It follows D01. Test it with this table, in USD:

| Day | Reported | Captured | Used |
| --- | --- | --- | --- |
| 1 | 4.00, final | 3.10 | 4.00 |
| 2 | None | 2.50 | 2.50 |
| 3 | 0.00, final | None | 0.00 |
| 4, today | 1.00, not final | 1.80 | 1.80 |

The month is 8.30, `mixed`, so far, captured 7.40.

- A month total from the provider replaces all days when it is larger than their captured sum or the month has ended. The basis is `reported`.
- More than one currency gives one `AccountMonth` each. Nothing is converted.
- Captured cash with unknown funding is not included.

### 4. API

The account in the fleet and summary answers gets `spend: AccountMonth[] | null` and `lastSevenDays: { day, currency, amount, basis }[]`. `null` means that the viewer may not see money, or that the account has none; `spendRestricted` tells which. The rule is D10 of the plan "AI usage and cost accounting": the owner and organization administrators.

Load it for all accounts of an answer with at most two queries.

## Out of scope

Readers, limits and screens.

## Verification

- The table above, a month that begins and ends, a refund that makes a day negative, two currencies.
- Database: a day that is corrected, an older report after a newer one, a failed read.
- Access: owner, administrator, member, another tenant.
- Typecheck of every package that you touch.

## Deliverables

The code, the migration, the tests, a changeset, and `plans/api-spend-in-usage-ring/reports/01-spend-in-the-report-and-in-storage.md`.
