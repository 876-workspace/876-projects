---
phases: [12, 13]
---
# Issues drive the state of a plan

Status: agreed

## Context

A Plan starts only through its Run or a worker on a Brief. Some people use an orchestrator with workers, some let one agent do everything, and some use a cloud agent that reports nothing. All of them move Issues, by hand or through a pull request.

## Decision

The Issues of a phase are the evidence that every way of working shares. A phase Issue that moves to a started or completed state starts its phase, its Plan and the open Run of that Plan. Workers, Briefs and reports add detail and stay optional.

- A state only moves forward. Nothing here reopens a phase, a Plan or a Run.
- Only an Issue that is linked to a phase counts. Text that names a key does not.
- A canceled Issue starts nothing.

## Consequences

A plan needs an Issue for each phase. The import says which phases have none, because their state cannot follow the work.
