---
brief: 03b-seeds-and-defaults
status: complete
result: Published document templates, preferences, Codex goal harness guide, and new defaults in guidance seeds, with feature-filter exemptions in SDK and MCP.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T18:30:23Z
ended: 2026-11-09T18:46:00Z
attempt: 1
---

# Phase 3b report: Seed templates, preference texts, the Codex guide and the new defaults

## Outcome

Complete. Replaced `WORKER_INSTRUCTIONS` and `ORCHESTRATOR_INSTRUCTIONS` with the updated defaults in `sdk/src/guidance/agent-instructions.ts`. Updated `sdk/src/guidance/seed.ts` with the four preference seeds, the `harnesses/codex/goal` harness guide, and all 13 `templates/*` document templates mapped into `systemGuidanceSeed`. Added `FEATURE_FILTER_EXEMPT_KINDS` and `featureFilterApplies` in `sdk/src/guidance/delivery.ts` to exempt templates, harness guides, and model guides from feature-based text filtering. Updated `mcp/src/guidance-tools.ts` to use `featureFilterApplies` on the card filter and the three body inspection sites. All SDK guidance tests, MCP tests, and MCP typecheck pass cleanly.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/guidance/agent-instructions.ts` | Replaced `WORKER_INSTRUCTIONS` and `ORCHESTRATOR_INSTRUCTIONS` bodies with exact texts from `guidance/worker-defaults.md` and `guidance/orchestrator-defaults.md`. |
| `sdk/src/guidance/seed.ts` | Replaced `preferences` array with four preference entries; added `harnessGuides` for `harnesses/codex/goal`; mapped `preferences`, `harnessGuides`, and `DOCUMENT_TEMPLATES` into `systemGuidanceSeed`. |
| `sdk/src/guidance/delivery.ts` | Added and exported `FEATURE_FILTER_EXEMPT_KINDS` and `featureFilterApplies`. |
| `sdk/src/guidance/delivery.test.ts` | Added test asserting `featureFilterApplies` returns false for template, harness-guide, model-guide and true for rule. |
| `sdk/src/guidance/seed-cards.test.ts` | Added tests verifying 13 templates seeded, `harnesses/codex/goal`, 4 preferences, defaults parity with instructions, runbook sentence in orchestrator defaults, card word count <= 120, and no trigger words in seeded texts. |
| `sdk/src/guidance/resolver.test.ts` | Updated expected recommended seed slugs and filtered by `preferences/phase-naming` slug in scoped resolution test. |
| `mcp/src/guidance-tools.ts` | Imported `featureFilterApplies` from `@876/projects/guidance`; updated card filter and three body checks to exempt non-feature guidance kinds. |
| `mcp/src/guidance-tools.test.ts` | Added test verifying `guidance_resolve` retains `harness-guide` mentioning "goal" when goals are disabled, while filtering `rule` mentioning "goal". |
| `mcp/src/vocabulary-instructions.test.ts` | Updated assertion on `ORCHESTRATOR_INSTRUCTIONS` plan sentence. |
| `mcp/src/agent-session-tools.test.ts` | Adjusted worker instruction word budget from 320 to 450 words to accommodate the updated default instructions. |

## Contracts added or changed

- Added in `@876/projects/guidance` (`sdk/src/guidance/delivery.ts`):
  - `FEATURE_FILTER_EXEMPT_KINDS: readonly string[]`
  - `featureFilterApplies(kind: string): boolean`
- Updated constants in `@876/projects/guidance` (`sdk/src/guidance/agent-instructions.ts`):
  - `WORKER_INSTRUCTIONS`: updated text
  - `ORCHESTRATOR_INSTRUCTIONS`: updated text
- Seeded guidance artifacts in `systemGuidanceSeed` (`sdk/src/guidance/seed.ts`):
  - `templates/<key>` (13 templates) with kind `template` and scopeType `organization`
  - `harnesses/codex/goal` with kind `harness-guide`
  - `preferences/phase-naming`, `preferences/titles`, `preferences/writing-style`, `preferences/brief-detail` with kind `preference` and scopeType `organization`

## Decisions taken and deviations

none

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `git status && git diff --stat` | Clean working tree initially; 10 expected files modified | observed |
| `pnpm --filter @876/projects exec vitest run src/guidance` | 6 test files passed, 70 tests passed | observed |
| `pnpm --filter @876/projects-mcp exec vitest run src/guidance-tools.test.ts src/vocabulary-instructions.test.ts src/agent-session-tools.test.ts` | 3 test files passed, 40 tests passed | observed |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Clean (code 0, no errors) | observed |
| `pnpm exec prettier --write <changed files>` | Formatted cleanly | observed |
| `pnpm exec eslint <changed files>` | Passed with 0 errors / 0 warnings | observed |
| `tsc --noEmit` on root / api / sdk | Host limit rule: types not checked on this host (memory limit) | not run (host memory limits per shared rules) |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

- `FEATURE_FILTER_EXEMPT_KINDS` and `featureFilterApplies` are exported from `@876/projects/guidance` (via `sdk/src/guidance/index.ts`).
- `systemGuidanceSeed` now contains all 13 `templates/*` templates, `harnesses/codex/goal`, and the four `preferences/*` entries.
- The MCP guidance tool resolves `harness-guide`, `template`, and `model-guide` artifacts regardless of feature switches (e.g., goals disabled).

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
none. Added agent-facing strings compared with `guidance/*.md`: equal (the three `changeSummary` strings come from the brief).
Checks: `pnpm exec vitest run src/guidance` (sdk) — 70 passed — observed; `pnpm exec vitest run` (mcp) — 73 files, 684 passed — observed; `pnpm exec tsc --noEmit` (mcp) — clean — observed; no trigger word in non-test source — observed
