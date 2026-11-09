# Phase 16c: Extension-registered preference definitions

Size: S. Worker: Gemini (agy2). Index: `briefs/16-profiles-and-edition-locks.md`. Depends on 16b (accepted). Two halves: the Community API (this repository), then the monorepo hosted entry.

## Goal

A hosted build can add setting definitions for its own modules through the API extension entry. Community keys can never be redefined, and a clash fails at startup. Proven by the API tests below and the hosted package test.

## Context

- The Community API extension manifest is `apps/api/src/extensions/manifest.ts`: `apiExtensions: ApiExtensions = { apiRouters, publicRouters, guidanceSources, jobs }`. Its type is `ApiExtensions` in `apps/api/src/extensions/types.ts` (~63). The hosted build substitutes the manifest through `PROJECTS_API_EXTENSIONS_ENTRY` (`apps/api/tsup.config.ts` ~28).
- The hosted API extensions entry is `packages/projects-hosted/src/extensions/api.ts` in `/root/projects/876` (it exports `guidanceSources: []` and the other slots).
- Preference catalog: `preferenceDefinitions` (`sdk/src/preferences/definitions.ts`). The API service uses `preferenceDefinitions` as the default `definitions` argument in `list`, `retrieve`, `set`, `clear`, `definitions()`, `agentPreferences` and `resolveForProject`.

## Scope

- **Community**: `apps/api/src/extensions/types.ts`, `manifest.ts`, a new file `apps/api/src/extensions/preference-definitions.ts`, `apps/api/src/modules/preferences/preferences.service.ts` (default definitions), and tests.
- **Monorepo**: `packages/projects-hosted/src/extensions/api.ts` (add `preferenceDefinitions: []`) and its test. Do this half **only after** the orchestrator has pinned a Community commit containing the Community half (as in 13a). If the pin is not done, stop after the Community half and say so in the report.

## Steps

1. **Types**: `ApiExtensions` gains `preferenceDefinitions: readonly PreferenceDefinition[]`. The manifest gets `preferenceDefinitions: []`.
2. **`preference-definitions.ts`**:

```ts
import { PREFERENCE_CATALOG, type PreferenceDefinition } from '@876/projects/preferences'
import { apiExtensions } from './manifest.js'

/** Community catalog plus extension definitions; a clashing key is a build error. */
export function allPreferenceDefinitions(
  extra: readonly PreferenceDefinition[] = apiExtensions.preferenceDefinitions
): readonly PreferenceDefinition[] {
  const keys = new Set(PREFERENCE_CATALOG.map((d) => d.key))
  for (const definition of extra) {
    if (keys.has(definition.key))
      throw new Error(`Extension preference ${definition.key} redefines an existing key.`)
    keys.add(definition.key)
  }
  return [...PREFERENCE_CATALOG, ...extra]
}

export const preferenceDefinitionsWithExtensions = allPreferenceDefinitions()
```

   Evaluating it at module load makes a clash fail at API startup.
3. **Service**: every default `definitions` argument in `preferences.service.ts` becomes `preferenceDefinitionsWithExtensions`. Imported SDK helpers keep accepting a definitions list.
4. **Monorepo**: add `preferenceDefinitions: []` to the hosted API extensions object. Update its type import if the hosted file imports `ApiExtensions` from the vendored package. Run `pnpm --filter @876/projects-hosted test`.

## Tests to write

1. `allPreferenceDefinitions([])` equals the catalog; one new key is appended; a clash throws the exact message.
2. The service `definitions()` includes an extension definition passed through the test seam (call `allPreferenceDefinitions` with a fake, and pass the result as the `definitions` argument).

## Done when

- `pnpm --filter @876/projects-api exec vitest run src/extensions src/modules/preferences` passes. Observed.
- Monorepo: `pnpm --filter @876/projects-hosted test` passes, or "not run: pin pending", with the reason.

## Report

`plans/preferences-and-planning-records/reports/16c-extension-preference-definitions-report.md`.
