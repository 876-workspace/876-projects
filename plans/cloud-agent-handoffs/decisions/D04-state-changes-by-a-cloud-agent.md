# State changes a cloud agent can make

## Context

Local workers already have rules: the first claim moves the Issue to In progress, and a completed final report completes the Brief and moves the Issue to In review.

## Decision

Cloud agents follow the same rules through the same functions. Starting claims the Issue. Finishing saves a final report. Blocked is a state of the handoff item and does not fail the Brief. Only the orchestrator that reviews and merges moves an Issue to Done.

## Rationale

One set of rules keeps counts and insights comparable, whoever did the work.

## Alternatives considered

- Record cloud reports as partial, as `recordExternalExecution` does: the Brief would stay open after the work is finished.

## Consequences

As with local workers, the Brief and its plan phase read as complete once the report is final, while the Issue waits in review.
