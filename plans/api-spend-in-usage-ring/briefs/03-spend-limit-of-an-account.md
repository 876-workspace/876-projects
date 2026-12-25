# Spend limit of an account

## Objective

The owner of an API account sets a monthly amount and gets a notice when it is nearly used and when it is used up.

## Scope

- `Account` in `delivery.prisma`, the accounts service and routes, `sdk/src/resources/`
- `delivery.notice-service.ts`
- The account's settings in `src/features/fleet/` beside `account-keepalive-settings.tsx`, and `eight76 accounts`

Read D03 first.

## Requirements

- `Account.spendLimitAmount Decimal(18,4)?` and `spendLimitCurrency`. Both or neither. Above 0.
- `PUT /delivery/accounts/:accountRef/spend-limit` with `{ amount, currency }` or null, in the form of the existing `keep-alive` route. The owner may change it, and an administrator for an account without an owner. Others get the same answer as for the keep-alive setting.
- Only accounts of the kind `api` can have one. An `install` account whose captured usage has cash can have one too.
- After new spend arrives for an account, compare its month with the limit, in the same currency only. At 80% and 100% create one notice for the owner, once per month, step and limit. A raised limit allows the steps again.
- Notice: "OpenAI API spend reached 80% of your 50 USD limit for December", with "estimated" when the basis is not `reported`. Its link opens the account.
- Captured spend changes often. Do the check at most once per account and heartbeat, and only when the account has a limit.
- Form: an amount, the currency from the account's spend, and the text "Projects tells you when you get close. It never stops your work." Removing the limit is one action.
- `eight76 accounts spend-limit <name> <amount> [--currency USD] | --clear`.
- No code path that admits or refuses a launch reads this limit. Add no check there.

## Out of scope

Limits per week or project, and limits that a provider enforces.

## Verification

- Service tests: owner, administrator, member; kinds; other currency; each step once; a raised limit; a new month.
- One component test: a failed save keeps the text that was typed.
- Typecheck and lint.

## Deliverables

The code, the migration, the tests, a changeset, and `plans/api-spend-in-usage-ring/reports/03-spend-limit-of-an-account.md`.
