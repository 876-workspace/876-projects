# API accounts in the ring and sheet

## Objective

A person who pays API prices opens the usage sheet and sees what they spent this month, how much of their limit is used, and what is left on their balance.

## Scope

- `sdk/src/usage-summary.ts`
- `src/features/usage/`: ring, sheet, `usage-account-card.tsx`, `usage-account-row.tsx`, and a new `usage-spend-block.tsx`
- `src/features/fleet/account-card.tsx`; `cli/src/daemon/usage-command.ts`; `mcp/src/usage-tools.ts`

Read D01, D02 and `.agents/rules/frontend/index.md` first.

## UI specification

### Overview

API accounts are in the same list as subscriptions and use the same card, meter and text styles.

### Layout of a card

```text
OpenAI API                                   63%
Work account

$31.50 of your $50.00 limit      December, so far
[=================>          ]

Last 7 days  [small columns]          $12.80
Balance                               $18.20
Reported by OpenAI, 2 hours ago
```

- Row in the list: name, "$31.50 this month", and the share when there is one.
- Without a limit: the amount in the place of the share, no meter, and for the owner the link "Set a monthly limit".
- The lines for the last seven days and the balance appear only when there is data.

### Ring

| Situation | Ring |
| --- | --- |
| At least one counted account has a share | The fullest share, as today |
| No share, but spend | The amount without an arc: "$42", "$1.2k", in the neutral colour |
| Several currencies and no share | An empty ring; the sheet has the amounts |
| The viewer may not see money | The account does not count |

The label for screen readers says it in full: "API spend this month: 42 US dollars, no limit set".

### Texts

| Situation | Text |
| --- | --- |
| Reported | "Reported by OpenAI, 2 hours ago" |
| Estimated | "Estimated from work in Projects" with the explanation "Use outside Projects is not included." |
| Mixed | "Partly estimated" with the days that are |
| Use outside Projects | "Projects captured $41.00 of it" |
| Above the limit | "$58.00 of your $50.00 limit", in the negative tone, 116% |
| DeepSeek without credit | "No credit left" |
| Failed read | The reason and the next step, below the last known amount and its age |

### Sheet

Above the list, when at least one account has spend: "API spend this month", one line per currency. It is the sum of the accounts the person can see. It never includes subscription prices or API-price value.

### Responsive and accessibility

As the existing cards. The columns have a text with the same numbers. Tone is never the only sign.

## Requirements

- The summary calculates everything. The components only format it.
- Amounts come from decimal text. Below 1 USD show four decimals, as `formatUsdAmount` does.
- The browser makes no additional request.
- "Open history" on the card leads to the page of the plan "AI usage and cost accounting", with the measure "Paid" and the account, if that page exists.
- `eight76 usage` has a column SPEND when an account has any. `--json` has `spend`.
- `usage.summary` for agents says for API accounts: "OpenAI API: 31.50 USD this month (reported), 63% of the limit". It leaves out what the caller may not see.

## Out of scope

Charts over months, and forecasts.

## Verification

- Summary tests: each row of the ring table; two accounts with one limit; restricted money; above the limit; mixed.
- Existing ring and sheet tests stay green for people without API accounts, with no difference in the output.
- Screenshots at 390 and 1440 pixels, light and dark: with a limit, without one, and only a balance, if you can run the app.
- Typecheck and lint.

## Deliverables

The code, the tests, a changeset, and `plans/api-spend-in-usage-ring/reports/04-api-accounts-in-the-ring-and-sheet.md`.
