# Ids of queued agents

## Context

A launch that waits is a `RunDispatchItem`. It has no Execution yet, or one that has not begun.

## Decision

A queued agent has the id of its future Execution, which the request already holds in `taskId`. When both a request and an Execution exist, they are one record, and an Execution that has begun wins.

## Rationale

The id stays the same from queued to finished, so a reader never sees one agent leave and another arrive.

## Consequences

`GET /live/agents/:id` answers for a queued agent too. Its todo list is empty. A request that is cancelled or expires before an Execution exists disappears, and is not counted as failed.
