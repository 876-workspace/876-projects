---
brief: 16b-edition-locks
status: complete
result: Edition locks implemented in SDK types, pure preference resolver, and API preferences service with comprehensive test coverage.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T21:52:53Z
ended: 2026-11-09T22:04:00Z
attempt: 1
---

# Phase 16b report: Edition locks

## Outcome

Complete. Added `'edition'` to `preferenceSourceSchema` and allowed `'edition'` in `resolvedPreferenceSchema.lockedBy`. Updated `resolvePreference` and `resolvePreferences` in the SDK to accept `editionLocks` and prioritize valid edition locks with `source: 'edition'`, `lockedBy: 'edition'`, and null revisions/scope IDs while ignoring invalid lock values. Updated `list`, `retrieve`, `agentPreferences`, and `resolveForProject` in the API preferences service to load edition locks from `providers.preferencePolicy.locks(organizationId)` once per call, gracefully falling back to empty locks on provider errors. Updated `set` and `clear` to reject changes on edition-locked preferences with `projects/preference-locked` (`lockedBy: 'edition'`). All SDK preferences tests and API preferences module tests pass cleanly.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/types/preferences.ts` | Added `'edition'` to `preferenceSourceSchema`, updated `resolvedPreferenceSchema.lockedBy` to union with `z.literal('edition')`, and exported `PreferenceSource` type. |
| `sdk/src/preferences/resolver.ts` | Added optional `editionLocks` parameter to `resolvePreference` and `resolvePreferences`; matched valid edition locks at the top and returned edition-resolved objects. |
| `sdk/src/preferences/resolver.test.ts` | Added tests verifying edition lock precedence over locked organization and user scopes, and verifying that invalid lock values are ignored. |
| `apps/api/src/modules/preferences/preferences.service.ts` | Added `loadLocks` helper to safely retrieve provider locks; passed locks to `resolvePreference` in `list`, `retrieve`, `agentPreferences`, and `resolveForProject`; added edition lock checks to `set` and `clear` returning `projects/preference-locked` with `{ lockedBy: 'edition' }`. |
| `apps/api/src/modules/preferences/preferences.service.test.ts` | Added test cases for `list` reporting `source: 'edition'`, `set` and `clear` rejecting locked keys with `lockedBy: 'edition'`, provider error handling as no locks, and resolution behavior for `retrieve`, `agentPreferences`, and `resolveForProject`. |

## Contracts added or changed

- SDK Schema: `preferenceSourceSchema` gains `'edition'`.
- SDK Schema: `resolvedPreferenceSchema.lockedBy` updated from `preferenceScopeTypeSchema.nullable()` to `z.union([preferenceScopeTypeSchema, z.literal('edition')]).nullable()`.
- SDK Types: Exported `PreferenceSource = z.infer<typeof preferenceSourceSchema>`.
- SDK Functions: `resolvePreference(definition, overrides, context, editionLocks = [])` and `resolvePreferences(definitions, overrides, context, editionLocks = [])`.
- API Service Function: Added and exported `resolveForProject(organizationId: string, projectId: string, keys: readonly string[], source?: Definitions): Promise<ResolvedPreference[]>`.

## Decisions taken and deviations

- Implemented and exported `resolveForProject` in `preferences.service.ts` to fulfill the resolution path requirement specified in the brief (`list`, `retrieve`, `agentPreferences`, `resolveForProject`). Kept `index.ts` unchanged to strictly respect the file scope constraint of brief 16b.
- Tested edition locks in `set` and `clear` by checking if the preference has an active lock whose value satisfies the definition's schema, matching the resolver's rule that invalid lock values are ignored.

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/preferences` | 3 files passed, 30 tests passed | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/preferences` | 1 file passed, 23 tests passed | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/tenants src/providers` | 16 files passed, 1 skipped, 108 tests passed | Observed |
| `pnpm exec prettier --write <changed files>` | Formatted without error | Observed |
| `pnpm exec eslint <changed files>` | 0 errors, 0 warnings | Observed |
| `tsc --noEmit` in root, `apps/api`, `sdk` | Skipped per rule 4 host limits | types not checked on this host |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

- `resolveForProject` is implemented in `apps/api/src/modules/preferences/preferences.service.ts` and accepts `organizationId`, `projectId`, `keys`, and optional `source` definitions. When brief 05b is executed, it can export `resolveForProject` from `apps/api/src/modules/preferences/index.ts` without needing to reimplement the logic.
- Provider errors when fetching `locks` via `providers.preferencePolicy.locks` are caught safely and treated as no locks across all resolution and mutation functions.

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
none. An edition lock wins over every stored value, only when the locked value passes the definition's schema.
Checks: `vitest run src/preferences` (sdk) — 30 passed — observed; `vitest run src/modules/preferences` (api) — 23 passed — observed
