# Phase 16: Preference profiles, edition locks and extension definitions (index)

Wave 3. Depends on Phase 01 (accepted). Design: `plan.md` §9.1 and §9.3, D02.

## Goal

A new organization starts from a named settings profile ("Standard" in Community; Cloud picks per plan). Cloud can lock settings by entitlement, through a provider and without a live dependency. Cloud modules can add their own setting definitions through the extension entry, without redefining Community keys.

## Decisions that apply

- **D02**:
  - "Profiles are named bundles of values applied once when an organization is created, in both editions. Later default changes never reset overrides."
  - "`edition` is a lock-only source from the providers entry (Cloud entitlements). Community supplies none."
- **Plan §9.1**: "Cloud modules register extra definitions through a new `preferenceDefinitions` extension slot; they cannot redefine Community keys."

## Child briefs (all detail lives in them)

| Brief | File                                  | What                                                                  | Worker          |
| ----- | ------------------------------------- | --------------------------------------------------------------------- | --------------- |
| 16a   | `16a-preference-profiles.md`          | Profile data, `preferencePolicy` provider (local), apply on tenant creation | Gemini     |
| 16b   | `16b-edition-locks.md`                | `edition` lock source in the resolver and service                     | Gemini          |
| 16c   | `16c-extension-preference-definitions.md` | `preferenceDefinitions` API extension slot; monorepo hosted entry updated in the same wave | Gemini |

Order: 16a → 16b → 16c. 16c's monorepo half runs on `feat/projects-model-guidance` or a follow-up branch after a pin bump (orchestrator, as in 13a).

## Done when (phase)

1. A new Community organization gets the Standard profile (no rows written, because Standard is the defaults). Applying "Detailed engineering" writes its values once, and a re-run writes nothing.
2. An edition lock beats every scope and shows `source: 'edition'`.
3. An extension definition appears in `GET /preferences/definitions`, and a clashing key fails at startup.
