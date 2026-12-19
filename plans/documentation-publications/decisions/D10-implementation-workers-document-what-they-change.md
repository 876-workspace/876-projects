# Implementation workers document what they change

## Context

`sdk/src/guidance/charter.ts` makes docs the last phase of every plan, written by a Gemini worker after merge. It depends on a second launch and is often skipped.

## Decision

The worker that changes a contract drafts its documentation in the same Run: the changed entity, its types, the endpoint it calls, new error codes, and the publication if it is missing. Unrelated gaps are recorded and never block. Dedicated docs workers remain for backfills (Phases 14 and 15) and large initiatives.

## Consequences

The charter rule is replaced, not appended to, and synced with `eight76 guidance sync`.
