---
id: D04
status: accepted
date: 2026-11-15
---

# D04: Merging to `main` is not releasing

## Decision

- `main` is always releasable and is never a release.
- A push to `main` may produce **preview** and **staging** deployments. It never produces a production deployment.
- Production deploys only an artifact built from a **release tag** `<unit>@<version>`.
- Affected-package detection (Turborepo, the ignore script) decides what is **tested** and what gets a preview. It
  never decides what is released.
- A release may be cut from an earlier commit than `HEAD` of `main` when later commits are not ready; a hotfix branches
  from the production tag (`release/<unit>-0.4`) and is cherry-picked to `main`.
- Each unit releases on its own cadence; a release train is an optional per-Project setting.

## Why

The user: "no, I need control release." The Vercel ignore script deploys every dependent of a changed package to
production by design; that is the incident the user described.

## Consequences

D15 says how each provider is wired. Phase 11 changes the wiring after the other agent's deploys finish.
