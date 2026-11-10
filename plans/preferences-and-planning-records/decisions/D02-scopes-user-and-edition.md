---
id: D02
status: proposed
date: 2026-11-09
---

# D02: User scope, profiles, edition locks; advisory vs enforced keys

## Context

The resolver supports organization → team → project with broader locks winning. The user asked whether settings such as "allow Ultra Code" belong to the user or the organization: "some organizations' API credits are dead", while a user may be watching their own usage. Cloud needs plan-based locks. The Codex draft added profiles applied at provisioning, revisions with audit, and the split between authoring preferences and enforceable policy.

## Decision

- `PreferenceScopeType` gains `user` (scopeId = userId; only that user reads and writes it). Precedence, narrowest first: user → project → team → organization → default. Broader locks win.
- **Advisory** keys (style, naming, detail) rank below the user's and the repository's own instructions. **Enforced** keys (models, costly features, budgets, repository storage, delegation limits) are checked by the server and exclude `user`, except personal choices within a ceiling (feature preferences).
- **Profiles** are named bundles of values applied once when an organization is created, in both editions. Later default changes never reset overrides.
- `edition` is a lock-only source from the providers entry (Cloud entitlements). Community supplies none.
- `PreferenceValue` gains `revision`, an audit table, and optimistic concurrency.

## Why

The payer sets the ceiling and the person whose usage is spent chooses within it. Profiles avoid a live dependency on provisioning. Separating advisory from enforced keeps a writing preference from ever acting as a permission.
