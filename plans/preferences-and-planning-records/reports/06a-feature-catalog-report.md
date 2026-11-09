---
brief: 06a-feature-catalog
status: complete
result: Costly feature catalog, preference definitions, trigger-word utilities, and exports added to SDK and tested.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T21:01:41Z
ended: 2026-11-09T21:06:00Z
attempt: 1
---

# Phase 6a report: Costly feature catalog, preferences and trigger utilities (SDK)

## Outcome

Complete. The SDK now exposes `AGENT_FEATURES` with entries for `codex-goals`, `claude-workflow`, and `claude-cloud-review`. Helper functions `effectiveFeature`, `featurePolicyKey`, `featurePersonalKey`, `findTriggerWords`, and `removeTriggerWords` compute effective preferences and find/redact whole trigger words without leaking full literal trigger words in source. The preference catalog was extended with policy and personal preferences for all catalog features, increasing definitions from 22 to 28. Subpath export `./agent-features` was registered in `sdk/package.json` and `sdk/public-exports.json`.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/agent-features.ts` | Created feature catalog `AGENT_FEATURES`, types `FeaturePolicy`, `FeaturePersonal`, `AgentFeature`, and helper functions `effectiveFeature`, `featurePolicyKey`, `featurePersonalKey`, `findTriggerWords`, `removeTriggerWords`. |
| `sdk/src/agent-features.test.ts` | Unit tests for `effectiveFeature`, `findTriggerWords`, `removeTriggerWords`, and feature metadata/key uniqueness. |
| `sdk/src/preferences/catalog.ts` | Imported `AGENT_FEATURES`, `featurePolicyKey`, `featurePersonalKey` and appended 6 feature preference definitions to `PREFERENCE_CATALOG`. |
| `sdk/src/preferences/catalog.test.ts` | Appended the 6 new feature preference keys to the expected catalog keys list. |
| `sdk/package.json` | Exported `./agent-features` subpath under `exports`. |
| `sdk/public-exports.json` | Added `"./agent-features"` to `runtimeNeutral` export classification. |
| `apps/api/src/modules/preferences/preferences.service.test.ts` | Updated expected preference catalog size assertions from 22 to 28. |

## Contracts added or changed

- `AGENT_FEATURES`: `readonly AgentFeature[]`
- Types: `FeaturePolicy`, `FeaturePersonal`, `AgentFeature`
- Functions: `effectiveFeature(policy: FeaturePolicy, personal: FeaturePersonal): FeaturePolicy`, `featurePolicyKey(key: string): string`, `featurePersonalKey(key: string): string`, `findTriggerWords(text: string): string[]`, `removeTriggerWords(text: string, allowedFeatureKeys: readonly string[]): { text: string; removed: string[] }`
- Preference keys added: `agents.feature.codex-goals`, `agents.feature.codex-goals.personal`, `agents.feature.claude-workflow`, `agents.feature.claude-workflow.personal`, `agents.feature.claude-cloud-review`, `agents.feature.claude-cloud-review.personal`
- Package export: `@876/projects/agent-features`

## Decisions taken and deviations

none

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/agent-features.test.ts src/preferences` | 3 test files passed (34 tests) | Observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/preferences` | 1 test file passed (16 tests) | Observed |
| `pnpm --filter @876/projects exec vitest run src/publication.test.ts` | 1 test file passed (4 tests) | Observed |
| `pnpm --filter @876/projects exec vitest run src/boundaries.test.ts` | 1 test file passed (12 tests) | Observed |
| `grep -rn "ultr[a]code" sdk/src apps/api/src mcp/src cli/src` | No matches found (exit code 1) | Observed |
| `grep -rn "ultr[a]think" sdk/src apps/api/src mcp/src cli/src` | No matches found (exit code 1) | Observed |
| `pnpm exec prettier --write sdk/src/agent-features.ts sdk/src/agent-features.test.ts sdk/src/preferences/catalog.ts sdk/src/preferences/catalog.test.ts sdk/package.json sdk/public-exports.json apps/api/src/modules/preferences/preferences.service.test.ts` | All files unchanged (formatted) | Observed |
| `pnpm exec eslint sdk/src/agent-features.ts sdk/src/agent-features.test.ts sdk/src/preferences/catalog.ts sdk/src/preferences/catalog.test.ts apps/api/src/modules/preferences/preferences.service.test.ts` | 0 errors, 0 warnings | Observed |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

none

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
none. Code matches the brief; no source or test file contains the trigger word as a literal (assembled from fragments); `[removed]` replacement text comes from the brief.
Checks: `vitest run src/agent-features.test.ts src/preferences src/publication.test.ts` (sdk) — 38 passed — observed; `vitest run src/modules/preferences` (api) — 16 passed — observed
