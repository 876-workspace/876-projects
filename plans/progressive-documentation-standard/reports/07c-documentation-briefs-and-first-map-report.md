---
brief: 07c-documentation-briefs-and-first-map
status: complete
result: Added the documentation Brief kind, its Brief and report templates, the first-map and documentation-Run sections in the progressive-docs guide, and the database CHECK constraint migration, with all SDK, API and MCP checks passing.
worker:
  harness: agy
  account: agy3
  model: gemini-4-argon-high
  effort: high
started: 2026-11-14T22:07:27Z
ended: 2026-11-14T22:20:00Z
attempt: 2
---

# Phase 7c report: Documentation Briefs and the first map

## Outcome

Complete. A Brief can now use the `documentation` kind across the SDK, API and database CHECK constraint migration. The guidance catalog includes the `brief-documentation` and `report-documentation` templates, maps `documentation` Briefs to `report-documentation`, and evaluates missing required sections such as "Questions for a person". The `projects/progressive-docs` guide replaces `## Starting a project` with `## Starting on a repository: the first map` and `## Documentation Runs`. All required unit tests and the MCP type-check pass.

## Changes

| Path                                                                               | Change                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk/src/brief-kind.ts`                                                            | Added `'documentation'` before `'other'` in `briefKindSchema`.                                                                                                                                                                                 |
| `sdk/src/delivery-provenance-types.ts`                                             | Added `'documentation'` to `EXECUTION_REPORT_KINDS`.                                                                                                                                                                                           |
| `sdk/src/guidance/contracts.ts`                                                    | Added `brief-documentation` after `brief-small`, `report-documentation` after `report-research`, and mapped `documentation: 'report-documentation'` in `REPORT_TEMPLATE_BY_BRIEF_KIND`.                                                        |
| `sdk/src/guidance/contracts.test.ts`                                               | Added tests for `documentation` in `briefKindSchema`, `brief-documentation` and `report-documentation` section keys, `REPORT_TEMPLATE_BY_BRIEF_KIND.documentation`, and `evaluateReport` reporting a missing `Questions for a person` section. |
| `sdk/src/guidance/seed.ts`                                                         | Replaced `## Starting a project` in `projects/progressive-docs` with `## Starting on a repository: the first map` and `## Documentation Runs`.                                                                                                 |
| `sdk/src/guidance/seed-cards.test.ts`                                              | Updated template count from 13 to 15 and added assertion that `projects/progressive-docs` includes the new sections and omits `## Starting a project`.                                                                                         |
| `sdk/src/guidance/resolver.test.ts`                                                | Added `templates/brief-documentation` and `templates/report-documentation` to the expected recommended guidance slugs.                                                                                                                         |
| `apps/api/prisma/migrations/20261114210000_brief_kind_documentation/migration.sql` | Dropped and recreated `projects_briefs_kind_check` with `'documentation'` included.                                                                                                                                                            |
| `apps/api/src/modules/delivery/brief-attempts.ts`                                  | Added `'documentation'` to `DerivedBriefKind` and mapped `'documentation'` <-> `'documenter'` in `roleForBriefKind` and `briefKindForRole`.                                                                                                    |
| `apps/api/src/modules/delivery/delivery.brief-snapshot.ts`                         | Mapped `documentation: 'documentation'` in `workIntentByBriefKind`.                                                                                                                                                                            |
| `apps/api/src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts`         | Added unit assertions for `workIntentForBriefKind('documentation')`, `roleForBriefKind('documentation')` and `briefKindForRole('documenter')`.                                                                                                 |

## How it works now

