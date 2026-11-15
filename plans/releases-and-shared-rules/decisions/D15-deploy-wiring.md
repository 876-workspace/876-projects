---
id: D15
status: accepted
date: 2026-11-15
---

# D15: Deploy wiring per provider

## Decision

**Vercel (returns about 2026-11-29).**

- Each project's production branch becomes `release/<app>` (for example `release/invoice`).
- `eight76 deploy <unit> --env production` fast-forwards `release/<app>` to the tag commit and pushes it. Vercel builds
  production from it. The command waits for the deployment and records it.
- Pushes to `main` produce preview deployments. `scripts/vercel-ignore-build.mjs` keeps its dependency-graph logic for
  previews and always skips production builds whose commit is not a release tag.

**Netlify (current production, no repository connected).**

- `eight76 deploy <unit> --env production` checks out the tag in a temporary worktree and runs the documented
  `netlify deploy … --prod` command for the unit (from the unit's `ReleaseUnit.distribution` config), then records it.
- Draft deploys (no `--prod`) are staging.

**Both.** Every deploy, successful or failed, becomes a `Deployment`. Migrations run as an explicit release step
before the service deploy, never as a side effect of a web build (Community's `build:api:deployment` is split).

## Why

The user wants control; both providers support it without new infrastructure.
