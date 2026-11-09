# Phase 16a: Preference profiles and the `preferencePolicy` provider

Size: S. Worker: Gemini (agy2). Index: `briefs/16-profiles-and-edition-locks.md`. Depends on Phase 01 (accepted).

## Goal

Profiles are named sets of setting values that are applied once when an organization's Projects tenant is created. The edition's provider chooses the profile: Community uses "standard", and Cloud chooses per plan later. Proven by the API tests below.

## Context

- Tenant creation: `ensureTenant(organizationId, options)` (`apps/api/src/modules/tenants/tenants.service.ts` ~95). New tenants are created at ~126 (`createWithTriageProject`) or ~136 (`createTenant`) and return `isNew: true`. Find the exported function name around line 95.
- Providers: `apps/api/src/providers/index.ts` (`ProviderMap`, `locals()`, `defaults()`, `get(key)`, the `providers` getters). Provider types: `sdk/src/types/providers.ts` (for example `RuntimeFeaturesProvider` ~250). Selector names: `apps/api/src/configuration/providers.ts` (`RUNTIME_FEATURES_PROVIDER` …). The hosted entry must supply every key selected as `876`.
- Preference writes: `preferences.service.ts` `set(organizationId, key, input, actor)` (01c). Use the service actor (`userId: null`).
- Catalog: `preferenceDefinitions` and `findPreferenceDefinition` (`@876/projects/preferences`).

## Scope

You may change only: `sdk/src/preferences/profiles.ts` (new), its test, `sdk/src/preferences/index.ts`, `sdk/src/types/providers.ts` (one interface), `apps/api/src/providers/index.ts`, `apps/api/src/providers/preference-policy/local.ts` (new), `apps/api/src/configuration/providers.ts` (one selector), `apps/api/src/modules/preferences/preferences.service.ts` (one function), `apps/api/src/modules/tenants/tenants.service.ts` (one call), and tests.

## Steps

1. **`profiles.ts`**:

```ts
export type PreferenceProfile = { key: string; name: string; description: string; values: Record<string, unknown> }

export const PREFERENCE_PROFILES: readonly PreferenceProfile[] = [
  { key: 'standard', name: 'Standard', description: 'The 876 defaults.', values: {} },
  {
    key: 'detailed-engineering',
    name: 'Detailed engineering',
    description: 'Exhaustive plans and briefs, structured reports, plans kept on the work branch.',
    values: {
      'plans.detailLevel': 'exhaustive',
      'briefs.detailLevel': 'exhaustive',
      'reports.style': 'structured',
      'planning.repoStorage': 'during-work',
    },
  },
  {
    key: 'minimal-reporting',
    name: 'Minimal reporting',
    description: 'Agents choose the level of detail; reports stay adaptive.',
    values: { 'plans.detailLevel': 'adaptive', 'briefs.detailLevel': 'adaptive', 'reports.style': 'adaptive' },
  },
]

export function findPreferenceProfile(key: string) { return PREFERENCE_PROFILES.find((p) => p.key === key) }
```

   The names and descriptions are user-facing; copy them exactly. Export the module from `index.ts`.
2. **Provider type** in `sdk/src/types/providers.ts`:

```ts
export interface PreferencePolicyProvider {
  /** Profile applied once when the organization's Projects tenant is created. */
  profileFor(organizationId: string): Promise<string>
  /** Settings the edition locks for this organization (Phase 16b). */
  locks(organizationId: string): Promise<{ key: string; value: unknown }[]>
}
```

3. **Local provider** (`apps/api/src/providers/preference-policy/local.ts`): `profileFor` returns `'standard'` and `locks` returns `[]`. Wire it into `ProviderMap` as `preferencePolicy`, in `locals()` and as a `providers.preferencePolicy` getter. Add the selector `preferencePolicy: 'PREFERENCE_POLICY_PROVIDER'` to the configuration. The hosted entry does not have this provider yet, so Cloud must leave the selector unset (local) until the monorepo adds it (16c's monorepo half). Record that in the report.
4. **`applyProfile(organizationId, profileKey)`** in `preferences.service.ts`:
   1. Unknown profile → `projects/preference-profile-unknown` with `{ profile }`.
   2. For each `[key, value]`: skip keys without a definition (log); skip when an organization row already exists for the key; otherwise `set(organizationId, key, { scopeType: 'organization', scopeId: organizationId, value, expectedRevision: 0 }, serviceActor)`. A revision conflict counts as "exists".
   3. Return `{ applied: string[], skipped: string[] }`.
5. **Tenant hook**: when `isNew` is true, after creation, call `applyProfile(organizationId, await providers.preferencePolicy.profileFor(organizationId))` inside `try`/`catch`. A failure is logged and never fails tenant creation.

## Tests to write

1. Every profile value parses with its definition schema, and profile keys are unique.
2. `applyProfile('detailed-engineering')` writes four organization rows; a second run skips all four; an unknown profile returns the error.
3. Creating a tenant calls `applyProfile` with the provider's profile; a provider error does not fail creation.
4. The local provider returns `standard` and `[]`.

## Done when

- `pnpm --filter @876/projects exec vitest run src/preferences/profiles.test.ts` passes. Observed.
- `pnpm --filter @876/projects-api exec vitest run src/modules/preferences src/modules/tenants src/providers` passes. Observed.

## Report

`plans/preferences-and-planning-records/reports/16a-preference-profiles-report.md`.
