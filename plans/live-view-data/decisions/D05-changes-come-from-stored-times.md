# Changes come from stored times

## Context

An agent becomes `idle` or `stalled` because time passes. Nothing is written at that moment, so a search for changed rows misses it.

## Decision

The cursor holds the server's time of the answer. A record has changed when a stored time of its session, runtime binding, todos or queue request is newer than the cursor, or when its `state` or `health` worked out at the cursor's time differs from now. The search goes back 5 seconds before the cursor. A record that left the list comes back as `{ "object": ..., "id": ..., "deleted": true }`.

When more records changed than `limit` allows, the answer holds the first of them with `has_more: true` and `cursor: null`, and the caller reads the list again. A page of changes would need a second cursor, and a caller that far behind is served better by the list.

A cursor older than one hour is refused with `live/cursor-expired`, and the caller reads the list again.

## Rationale

The states follow from stored times alone, so the server can work them out for two moments without a history table. The 5 seconds cover a write that commits after a read of the same second.

## Alternatives considered

- A table of events: more writes at every heartbeat, for a list of some tens of rows.
- Only a revision of the whole list: one active agent changes it, so nearly every answer would be the whole list.

## Consequences

A record can arrive twice. Callers replace records by id.

Three things leave no stored time and are not reported: an orchestrator that was moved under another one, a deleted record, and a Project the viewer lost access to. A caller that stays open reads the whole list again every 10 minutes.
