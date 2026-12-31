# Calls with one meaning run

Status: agreed

## Context

Until now a write is never changed and then run: `corrections.ts` answers with the corrected call, and the agent sends it again. That costs a second call and shows an error each time.

## Decision

A call runs when only one meaning is possible and nothing that was sent is lost. That holds for writes too. The Briefs name each case; there is no general guessing of field names in writes.

A call is still refused when:

- two meanings are possible,
- a value would be dropped,
- the caller does not own the session or record, or
- the action cannot be undone and `confirm` is missing.

A call that comes too late and has nothing left to do, such as `end` for a session that has ended, answers without an error and says what the state is and what was not saved.

## Consequences

The sentence at the top of `corrections.ts` changes with it.
