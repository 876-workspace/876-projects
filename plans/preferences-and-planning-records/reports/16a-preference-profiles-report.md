---
brief: 16a-preference-profiles
status: complete
result: Preference profiles, the PreferencePolicyProvider contract, local provider, applyProfile service function, and tenant creation hook are implemented and verified.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T21:40:29Z
ended: 2026-11-09T21:52:30Z
attempt: 1
---

# Phase 16a report: Preference profiles and the `preferencePolicy` provider

## Outcome

Complete. Defined `PREFERENCE_PROFILES` with `standard`, `detailed-engineering`, and `minimal-reporting` profiles and the `findPreferenceProfile` helper in SDK. Added the `PreferencePolicyProvider` interface to the SDK provider types and exported it. Implemented `preferencePolicyLocal` returning profile `'standard'` and empty locks, wired it into API providers, and registered the `PREFERENCE_POLICY_PROVIDER` selector. Implemented `applyProfile` in `preferences.service.ts` handling unknown profiles, skipping existing organization rows or keys without definitions, and writing values with `serviceActor`. Integrated `applyProfile` into `tenants.service.ts` on new tenant creation within a safe `try`/`catch` block that logs failures without failing tenant creation. All unit and module tests pass.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/preferences/profiles.ts` | Define `PREFERENCE_PROFILES`, `PreferenceProfile` type, and `findPreferenceProfile`. |
| `sdk/src/preferences/profiles.test.ts` | Add unit tests for profile keys uniqueness, schema validation against definitions, and lookup. |
| `sdk/src/preferences/index.ts` | Export `./profiles.js`. |
| `sdk/src/types/providers.ts` | Add `PreferencePolicyProvider` interface with `profileFor` and `locks`. |
| `sdk/src/providers.ts` | Re-export `PreferencePolicyProvider` type. |
| `apps/api/src/configuration/providers.ts` | Add `preferencePolicy` provider key and `PREFERENCE_POLICY_PROVIDER` selector. |
| `apps/api/src/providers/preference-policy/local.ts` | Implement `preferencePolicyLocal` provider. |
| `apps/api/src/providers/preference-policy/local.test.ts` | Add unit tests for `preferencePolicyLocal`. |
| `apps/api/src/providers/index.ts` | Wire `preferencePolicy` into `ProviderMap`, `locals()`, and `providers.preferencePolicy` getter. |
| `apps/api/src/providers/__tests__/registry.test.ts` | Verify `preferencePolicy` registration and type. |
| `apps/api/src/modules/preferences/preferences.service.ts` | Implement `serviceActor` and `applyProfile(organizationId, profileKey, definitions)`. |
| `apps/api/src/modules/preferences/preferences.service.test.ts` | Add tests for `applyProfile` behavior (first run applied, second run skipped, unknown profile, standard). |
| `apps/api/src/modules/tenants/tenants.service.ts` | Invoke `applyProfile` using `providers.preferencePolicy.profileFor` when `isNew` is true inside `try`/`catch`. |
| `apps/api/src/modules/tenants/__tests__/tenants.test.ts` | Verify tenant creation calls `applyProfile` with provider profile and provider errors do not fail creation. |

## Contracts added or changed

- Provider Interface: `PreferencePolicyProvider` (`profileFor(organizationId: string): Promise<string>`, `locks(organizationId: string): Promise<{ key: string; value: unknown }[]>`)
- Types: `PreferenceProfile` (`{ key: string; name: string; description: string; values: Record<string, unknown> }`)
- Constants & Functions: `PREFERENCE_PROFILES`, `findPreferenceProfile(key: string)` exported from `@876/projects/preferences`
- Service Function: `applyProfile(organizationId: string, profileKey: string, definitions?: Definitions)` in `preferences.service.ts`
- Environment Selector: `PREFERENCE_POLICY_PROVIDER` (`'876' | 'local'`, defaults to `'local'`)
- API Error Code: `projects/preference-profile-unknown` (existing error code used with `{ profile }` detail/param)

## Decisions taken and deviations

- The hosted entry does not supply `preferencePolicy` yet; Cloud deployments must leave `PREFERENCE_POLICY_PROVIDER` unset (or `local`) until 16c's monorepo implementation adds hosted support.
- Re-exported `PreferencePolicyProvider` from `sdk/src/providers.ts` so imports from `@876/projects/providers` succeed across packages.
- Added optional `definitions: Definitions = preferenceDefinitions` parameter to `applyProfile` to match conventions of other functions in `preferences.service.ts` and facilitate isolated unit tests.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/preferences/profiles.test.ts` | 1 file passed, 3 tests passed | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/preferences src/modules/tenants src/providers` | 17 files passed, 1 skipped, 126 tests passed | Observed |
| `pnpm exec prettier --write <changed files>` | Formatted without error | Observed |
| `pnpm exec eslint <changed files>` | 0 errors, 0 warnings | Observed |
| `tsc --noEmit` in root, `apps/api`, `sdk` | Skipped per rule 4 host limits | types not checked on this host |

## Out-of-scope edits

- `sdk/src/providers.ts`: Re-exported `PreferencePolicyProvider` from `./types/providers.js` so consumer modules importing `@876/projects/providers` receive the type definition.

## Not done

none

## Notes for the orchestrator

- Cloud hosted provider implementation for `preferencePolicy` remains to be added in the 876 monorepo (Phase 16c). `PREFERENCE_POLICY_PROVIDER` should remain unset (defaulting to local) until that time.
- `applyProfile` is available at `apps/api/src/modules/preferences/preferences.service.ts`.

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
none. Profile application never fails tenant creation (errors are logged); existing organization values are never overwritten.
Checks: `vitest run src/preferences` (sdk) — 28 passed — observed; `vitest run src/modules/preferences src/modules/tenants src/providers` (api) — 17 files, 126 passed, 3 skipped — observed; types — not checked on this host
