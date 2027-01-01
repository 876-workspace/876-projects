# Antigravity stays readable and launchable

## Context

An earlier proposal asked to switch off all reads of Antigravity and all launches of it, because Google's staff had called both a breach of the terms on 9 and 23 November 2026. Google then changed the terms. On 1 January 2027, item 6 of the [Antigravity terms](https://antigravity.google/terms) permits "running the unmodified Antigravity harness through its supported interfaces", and names "calling it as a tool or subagent from another harness" and "using the Antigravity CLI in headless mode". Staff confirmed this on 30 December 2026 in [topic 219598](https://discuss.ai.google.dev/t/219598) and described `agy usage --json` as a command that uses no model turn in [topic 218380](https://discuss.ai.google.dev/t/218380).

## Decision

- Usage is read with the unmodified program: `agy usage --json`, or `agy -p "/usage"` on a version before 1.5.22.
- Its sign-in tokens are never read or used by another program.
- An account belongs to one person. Usage is not shared, pooled or sold between people.
- The registry holds the date on which the terms were read. A remote switch can stop the reader in minutes (Phase 24).

## Rationale

The present terms decide, and they name this use.

## Alternatives considered

- **Stop it until Google confirms this product.** The forum says that it does not approve single products.

## Consequences

Two limits remain: the terms do not say how often usage may be read, and they do not speak of one person with several accounts. Idle accounts are read less often (Phase 24). Nothing switches accounts to get around a limit ([D21](D21-choice-of-account-is-not-made-to-get-around-a-limit.md)).
