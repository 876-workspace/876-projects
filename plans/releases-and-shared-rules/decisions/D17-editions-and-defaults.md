---
id: D17
status: accepted
date: 2026-11-15
---

# D17: Editions and defaults

## Decision

- Everything in this plan is **shared** (Community), including the CLI wrappers for Netlify and Vercel (users bring their
  own tokens). Cloud adds 876-managed provider tokens, Efesto's shared rule library edited from Console, links from
  Console to Projects release views, and later an 876-provided notes drafting model.
- Gates default **off** in Community: missing changesets warn, standards drift is reported, notes approval is `none`.
  876 records work and never forces a workflow.
- Efesto's organization sets `releases.notes.approval = public`, `releases.requireStandardsCheck = true`, and the deploy
  commands require `releases.publish` / `deployments.promote`.
- `docs/architecture/editions-feature-map.md` gets rows for release units, releases, change entries, deployments,
  release notes, shared-rule applicability and guidance sync (Phase 16).
