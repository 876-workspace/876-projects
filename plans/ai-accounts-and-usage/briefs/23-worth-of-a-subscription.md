# Worth of a subscription

## Objective

Before a renewal, a person sees what a subscription costs, how much of it they used, and what the same work would have cost at API prices.

## Scope

- `Subscription`, `SubscriptionHistory`, `UsageDailyTotal` and the limit history, which all exist
- A part "Worth" on the account page and a view "Subscriptions" on the accounts page

Read D10, D14 and D15, and D05 of `plans/ai-usage-accounting` about the three amounts of money. Phase 21 comes first.

## Requirements

For each subscription and its present and last period:

| Fact | From |
| --- | --- |
| Price and next renewal | `Subscription` |
| Share of the weekly or monthly limit that was used, as an average and its highest value | Limit history |
| How often it was used up, and for how long | Limit history |
| Value at API prices of the work that Projects captured | `UsageDailyTotal`, by account |
| Days with use | The same |

- One line says it in words: "Used 62% of its weekly limit. Work worth $184 at API prices for a price of $20." No score, no grade, and no advice to cancel.
- Always with its limits: "Only work that Projects saw. Chats in the Claude app are not in it." Without enough days, seven at least, it says "Too early to tell".
- The sum of prices per month, per currency. A yearly price counts as a twelfth and says so. Promotions and free plans count as 0 and are named.
- A shared pool, such as Grok and Grok Build, is counted once.
- Only for people who may see the money of the account.
- Everything is calculated from stored data in at most four queries for 50 subscriptions.

## Out of scope

Forecasts, comparisons with plans the person does not have, and invoices.

## Verification

- Tests: a month with a price change, a yearly plan, no limit history, two currencies, a pool with two accounts, someone without the right.
- Pictures with and without enough data. Typecheck and lint.

## Deliverables

The code, the tests, a changeset, and `reports/23-worth-of-a-subscription.md`.
