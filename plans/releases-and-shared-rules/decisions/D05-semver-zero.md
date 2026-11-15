---
id: D05
status: accepted
date: 2026-11-15
---

# D05: SemVer below 1.0

## Decision

- `0.MINOR.PATCH`. **Minor** = a breaking change (for an app: a change users or operators must act on). **Patch** =
  everything else, features included. This is the convention npm caret ranges and Cargo apply below 1.0.
- Every unit is `0.0.0` until its first production release. Community packages are reset from `0.1.0`/`0.2.0` to
  `0.0.0`: nothing was tagged or published (verified: no tags, not on npm).
- Staging builds are prereleases through Changesets prerelease mode: `0.1.0-alpha.0`, `0.1.0-alpha.1`, …
- The **first production release of every unit is `0.1.0`**. Its notes summarise everything accumulated, grouped by
  capability.
- `1.0.0` needs its own Decision per unit ("this contract is stable"), which ends v0 for that unit only.

## Why

The user: "all of those features will be released in our first release … version 0.1." Resetting unreleased numbers
costs nothing and makes every unit start the same way.

## Consequences

Phase 09. Cloud's `vendor/projects-sdk/provenance.json` says `packageRelease: 0.1.0`; Phase 16 replaces it with the
first tagged Community SDK release.
