# Limits count the data and the text

## Context

Each answer has text and structured data. The caps in `context.ts` apply to the text only, while at least one coding tool shows the agent the data.

## Decision

- A limit applies to each of the two by itself.
- The data never holds the same fact twice, and never holds a copy of the text.
- The limits are in one file, `mcp/src/gateway/limits.ts`, and a check in the repository uses them.

## Rationale

It is not known which part a tool shows, so both must be short.

## Alternatives considered

- **Return only text.** Programs read the data.
- **Return only data.** Some tools show only text.

## Consequences

`{ text, data }` pairs in the context become plain data.
