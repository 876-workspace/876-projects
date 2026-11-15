---
id: D14
status: accepted
date: 2026-11-15
---

# D14: Release commands run locally or in the daemon

## Decision

- `eight76 release` and `eight76 deploy` run on a developer machine or through the 876 daemon (fleet heavy queue),
  from a clean checkout of the tag in a temporary worktree.
- Provenance until a working CI exists: the artifact's sha256, the tag commit, the machine and the actor, stored on the
  Release (the pattern of `vendor/projects-sdk/provenance.json`).
- When GitHub Actions work again, a workflow may call the same commands; npm `--provenance` is added then.

## Why

GitHub Actions are unreliable in these repositories; the release path must not depend on them.
