---
id: D18
status: accepted
date: 2026-11-09
decided-by: user
---

# D18: One edition feature map

## Status

Accepted (user, 2026-11-09: "we need a way for the AIs to remember what features are shared, what features are community only vs cloud only").

## Context

Edition facts are spread across ADR 035, provider defaults, the runtime capabilities endpoint, the module catalog, and the hosted package. Agents rediscover them, or guess, every session.

## Decision

- A typed map `EDITION_FEATURES` in `sdk/src/product/editions.ts` lists every edition-relevant feature: `{ key, availability: 'shared' | 'community-only' | 'cloud-only', gate, owner, summary }`.
- `docs/architecture/editions-feature-map.md` is the human and agent view. A test asserts that its table equals the typed map.
- Tests assert that capability gates name real `RuntimeCapabilities` fields and that Community's local providers report every cloud-only capability as off.
- `AGENTS.md` routes edition-boundary work to the doc. Any change that adds or moves a feature updates the map in the same commit.

## Rationale

There is one place to look and one place to change, and drift fails a test instead of misleading an agent.

## Alternatives considered

- Memory notes per agent: rejected, because they are per-harness and per-user, and invisible to others.
- Docs only: rejected, because docs drift silently.

## Consequences

Phase 14 builds it. The orchestrator writes the doc and the AGENTS.md row in Phase 00.
