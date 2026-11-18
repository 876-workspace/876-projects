---
id: D03
status: accepted
date: 2026-11-18
---

# D03: Authored docs use Markdoc, not MDX

## Context

The owner wants Stripe-grade pages with code panels, nested attributes and blocks, written by any AI. D13 of stripe-style-documentation (proposed) declined MDX. MDX compiles to JavaScript; database-stored, agent-written, multi-tenant content would run code.

## Decision

Authored sections use Markdoc with one allowlisted tag registry in `sdk/src/docs-markdoc/schema.ts`, validated in docs.write and rendered by React components in the reader. Reference structure (signatures, parameters, schemas) comes from generated sources, never from the writer. UI primitives from Fumadocs or Scalar may be reused inside our reader where Phase 0a shows they fit; no external docs framework owns routing or storage.

## Why

Markdoc is Stripe's own format, parses to an AST that can be validated, and cannot execute code. A fixed tag set is easy for any model to follow.

## Rejected

Restricted MDX (needs a sandbox or a custom compiler that bans expressions; more surface for little gain); plain Markdown only (cannot express the Stripe components).

## Consequences

Supersedes stripe-style-documentation D13. Phase 5 builds the registry and renderers.
