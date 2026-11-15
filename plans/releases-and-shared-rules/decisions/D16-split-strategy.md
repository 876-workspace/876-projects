---
id: D16
status: accepted
date: 2026-11-15
---

# D16: How the monorepo splits (recommendation; not in this implementation)

## Decision

- **Stage 0 (now):** sparse checkouts per product and read-only splitsh-lite mirrors for AI tools; per-product agent
  routing. No code moves.
- **Stage 1:** release in place (Phases 06–12). Required before any move.
- **Stage 2:** one product switches from `workspace:*` to exact versions from tarballs or GitHub Packages, inside the
  monorepo.
- **Stage 3:** products leave one at a time with `git filter-repo`, keeping their Projects.
- **Stage 4:** a service and its SDK leave together only when cadence or team requires it. Foundations stay in the
  remaining repository, which becomes the platform repository.
- Phase 17 writes the readiness report that orders Stage 3.

## Why

Packages must be releasable and consumable by version before anything can live elsewhere; otherwise a split moves the
redeploy problem into cross-repository breakage.
