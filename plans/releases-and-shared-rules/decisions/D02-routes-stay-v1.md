---
id: D02
status: accepted
date: 2026-11-15
---

# D02: HTTP routes stay `/v1/`; software versions are `0.x.y`

## Context

An earlier draft cut every route from `/v1/` to `/v0/`. The user corrected it on 2026-11-15: "the routes will be /v1
yes but all the apps themselves and apis will be versions 0".

## Decision

- The HTTP path prefix `/v1/` is the **API route version**. It stays on every route in both repositories, and clients
  keep calling `/v1/…`. It is not changed, aliased or duplicated.
- Applications, APIs (as deployable services), SDKs, the CLI, MCP and their releases are versioned `0.x.y` (D01, D05).
- The route prefix is not a software version and not a format version in the sense of D01. A new route prefix would need
  its own Decision; nothing in this plan adds one.

## Consequences

No route migration, no external registration changes, no deploy window. The former Phase 05 is removed.
