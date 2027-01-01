# Report contract

## Objective

One checked description of what a machine reports about its AI accounts, and one set of functions that answers questions from it.

## Scope

- New folder `sdk/src/ai-report/`: `contract.ts`, `state.ts`, `amounts.ts`, `index.ts`, and examples in `__fixtures__/`
- Exports in `sdk/package.json`, `sdk/src/index.ts` and `sdk/src/contracts.ts`

Read `../plan.md` and every decision first. This phase changes no behaviour of the product.

## Requirements

### 1. Contract

```ts
const decimalText = z.string().regex(/^-?\d{1,15}(\.\d{1,12})?$/)
const unixSeconds = z.number().int().nonnegative()
const key = z.string().regex(/^[a-z0-9][a-z0-9_.-]{0,79}$/)

export const reportAmountSchema = z.discriminatedUnion('unit', [
  z.strictObject({ unit: z.literal('percent'), used: decimalText.nullable() }),
  z.strictObject({
    unit: z.literal('money'),
    currency: z.string().regex(/^[A-Z]{3}$/),
    used: decimalText.nullable(),
    limit: z.union([decimalText, z.literal('unlimited')]).nullable(),
  }),
  z.strictObject({
    unit: z.literal('count'),
    of: z.enum(['requests', 'tokens', 'credits']),
    used: decimalText.nullable(),
    limit: z.union([decimalText, z.literal('unlimited')]).nullable(),
  }),
])

export const reportPeriodSchema = z.strictObject({
  kind: z.enum(['rolling', 'fixed', 'billing', 'none']),
  minutes: z.number().int().positive().optional(),
  startedAt: unixSeconds.optional(),
  resetsAt: unixSeconds.optional(),
})

export const reportLimitSchema = z.strictObject({
  key,
  covers: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('account') }),
    z.strictObject({ kind: z.literal('models'), name: z.string().min(1).max(100) }),
    z.strictObject({ kind: z.literal('feature'), name: z.string().min(1).max(100) }),
  ]),
  period: reportPeriodSchema,
  amount: reportAmountSchema,
  state: z.enum(['available', 'exhausted']),
  /** Key of a larger limit that this one is part of, such as a daily cap inside a monthly credit. */
  within: key.optional(),
  /** A limit that is larger for some time, as the provider says: 2 means twice as much. */
  raised: z.strictObject({ factor: decimalText, until: unixSeconds }).optional(),
})

export const readFailureSchema = z.enum([/* the reasons in D12 without nothing-reported */])

export const reportReadSchema = z.discriminatedUnion('result', [
  z.strictObject({ result: z.literal('ok'), at: unixSeconds }),
  z.strictObject({
    result: z.literal('failed'), at: unixSeconds, reason: readFailureSchema,
    lastOkAt: unixSeconds.optional(), nextTryAt: unixSeconds.optional(),
  }),
])

export const accountReportSchema = z.strictObject({
  ref: z.string().min(1).max(200),
  provider: key,
  tool: key.nullable(),
  /** Accounts that draw on one allowance name the same pool. */
  pool: key.optional(),
  plan: z.strictObject({
    label: z.string().min(1).max(100),
    /** The tool said it, it follows from the limits, or a person entered it. */
    from: z.enum(['reported', 'limits', 'entered']),
    endsAt: unixSeconds.optional(),
  }).optional(),
  /** Models the account itself offers now, as the tool names them. Left out when it does not say. */
  models: z.strictObject({
    names: z.array(z.string().min(1).max(200)).max(200),
    at: unixSeconds,
  }).optional(),
  read: reportReadSchema,
  limits: z.array(reportLimitSchema).max(40).optional(),
  balances: z.array(z.strictObject({
    key, currency: z.string().regex(/^[A-Z]{3}$/), amount: decimalText,
  })).max(10).optional(),
})

export const aiReportSchema = z.strictObject({
  accounts: z.array(accountReportSchema).max(100),
  unchanged: z.array(z.strictObject({ ref: z.string().min(1).max(200), at: unixSeconds })).max(200),
})
```

