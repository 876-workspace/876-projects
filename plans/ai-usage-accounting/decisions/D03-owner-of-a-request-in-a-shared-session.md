# Owner of a request in a shared session

## Context

One long orchestrator session can cover several executions. Today the first execution that uploads owns every request of the session.

## Decision

The server chooses the owner by time. Among the executions with the same native session, the owner is the one that started last at or before the request. A request before the first start belongs to the first execution.

A request stays with one owner. The cost of a session is never divided between Issues.

## Rationale

The start times are already stored, and the rule gives the same answer whichever execution uploads.

## Alternatives considered

- **Divide by time or by Issue.** It invents precision that the data does not have.

## Consequences

An upload can change the usage of an execution other than the one that sent it. Both are added up again in the same transaction.
