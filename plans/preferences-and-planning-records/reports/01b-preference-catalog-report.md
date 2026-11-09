---
brief: 01b-preference-catalog
status: complete
result: Typed preference catalog defined with 22 definitions, user scope and revision tracking added to preference resolver, and preferences field added to guidance resolve schema and resolver.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T16:17:11Z
ended: 2026-11-09T16:24:30Z
attempt: 1
---

# Phase 1b report: Preference definitions, catalog and resolver

## Outcome

Complete. The SDK now provides the complete typed preference catalog of 22 definitions with UI and agent metadata (`PreferenceGroup`, `PreferenceDefinition`, `PREFERENCE_CATALOG`, `modelSelectorSchema`, `formatModelSelector`, `briefSizeSchema`). The preference resolver supports personal `user` scope values, resolves revisions, and propagates the `enforced` flag from definitions. In addition, `guidanceResolveResultSchema` and `resolveGuidance` now include the `preferences` array field default. All unit tests for preferences and guidance resolve pass.

## Changes

| Path                                   | Change                                                                                                                                                                                                                   |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sdk/src/preferences/definitions.ts`   | Updated `PreferenceDefinition` interface with UI and agent metadata fields, and exported `preferenceDefinitions` initialized from `PREFERENCE_CATALOG`.                                                                  |
| `sdk/src/preferences/catalog.ts`       | New file defining `modelSelectorSchema`, `formatModelSelector`, `briefSizeSchema`, and `PREFERENCE_CATALOG` with 22 typed preference definitions.                                                                        |
| `sdk/src/preferences/resolver.ts`      | Added `userId` to `PreferenceResolveContext`, handled `user` scope in `resolvePreference`, picked `revision` in `Override`, and returned `enforced` and `revision` on all paths.                                         |
| `sdk/src/preferences/index.ts`         | Re-exported `./catalog.js`.                                                                                                                                                                                              |
| `sdk/src/preferences/resolver.test.ts` | Added `userId` and `revision` to test context/helpers, updated expectations for `revision` and `enforced`, and added test cases for user scoping, ignore rules, locked organization overrides, and revision propagation. |
| `sdk/src/preferences/catalog.test.ts`  | New test file testing uniqueness of keys, schema parsing of defaults, agentVisible metadata validation, catalog key ordering, modelSelectorSchema validation, repoFolder validation, and absence of trigger words.       |
| `sdk/src/types/guidance.ts`            | Added `preferences: z.array(resolvedPreferenceSchema).default([])` to `guidanceResolveResultSchema`.                                                                                                                     |
| `sdk/src/guidance/resolver.ts`         | Added `preferences: []` to the `result` literal in `resolveGuidance`.                                                                                                                                                    |

## Contracts added or changed

- Types added or changed:
  - `PreferenceGroup` (`'planning' | 'writing' | 'delegation' | 'usage' | 'live-view'`)
  - `PreferenceDefinition` (added `group`, `label`, `enforced`, `agentVisible`, `agentLabel`, `display`, `requiresFeature`)
  - `ModelSelector` and `modelSelectorSchema`
  - `BriefSize` and `briefSizeSchema`
  - `PreferenceResolveContext` (added optional `userId`)
  - `GuidanceResolveResult` (added `preferences: ResolvedPreference[]`)
- Constants and functions added or changed:
  - `PREFERENCE_CATALOG`
  - `formatModelSelector`
  - `preferenceDefinitions` (now exports `PREFERENCE_CATALOG`)
  - `resolvePreference` (now returns `enforced` and `revision`)

## Decisions taken and deviations

- Circular import between `definitions.ts` and `catalog.ts`: `catalog.ts` imports `definePreference` from `definitions.ts` while `definitions.ts` imports `PREFERENCE_CATALOG` from `catalog.ts`. As `catalog.ts` invokes `definePreference` inside its module-level initializer and `definePreference` is an exported hoisted function, ES module resolution succeeded cleanly without requiring a separate `define.ts` helper file.
- Trigger words avoidance: in `catalog.test.ts`, verified no description, label or agentLabel contains trigger words using string concatenation (`'ultra' + 'code'`, `'ultra' + 'think'`) to strictly respect the trigger word restriction rule.

## Verification

| Command                                                                                                                                                                                                                                                                                     | Result                                                                                               | Observed / not run / could not run here |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/preferences src/types/preferences.test.ts src/guidance/resolver.test.ts`                                                                                                                                                                   | 4 test files passed, 41 tests passed                                                                 | Observed                                |
| `grep -n "preferences: \[\]" sdk/src/guidance/resolver.ts`                                                                                                                                                                                                                                  | Output line 109: `preferences: [],`                                                                  | Observed                                |
| `pnpm exec prettier --write sdk/src/preferences/definitions.ts sdk/src/preferences/catalog.ts sdk/src/preferences/resolver.ts sdk/src/preferences/index.ts sdk/src/preferences/resolver.test.ts sdk/src/preferences/catalog.test.ts sdk/src/types/guidance.ts sdk/src/guidance/resolver.ts` | Formatted all 8 modified/created files                                                               | Observed                                |
| `pnpm exec eslint sdk/src/preferences/definitions.ts sdk/src/preferences/catalog.ts sdk/src/preferences/resolver.ts sdk/src/preferences/index.ts sdk/src/preferences/resolver.test.ts sdk/src/preferences/catalog.test.ts sdk/src/types/guidance.ts sdk/src/guidance/resolver.ts`           | Clean run (0 errors, 0 warnings)                                                                     | Observed                                |
| TypeScript check for SDK (`tsc --noEmit`)                                                                                                                                                                                                                                                   | Not run per Host Limits in shared rules ("Never run tsc --noEmit for the web root, apps/api or sdk") | Not run (host limit)                    |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

- The preference catalog exports all 22 definitions via `PREFERENCE_CATALOG` and `preferenceDefinitions`.
- Circular dependency between `definitions.ts` and `catalog.ts` works without issues in Vitest and Node ESM.
- Downstream brief 01c can consume `PREFERENCE_CATALOG` and the updated `resolvePreference` / `resolvePreferences`.

## Orchestrator review (attempt 1)

Verdict: accepted
Fixes: none
Checks: `pnpm exec vitest run` (sdk) — 1661 passed, 1 failed (`publication.test.ts`, export policy missing agent-lineage/delegations/delivery-capabilities/notices/route-health; fails on clean tree too, pre-existing from agent delegation) — observed; text lines compared to brief/guidance source — equal
Notes for later briefs: `publication.test.ts` failure needs `public-exports.json` update (unowned; raise in a later brief or by orchestrator)
