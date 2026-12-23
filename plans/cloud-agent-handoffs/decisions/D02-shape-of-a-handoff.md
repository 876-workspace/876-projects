# Shape of a handoff

## Context

One cloud agent usually builds several phases of one plan, in order, in one chat. A delegation token (`DelegationToken`) covers one execution and lasts four hours.

## Decision

Add a handoff record with an ordered list of items, one per Brief. The key belongs to the handoff. An Execution is created for an item only when the agent starts it. A Brief is in at most one open handoff. A handoff can be created without a key.

## Rationale

The handoff exists before any work begins, so the work is visible from the moment it is given away. One key for all its Briefs means one prompt.

## Alternatives considered

- Create all the executions up front: Projects would show work in progress that has not begun.
- One delegation token per Brief: several keys in one prompt, each tied to an execution that does not exist yet.

## Consequences

Two new tables. Local workers keep delegation tokens unchanged. `execution.record_external` stays for work that was never handed off.
