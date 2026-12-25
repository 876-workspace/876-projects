# End state of a blocked session

## Context

A session that ends with a partial report gets the outcome `handed_off` and the status `completed`, and leaves the board. Nobody hears that it is blocked.

## Decision

Add the session outcome `blocked`. A final or last report with result `partial` that names a blocker gives this outcome. The execution status becomes `interrupted`, which already means unfinished work. A partial report without a blocker stays `handed_off`. Blocked sessions stay on the board until someone restarts, hands over or dismisses them.

## Rationale

`interrupted` is an existing status that no screen counts as success, so no status has to be added.

## Alternatives considered

- **A new execution status.** Every list and filter of statuses would change.
- **Keep `completed` and add a note.** That is what hid it.

## Consequences

Reports carry an optional `blocker` text. Every place that lists outcomes handles the new one.
