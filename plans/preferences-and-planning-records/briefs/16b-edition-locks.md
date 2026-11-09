# Phase 16b: Edition locks

Size: S. Worker: Gemini (agy2). Index: `briefs/16-profiles-and-edition-locks.md`. Depends on 16a (accepted).

## Goal

The edition can lock a setting to a value for an organization (for example "premium features disabled on this plan"). The lock beats every scope, is reported as `source: 'edition'`, and writes against it are refused. Proven by the SDK and API tests below.

## Context

- `resolvePreference(definition, overrides, context)` (`sdk/src/preferences/resolver.ts`, after 01b).
- `preferenceSourceSchema` (`default, organization, team, project, user`) and `resolvedPreferenceSchema.lockedBy` (a scope type or null), both in `sdk/src/types/preferences.ts`.
- Service: `list`, `retrieve`, `set`, `agentPreferences` and `resolveForProject` (`apps/api/src/modules/preferences/preferences.service.ts`). The lock check is `assertNotLocked` (01c).
- Provider: `providers.preferencePolicy.locks(organizationId)` (16a).
- Error `projects/preference-locked` (message `This setting is locked by the {lockedBy} and cannot be changed at a narrower scope.`). For edition locks, pass `lockedBy: 'edition'`, which reads naturally ("locked by the edition").

## Scope

You may change only: `sdk/src/types/preferences.ts`, `sdk/src/preferences/resolver.ts`, `sdk/src/preferences/resolver.test.ts`, `apps/api/src/modules/preferences/preferences.service.ts`, and its test.

## Steps

1. **SDK types**: `preferenceSourceSchema` gains `'edition'`. `resolvedPreferenceSchema.lockedBy` becomes `z.union([preferenceScopeTypeSchema, z.literal('edition')]).nullable()`.
2. **Resolver**: add a fourth parameter `editionLocks: readonly { key: string; value: unknown }[] = []`. At the top, if a lock for `definition.key` exists **and** its value parses with the definition schema, return `{ key, value: lock.value, source: 'edition', sourceScopeId: null, lockedBy: 'edition', revision: null, enforced: definition.enforced }`. An invalid lock value is ignored.
3. **Service**:
   - Every resolution path (`list`, `retrieve`, `agentPreferences`, `resolveForProject`) loads `locks = await providers.preferencePolicy.locks(organizationId)` once per call (`[]` on error) and passes them in.
   - `set` and `clear`: when a lock exists for the key, return `projects/preference-locked` with `{ lockedBy: 'edition' }` before any other lock check.

## Tests to write

1. Resolver: an edition lock beats a locked organization row and a user row; an invalid lock value is ignored; no locks leaves the behaviour unchanged (the existing tests pass unchanged).
2. Service: `list` reports `source: 'edition'`; `set` on a locked key is refused with `lockedBy: 'edition'`; a provider error is treated as no locks.

## Done when

- `pnpm --filter @876/projects exec vitest run src/preferences` passes. Observed.
- `pnpm --filter @876/projects-api exec vitest run src/modules/preferences` passes. Observed.

## Report

`plans/preferences-and-planning-records/reports/16b-edition-locks-report.md`.
