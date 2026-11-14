---
id: D06
status: accepted
date: 2026-11-13
---

# D06: Every relation type has one definition and one direction

## Context

`SOFTWARE_RELATION_TYPES` has ten values (`depends-on`, `uses`, `calls`, `exposes`, `consumes`, `owns-data`, `reads-from`, `writes-to`, `integrates-with`, `related`) and no definitions. `softwareVocabulary` defines kinds only. Two agents can record the same fact as `uses`, `calls` or `depends-on`.

The monorepo plan introduces two kinds of SDK (its D01): a capability SDK is the client of one service, a product SDK is the client of one product host. The map needs one way to say "this Package is the client of that".

## Decision

- Each relation type gets the one-line definition in `guidance/definitions.md` §5, stored as `softwareRelationVocabulary` in `sdk/src/software-vocabulary.ts` and used as the description of the relation input in the MCP tool.
- Direction is always from the entity being edited (A) to the target (B).
- A Package that is the typed client of a Service or an Application records `consumes`. That is the only representation of "capability SDK" and "product SDK"; there is no SDK-kind attribute.
- `related` requires a note.
- No relation type is added or removed.

## Why

The difference between `uses` (in-process), `calls` (across a runtime boundary) and `depends-on` (anything else) is what makes a dependency diagram trustworthy. Without definitions the diagram is noise.

## Rejected

- A `client-of` relation: `consumes` already says it once defined.
- An attribute `sdkKind: capability | product` on Package: it encodes one organization's architecture rule in a general product.
