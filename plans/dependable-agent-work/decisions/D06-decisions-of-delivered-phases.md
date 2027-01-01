---
phases: [11, 12, 13]
---
# Decisions of delivered phases

Status: agreed

## Context

Work is often delivered without a recorded approval. Its Decisions stay proposed although the code follows them. The owner said on 2027-01-01: when phases with Decisions are implemented, the Decision is accepted.

## Decision

A delivered phase accepts its agreed Decisions. A phase is delivered when all its Issues are closed and at least one is done.

- The Decisions of a phase are those that name it. A Decision that names no phase belongs to the whole Plan, and the first delivered phase accepts it.
- The record says `delivered` and names the phase. It names no person.
- The start of work alone accepts nothing without an approval, because an agent can start work by itself.
- An open question stays open, also when its phase is delivered. Then the Plan shows that work was delivered with an open question.
- In a project whose setting `decisionApproval` is `human`, delivery accepts nothing.

## Consequences

`cascadeImplementationStart` no longer tries to accept Decisions. The shared rule "Starting implementation accepts agreed Decisions" changes to: an approval or a delivered phase accepts them.
