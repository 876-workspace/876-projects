# Identity of a usage record

## Context

A record is keyed by its source and often by its position in a file. Two sources for one request give two records, and a corrected reading is refused as a duplicate.

## Decision

- Every record has a `requestKey` that is unique in the organization and comes from the provider's own id where there is one.
- A reading with a known `requestKey` updates the record. Between two sources, each count keeps the larger value that is not null.
- A record says what it measures in `grain`: `request`, `turn` or `session-total`.
- A finished re-read of a session replaces everything stored for that session by a reader.
- A `requestKey` of another session is never overwritten. It is reported as a conflict.

| Tool | `requestKey` |
| --- | --- |
| Claude Code | `claude:<requestId>`, or `claude:msg:<message id>` without one |
| Codex with records | `codex:<response_id>` |
| Codex with events only | `codex:<root session>:<running total>:<running input>:<running output>` |
| Grok | `grok:<session>:<turn number>` |
| OpenCode | `opencode:<message id>` |
| Antigravity | `agy:<execution>:<turn index>` |
| Self-reported | `client:<execution>` |
| Stored before this change | `legacy:<source>:<old id>` |

## Rationale

A partial count is always lower than the final one, so the larger value is the later one. No reader revision number is needed, because a re-read replaces the session.

## Alternatives considered

- **One record per source, chosen when reading.** Every query would have to choose.
- **A parser version on each record.** The repository rule forbids version fields before launch, and a re-read does the same.

## Consequences

The old unique key and `sourceEventId` are removed. Old records stay under a `legacy:` key until a re-read replaces them.
