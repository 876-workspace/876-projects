# Usage readings travel in the heartbeat

## Context

Readings have their own endpoint and a queue. A heartbeat goes out every 60 seconds and already sends other parts only when they change.

## Decision

- The heartbeat gets a part `ai`. An account is sent in full when anything but its read time changed. Otherwise its reference and the new read time go into `unchanged`.
- An account's `limits` is the complete list after a good read. A limit that is missing no longer exists. After a failed read, `limits` is left out and the stored ones stay.
- The queue for readings and `POST /delivery/limit-snapshots` are removed. After a time without a connection, the newest state is sent, and not each state in between.
- An organization can still see readings from any of its machines. The newest read time wins.

## Rationale

It takes one request fewer, and one place describes a machine.

## Alternatives considered

- **A new endpoint for all telemetry.** A third way to send the same facts.
- **Send everything each time.** More work for the server each minute, for nothing new.

## Consequences

The history of a window can miss a change that came and went while a machine was offline.
