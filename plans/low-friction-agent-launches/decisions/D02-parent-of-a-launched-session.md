# Parent of a launched session

## Context

A launch with no known caller creates a parent session by itself. Those sessions run nothing, have no harness, and made up 91 of 92 unknown sessions on 24 December 2026.

## Decision

- An orchestrator has no parent. The session that launched it is recorded as `launchedBy`.
- Every other type has the calling session as parent.
- When no caller is known, use the one live orchestrator on the same Issue. When there is none, or more than one, refuse and show `--parent`.
- A launch never creates a session for its caller, except when the caller's own conversation is known from its harness reference and only lacks a record.

## Rationale

A refused launch costs one retry. An invented parent hides who holds the slots.

## Alternatives considered

- **Keep creating parents and hide them in the live view.** The records and counts stay wrong.

## Consequences

Scripts that launch over SSH must pass `--parent`, or launch from the home machine with `--machine`.
