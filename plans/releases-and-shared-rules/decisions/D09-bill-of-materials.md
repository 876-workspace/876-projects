---
id: D09
status: accepted
date: 2026-11-15
---

# D09: Build once; every release records what it contains

## Decision

- A candidate is built once from its tag commit. The same artifact goes to staging and production. Rollback redeploys a
  previous release's artifact; it never rebuilds.
- `Release.billOfMaterials` lists every first-party package inside the build: name, version, source (`workspace` while
  in the monorepo, `registry` after), and the commit it came from. It is computed from `pnpm list --json --depth
Infinity --filter <unit>` and the lockfile at the tag commit.
- `Release.artifact` holds kind, location and sha256.
- A deployment references a Release, never "latest".

## Why

With `workspace:*`, "Console runs Billing SDK 0.3.0" is only true of a particular build. Recording it per build is the
only honest way to show compatibility before the split.
