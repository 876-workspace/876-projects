---
brief: 03a-contracts-and-evaluator
status: complete
result: Installed document templates and report evaluator in SDK, updated reportContract to return semantic sections, and updated brief formatting and tests.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T16:17:11Z
ended: 2026-11-09T16:26:00Z
attempt: 1
---

# Phase 3a report: Contracts, template rendering and the report evaluator (SDK)

## Outcome

Complete. Implemented `sdk/src/guidance/contracts.ts` containing all document templates, recovery report sections, zod schemas (`contractSectionSchema`, `reportFindingSchema`), `findTemplate`, `renderTemplateBody`, `reportSectionsForKind`, and the `evaluateReport` function. Replaced `reportContractSchema` and `reportContract` in `sdk/src/brief-kind.ts` so `reportContract(kind)` returns semantic section definitions (`sections`) and template key instead of flat `requiredSections`. Exported all contracts from `sdk/src/guidance/index.ts`. Updated the Report Contract block in `sdk/src/delivery-brief.ts` to output required and conditional report sections and information expectations. Updated existing tests in `sdk/src/types/agent-sessions.test.ts` and `apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts` to reflect the updated contract shape. Added complete unit test coverage in `sdk/src/guidance/contracts.test.ts` across all 12 specified test cases.

## Changes

| Path | Change |
| ---- | ------ |
| `sdk/src/guidance/contracts.ts` | Added document templates, recovery sections, zod schemas, `findTemplate`, `renderTemplateBody`, `reportSectionsForKind`, and `evaluateReport`. |
| `sdk/src/guidance/contracts.test.ts` | Added 12 unit test cases covering template uniqueness, conditional `when`, brief kind mapping, template body rendering, evaluator with headings/synonyms/missing sections/unmarked checks/empty checks/recovery, and research contract. |
| `sdk/src/guidance/index.ts` | Added `export * from './contracts.js'`. |
| `sdk/src/brief-kind.ts` | Replaced `reportContractSchema` and `reportContract` to return template and semantic `sections` array; removed `requiredSections`. |
| `sdk/src/delivery-brief.ts` | Replaced `- Required sections:` line with formatted required and conditional section lines from runtime guidance §9. |
| `sdk/src/types/agent-sessions.test.ts` | Updated recovery report contract assertions to match new `sections` and `template` fields. |
| `apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts` | Updated `reportContract` assertion from `requiredSections` to `template: 'report-implementation'`. |

## Contracts added or changed

- Added types and schemas in `@876/projects` (`sdk/src/guidance/contracts.ts`):
  - `ContractSectionUse`
  - `ContractSection`
  - `DocumentTemplate`
  - `DOCUMENT_TEMPLATES`
  - `REPORT_TEMPLATE_BY_BRIEF_KIND`
  - `RECOVERY_REPORT_SECTIONS`
  - `contractSectionSchema`
  - `reportFindingSchema`
  - `ReportFinding`
  - `findTemplate(key: string): DocumentTemplate | undefined`
  - `renderTemplateBody(template: DocumentTemplate): string`
  - `reportSectionsForKind(kind: BriefKind | 'recovery'): { template: string; sections: readonly ContractSection[] }`
  - `evaluateReport(markdown: string, kind: BriefKind | 'recovery'): ReportFinding[]`
- Changed in `sdk/src/brief-kind.ts`:
  - `reportContractSchema`: removed `requiredSections: z.array(z.string())`; added `template: z.string()`, `sections: z.array(contractSectionSchema)`
  - `reportContract(kind: BriefKind | 'recovery')`: returns `{ kind, template, sections, artifactType, description? }`

## Decisions taken and deviations

none

## Verification

| Command | Result | Observed / not run / could not run here |
| ------- | ------ | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/guidance/contracts.test.ts src/brief-kind src/delivery-brief` | 2 test files passed, 19 tests passed | observed |
| `pnpm --filter @876/projects exec vitest run src/guidance/contracts.test.ts src/delivery-brief.test.ts src/types/agent-sessions.test.ts` | 3 test files passed, 24 tests passed | observed |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.brief-context.test.ts` | 1 test file passed, 4 tests passed | observed |
| `grep -rn "requiredSections" sdk/src apps/api/src mcp/src cli/src src` | Exit code 1 (no matches) | observed |
| `pnpm exec prettier --write sdk/src/guidance/contracts.ts sdk/src/guidance/contracts.test.ts sdk/src/guidance/index.ts sdk/src/brief-kind.ts sdk/src/delivery-brief.ts sdk/src/types/agent-sessions.test.ts apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts` | Formatted cleanly | observed |
| `pnpm exec eslint sdk/src/guidance/contracts.ts sdk/src/guidance/contracts.test.ts sdk/src/guidance/index.ts sdk/src/brief-kind.ts sdk/src/delivery-brief.ts sdk/src/types/agent-sessions.test.ts apps/api/src/modules/delivery/__tests__/delivery.brief-context.test.ts` | Passed with 0 errors / 0 warnings | observed |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Clean (exit 0) | observed |
| `cd /root/projects/876-projects/cli && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit` | Clean (exit 0) | observed |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

- `DOCUMENT_TEMPLATES`, `RECOVERY_REPORT_SECTIONS`, `REPORT_TEMPLATE_BY_BRIEF_KIND`, `findTemplate`, `renderTemplateBody`, `reportSectionsForKind`, and `evaluateReport` are exported from `@876/projects/guidance` (via `sdk/src/guidance/index.ts`).
- `reportContract` in `@876/projects/contracts` (and `brief-kind.ts`) returns `template` and `sections` (with mutable `synonyms: [...s.synonyms]`), and no longer provides `requiredSections`.

## Orchestrator review (attempt 1)

Verdict: accepted
Fixes: none
Checks: `pnpm exec vitest run` (sdk) — 1661 passed, 1 failed (`publication.test.ts`, export policy missing agent-lineage/delegations/delivery-capabilities/notices/route-health; fails on clean tree too, pre-existing from agent delegation) — observed; text lines compared to brief/guidance source — equal
Notes for later briefs: `publication.test.ts` failure needs `public-exports.json` update (unowned; raise in a later brief or by orchestrator)
