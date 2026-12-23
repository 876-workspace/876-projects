# Source of the plan name

## Context

Plans are detected for Claude, Codex, Antigravity and the Vercel gateway. `syncAccountsToApi` sends `account.planLabel ?? detectedPlanLabel`, so a label saved once hides every later upgrade.

## Decision

The detected plan wins. A saved `planLabel` is used only when nothing is detected. A plan chosen from the catalog (`planId`) still wins over both.

## Rationale

People expect the plan to follow the account. Choosing a catalog plan is the deliberate way to override it.

## Alternatives considered

- Record who set each label: more state for a case `planId` already covers.

## Consequences

Saved labels become a fallback. Accounts with no detectable plan are unchanged.
