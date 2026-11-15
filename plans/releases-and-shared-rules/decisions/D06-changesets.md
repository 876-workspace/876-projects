---
id: D06
status: accepted
date: 2026-11-15
---

# D06: Changesets for change capture and versions

## Decision

- Changesets in both repositories. `.changeset/config.json`: independent versions, `fixed: []`, `linked: []`,
  `privatePackages: { version: true, tag: true }`, `access: restricted`, `baseBranch: main`,
  `updateInternalDependencies: patch`, `commit: false`.
- A PR that changes a releasable unit's source carries a changeset. Missing changesets are **reported** by
  `pnpm changeset status` in the local pre-push check; the organization decides whether that blocks (default no).
- `changeset version` runs only inside `eight76 release prepare <unit>` for the chosen units (`--filter`-style
  selection through a generated temporary config is not available in Changesets, so the command moves the changesets
  of units not being released aside and restores them afterwards; Phase 07 brief has the exact procedure).
- `changeset publish` is never run directly. `eight76 release publish` tags, packs and (for public npm units) publishes.
- After a unit leaves the monorepo, Renovate opens adoption PRs in its consumers.

## Not chosen

semantic-release (no release decision), release-please (commit-message driven; fits generated SDKs such as the
Anthropic SDKs, which we do not have), Nx release (a second build system beside Turborepo). Never two of these at once.

## Why

pnpm-native, used by the Vercel AI SDK and most pnpm monorepos, versions private apps without publishing them, works
unchanged after a split, and lets the author state the bump instead of inferring it from commit text.