Checks beside the types:

- An `ok` read has `limits`, which may be empty. A `failed` read has neither `limits` nor `balances`.
- No two limits of an account have the same `key` and `covers`. No two balances have the same `key` and currency.
- `within` names another limit of the same account, and never itself or a circle.
- No account is in both lists or twice in one.
- `used` and `limit` are not negative. A balance can be.

A short comment on each field says what it means, because the reference page is written from it. No version field.

### 2. Amounts

`amounts.ts` compares and subtracts decimal text exactly, with `BigInt`. `usage-ledger.ts` has `decimalDifference` for numbers; move its method here and keep one implementation. Functions: `subtract`, `compare`, `shareUsed(amount)` which returns a percentage number for display, or null, and `formatAmount(amount)`: "20%", "$1.00 of $5.00", "120 of 300 requests", "Unlimited".

`shareUsed`: percent gives `used`; money and count give used ÷ limit × 100; null when a part is unknown, the limit is 0, or it is unlimited.

### 3. State

```ts
export type LimitView = {
  key: string; covers: ReportLimit['covers']; amount: ReportAmount
  usedPercent: number | null
  resetsAt: number | null
  status: 'available' | 'exhausted' | 'not-reported' | 'needs-new-reading'
  freshness: 'fresh' | 'old'
}
export type AccountState = {
  canWork: 'yes' | 'no' | 'unknown'
  /** Keys of the limits that stop it now. */
  blockedBy: string[]
  /** What pays for the next request. */
  paidBy: 'plan' | 'balance' | 'unknown'
  /** When the last blocking limit resets; null when one of them does not say. */
  worksAgainAt: number | null
  limits: LimitView[]
  problem: { reason: ReadFailure; since: number; lastOkAt: number | null } | null
}
export function accountState(input: {
  report: StoredAccountReport          // the newest good limits, plus the newest read
  plannedLimits: { key: string; covers: 'account' | 'models' | 'feature' }[] | null
  now: number
  model?: string                       // only limits that cover this model count
}): AccountState
```

Rules, first match wins, for `canWork`:

| Situation | Result |
| --- | --- |
| A counting limit is exhausted and its reset is in the future or unknown | `no` |
| No good reading, or it is old, or every counting limit needs a new reading | `unknown` |
| A counting limit has no known use and is not marked available | `unknown` |
| Otherwise | `yes` |

- "Old" is `USAGE_FRESH_SECONDS`, the existing constant.
- A limit whose reset has passed becomes `needs-new-reading`. It is never shown as empty.
- A limit that is used up blocks everything that lies `within` it, and the smaller limit then says "Blocked", not "Ready". This is the case of a Token Pass whose month is used up.
- When a plan is used up and the account has a balance above 0 that the provider uses next, `canWork` is `yes` and `paidBy` is `balance`.
- Accounts that share one allowance have the same `pool`. It is counted once.
- A limit for a feature, such as web search, never blocks work in general.
- `canWork` informs. It never refuses a launch.

### 4. Examples

Write one example file per case, and test that each passes the schema and gives the expected state: Claude with both limits; Codex with the weekly limit used up and the five-hour limit at 0; a Codex plan without a five-hour limit; free Antigravity with a weekly limit only; Token Pass with a dollar window and a monthly amount; Token Pass Plus without a window; Grok with a weekly share; OpenRouter with a key limit and a balance; an account that was never read; a failed read after a good one; an unlimited limit.

## Out of scope

Reading, sending, storing and showing.

## Verification

- Tests: the examples; one refused document per check in section 1; the rule table; a reset one second before and after now; exact subtraction of 5 and 4.99996.
- Typecheck of `sdk`.

## Deliverables

The code, the tests, a changeset, and `plans/ai-accounts-and-usage/reports/03-report-contract.md`.
