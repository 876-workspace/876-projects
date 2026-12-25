# Three amounts of money

## Context

One `cost` field holds a provider's charge for some work and a notional price for other work, and sums mix the two.

## Decision

| Amount | What it is | Where it comes from |
| --- | --- | --- |
| API-price value | What the tokens cost at the provider's public API price | Always calculated from the catalog price at the time of the request |
| Cash | What was charged beyond a subscription | The billed amount when a provider gives one, otherwise the API-price value marked as estimated, and only for requests that are paid per use |
| Subscription share | The part of a plan's price that this work used | Plan price of the period, times the work's API-price value, divided by all API-price value captured for that account in the period |

- The amounts are never added together.
- A tool's own estimate, such as `total_cost_usd`, is stored as `harnessEstimate` and shown nowhere as a charge.
- Subscription share appears only in detail views, is marked as an estimate, and states how much usage was captured.
- `costBasis`, `reportedCost` and `calculatedCost` are removed.

Example: a plan costs 100 USD for the period, the account's captured API-price value is 800 USD, and a run used 40 USD of it. Its share is 100 × 40 ÷ 800 = 5 USD. Its cash is 0.

## Rationale

People on a subscription want the value, and people who pay API prices want the cash. One figure cannot answer both.

## Alternatives considered

- **One amount with a label.** This is today's design, and the label is lost in every sum.

## Consequences

Missing capture makes each subscription share too large, so the view always shows the captured total beside it.
