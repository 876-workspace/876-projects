# What an account reports beats what was entered

## Context

Subscriptions change all the time: a trial ends, a promotion runs out, a plan is cancelled or a new one starts. Labels that a person or a tool saved once stay for ever. On 2026-12-25 two accounts were still "Pro" after they had become free, and orchestrators kept choosing a model that they no longer had.

## Decision

- Facts about an account have a source and a time. In this order: what the account's own tool or provider reports now; what follows from its limits and models; what a person entered.
- An entered plan is only used while nothing contradicts it. When a report contradicts it, the report wins at once, and the owner sees the change.
- The list of models that an account offers comes from the account itself, and not from the name of its plan.
- An end date, such as the end of a trial, makes the plan "ended, checking" when it passes. It never turns into another plan by the clock alone.
- When nothing is known, the answer is "unknown". No model or limit is assumed.

## Rationale

The tool knows what it will accept in the next minute. Nobody updates labels by hand.

## Alternatives considered

- **Ask the owner after each change.** This is what happens today, and it fails.
- **Take the models from the catalog's plan.** It is right only when the plan is right.

## Consequences

Plan names can change without anyone touching them, so each change is recorded with its reason.