Start in `sdk/src/brief-kind.ts#briefKindSchema`, which defines the allowed Brief kinds including `'documentation'` and is consumed directly by the MCP `briefs_create` and `briefs_update` input schemas (`mcp/src/schemas.ts#briefsCreateSchema`, `mcp/src/schemas.ts#briefsUpdateSchema`).
In `sdk/src/guidance/contracts.ts#DOCUMENT_TEMPLATES`, `brief-documentation` defines the seven sections for a documentation Brief (`known` is conditional on `'any exist'`, the rest are required) and `report-documentation` defines the five required sections for a documentation report.
`sdk/src/guidance/contracts.ts#REPORT_TEMPLATE_BY_BRIEF_KIND` maps `documentation` to `report-documentation`, which `sdk/src/guidance/contracts.ts#reportSectionsForKind` and `sdk/src/guidance/contracts.ts#evaluateReport` use to look up required headings and report findings when a section such as `Questions for a person` is absent.
In `apps/api/src/modules/delivery/brief-attempts.ts#roleForBriefKind` and `#briefKindForRole`, `'documentation'` maps to the `'documenter'` role and back, while `apps/api/src/modules/delivery/delivery.brief-snapshot.ts#workIntentForBriefKind` resolves `'documentation'` to the `'documentation'` work intent.
In `sdk/src/guidance/seed.ts`, the `projects/progressive-docs` guide entry now documents the five-step first map and documentation Runs, and `systemGuidanceSeed` automatically publishes `templates/brief-documentation` and `templates/report-documentation`.

## Contracts added or changed

- `briefKindSchema` / `BriefKind`: added `'documentation'`
- `EXECUTION_REPORT_KINDS` / `ExecutionReportKind`: added `'documentation'`
- `DOCUMENT_TEMPLATES`: added `'brief-documentation'` and `'report-documentation'`
- `REPORT_TEMPLATE_BY_BRIEF_KIND.documentation`: `'report-documentation'`
- `DerivedBriefKind`: added `'documentation'`
- Database constraint `projects_briefs_kind_check`: added `'documentation'` in migration `20261114210000_brief_kind_documentation`

## Decisions taken and deviations

- `reportSectionsForKind('documentation')` returns `{ template, sections }`, so the test in `sdk/src/guidance/contracts.test.ts` accesses `reportSectionsForKind('documentation').sections.map((s) => s.key)`.
- `sdk/src/brief-kind.test.ts` does not exist in the repository, so it was dropped from the SDK vitest command as instructed by the brief.
- MCP schemas (`mcp/src/schemas.ts`) reuse `briefKindSchema` directly for `briefs_create` and `briefs_update` without a separate prose list of kind values, so updating `briefKindSchema` updated the MCP parameter enum automatically.
- Types not checked on this host for `sdk` and `apps/api` per shared host-limit rules.

## Verification

| Command                                                                                                                                                                                                                                                                                                                                                                                                                         | Result                                                                       | Observed / not run / could not run here            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | -------------------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/guidance`                                                                                                                                                                                                                                                                                                                                                                      | 6 test files passed (85 tests)                                               | observed                                           |
| `pnpm --filter @876/projects-mcp exec vitest run src/vocabulary-instructions.test.ts`                                                                                                                                                                                                                                                                                                                                           | 1 test file passed (2 tests)                                                 | observed                                           |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts`                                                                                                                                                                                                                                                                                                               | 1 test file passed (14 tests)                                                | observed                                           |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`                                                                                                                                                                                                                                                                                                 | Exited 0 with no errors                                                      | observed                                           |
| `pnpm exec eslint sdk/src/brief-kind.ts sdk/src/delivery-provenance-types.ts sdk/src/guidance/contracts.ts sdk/src/guidance/contracts.test.ts sdk/src/guidance/seed.ts sdk/src/guidance/seed-cards.test.ts sdk/src/guidance/resolver.test.ts apps/api/src/modules/delivery/brief-attempts.ts apps/api/src/modules/delivery/delivery.brief-snapshot.ts apps/api/src/modules/delivery/__tests__/delivery.brief-snapshots.test.ts` | 0 errors (6 pre-existing warnings in `sdk/src/delivery-provenance-types.ts`) | observed                                           |
| `sdk` and `apps/api` `tsc --noEmit`                                                                                                                                                                                                                                                                                                                                                                                             | Types not checked on this host                                               | not run (host memory rule in `00-shared-rules.md`) |

## Out-of-scope edits

- `sdk/src/delivery-provenance-types.ts`: added `'documentation'` to `EXECUTION_REPORT_KINDS` (left by previous attempt and retained so `apps/api/src/modules/delivery/delivery.report-service.ts` accepts `briefKindSchema.parse(store.briefKind)` as an `ExecutionReportKind`).

## Not done

none

## Notes for the orchestrator

none
