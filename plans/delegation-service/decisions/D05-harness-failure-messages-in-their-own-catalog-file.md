# Harness failure messages in their own catalog file

## Context

Quota, rate-limit and sign-in messages are one combined regex in `cli/src/end-reason.ts`. The server cannot
read them, and a new harness message means editing that regex.

## Decision

`sdk/src/ai-catalog/seed/harnesses/failure-messages.ts` lists, per launch harness id, the patterns for
quota, rate limit and sign-in failures, each with recorded example messages. A generic list covers every
harness. `cli/src/end-reason.ts` builds its matchers from that file.

## Rationale

The SDK is shared by the CLI and the server. A separate file keeps this change apart from the launch
profile table, which Phase 1 edits at the same time.

## Alternatives considered

- Fields on each launch profile: conflicts with Phase 1 and mixes launch facts with output parsing.
- Patterns stored in the database and synced: not needed yet.

## Consequences

Adding a harness message is a catalog change with a test from its recorded example.
