# The ring shows the single most-used limit

Status: accepted (proposed by the orchestrator, accepted by the owner 2026-12-14; the next orchestrator may revise)

## Context

The Claude app ring shows one account's session limit. Projects has several providers and accounts, each with a five-hour, weekly and model-scoped limits.

## Decision

The ring shows the highest `usedPercent` among fresh, account-wide limits (`scopeModel === null`, `usageWindowStatus === 'fresh'`) across the accounts in scope, coloured by `usedTone`, with that limit's provider mark. A limit in state `exhausted` counts as 100. Model-scoped limits appear in the sheet but do not drive the ring.

## Alternatives

- One ring per provider in the header: too wide for a phone top bar.
- A segmented ring with one arc per provider: hard to read at 32 px.
- An average: hides the account that is about to stop work.

## Consequences

The number always answers "how close is the nearest stop". Provider chips in the sheet give the per-provider view.
