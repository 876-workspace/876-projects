# D08 — A Brief is a reusable assignment; each Execution is one attempt

Status: accepted (2026-11-08).

## Context

Briefs bound only at launch; each retry needed a successor Brief (`predecessorBriefId`, `lineageKind`), so Phase 1 and Phase 8 of the editions work ended with four Briefs each. The user wants to "reuse briefs instead of having to write a superseded brief".

## Decision

- Any number of Executions may reference one Brief. A retry is a new Execution on the same Brief with optional `continuationOfExecutionId` and `continuationNote` (new columns). Attempt number is derived (order of creation per Brief).
- `brief_context({ brief })` is the single worker entry call: it returns the assignment and registers the calling session as an attempt (idempotent per session). It is no longer read-only.
- Successor Briefs remain only for a changed assignment (new revision of the work), not for retries.
- Every managed delegation gets a Brief (created from `task` text when none is given), so assignments are always durable in 876.

## Attach rules for `brief_context` (server)

1. Caller has no session → create the attempt Execution (parent = Brief's author execution or the resolved context parent; Run = Brief's Run) and adopt it as the caller's session.
2. Caller session is a child without a Brief → set its `briefId` (and `runId` to the Brief's Run).
3. Caller session already on this Brief → no-op (return it).
4. Caller session is a root with its own Issue/Run → create a new attempt Execution for the same harness session, adopt it, and end the root as `superseded` ("continued as attempt …").
5. Caller session is on a different Brief → error `projects/brief-attempt-conflict` naming both.
