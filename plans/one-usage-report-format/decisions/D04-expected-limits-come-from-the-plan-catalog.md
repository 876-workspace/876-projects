# Expected limits come from the plan catalog

## Context

`buckets.json` in the CLI says which windows a tool has. `AiPlan.buckets` in the catalog says it per plan. They can disagree.

## Decision

- The catalog is the one description of what a plan includes. The server compares a report with it.
- A provider's answer always wins. A limit that the plan does not list is shown. A listed one that is not in the answer is "Not reported".
- `buckets.json` keeps only which models share a limit, and the suggested model for keep-alive. Its windows are removed where the reader or the plan gives them.
- With an unknown plan, only the reported limits are shown.

## Rationale

Providers change limits without notice, so a list can explain a reading but not replace it.

## Alternatives considered

- **A capability list per provider in code.** It is wrong as soon as two plans of a provider differ.

## Consequences

A new plan is a catalog entry and needs no release of the tools.
