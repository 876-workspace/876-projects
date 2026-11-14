---
size: medium
dependsOn:
  - 06b-import-documents
scopePaths:
  - sdk/src/guidance/contracts.ts
  - sdk/src/guidance/contracts.test.ts
  - sdk/src/preferences/catalog.ts
  - sdk/src/preferences/catalog.test.ts
  - apps/api/src/http/errors.ts
  - apps/api/src/modules/plans/plans.service.ts
  - apps/api/src/modules/delivery/delivery.plan-import.ts
  - apps/api/src/modules/delivery/delivery.plan-service.ts
  - apps/api/src/modules/delivery/delivery.service.ts
  - mcp/src/planning-tools.ts
  - mcp/src/plan-import-tools.ts
forbiddenPaths:
  - apps/api/prisma
---

# Phase 7: Completeness check

Size: M. Worker: Gemini Flash High. Depends on: 06b accepted (both edit `delivery.plan-import.ts`). Not split.

## Goal

An organization that turns the check on is told which required sections a plan or brief is missing, or has the record refused; an organization that leaves it off is told nothing. Proven by the SDK and API tests below.

## Confirm first (orchestrator, before launch)

- Read `evaluateReport` (`sdk/src/guidance/contracts.ts` line 1033) and `extractSections` (line 1001) in full. State here how headings and synonyms are matched and what a `ReportFinding` contains.
- The service functions behind `plan_create`, `plan_update`, `briefs_create` and `briefs_update`, with their files. Name them here and trim `scopePaths`.
- How an API module reads an effective preference for a project (the same answer as the documentation plan's brief 03).
- How a Brief that is an index is recognised: a Brief that has child Briefs (`parentBriefId` on the children; `ParsedBrief.parentKey` in the folder parser).

## Context

- `DOCUMENT_TEMPLATES` (line 24): templates `plan`, `runbook`, `shared-rules`, `brief`, `brief-small`, each section with `use`: `required`, `conditional`, `recommended`, `optional` or `disabled`.
- `Brief.size` is `small`, `medium` or `large`.
- `plans/software-definitions-and-planning-defaults/guidance/planning-records.md` §5 (the preference) and §8 (the two messages and the error).

## Decisions that apply

- **D15**: "Generalise `evaluateReport` into `evaluateDocument(templateKey, body)`… `off` (default), `warn`, `block`… Conditional sections are never reported as missing… A brief index… is checked against the two sections an index must have, `goal` and `scope`." Amended: the default is `off`.
- **D10**, amended: 876 records whatever shape of plan a team writes.

## Contracts

```ts
// sdk/src/guidance/contracts.ts
export function evaluateDocument(
  templateKey: string,
  body: string,
  options?: { only?: readonly string[] }      // section keys to check; default: every `required` section
): ReportFinding[]
```

`evaluateReport` calls `evaluateDocument` and keeps its signature and results.

Preference `planning.completenessCheck` exactly as `guidance/planning-records.md` §5 states (default `off`).

Results of `plan_create`, `plan_update`, `briefs_create`, `briefs_update` gain `missingSections: string[]` (section headings), present only when the check is `warn` and something is missing. Under `block`, the operation fails with `projects/planning-incomplete` (422), whose details list the document and the headings. `plan_import` under `block` imports nothing when any plan or brief of the folder is incomplete, and lists every incomplete file.

## Steps

1. Add `evaluateDocument`; make `evaluateReport` use it. Only sections with `use: 'required'` can be reported.
2. Add the preference.
3. In the plan and brief service functions: read the effective preference; when it is `off`, do nothing. Otherwise evaluate the plan body against `plan`, and a brief body against `brief-small` when its size is `small`, else `brief`; for an index Brief pass `only: ['goal', 'scope']`. Apply `warn` or `block` as the contract says.
4. `importPlanningFolder`: evaluate `plan.md` and each brief before writing anything. Under `block` with any finding, return the error with every incomplete file. Under `warn`, add the findings to the import result and continue.
5. Register `projects/planning-incomplete` from §8. The MCP text results print the `warn` or `block` message of §8 with `{document}` and `{sections}` filled, one line per incomplete document.

## Tests

- `evaluateDocument('plan', body)` reports "Current evidence" when it is absent and reports nothing for an absent `conditional` section; a heading matched through a synonym counts as present.
- `evaluateReport` returns exactly what it returned before for the existing fixtures.
- Preference unset: `plan_create` with an empty body returns no `missingSections` and succeeds.
- `warn`: the plan is saved and `missingSections` lists the headings.
- `block`: 422 with the code; nothing is saved.
- An index Brief with only "Goal" and "Scope" is not reported under `warn`.
- `plan_import` under `block` with one incomplete brief writes nothing and names that file.

## Verification

```bash
pnpm --filter @876/projects exec vitest run src/guidance src/preferences
pnpm --filter @876/projects-api exec vitest run src/modules/plans src/modules/delivery/delivery.plan-import.test.ts
pnpm --filter @876/projects-mcp exec vitest run src/planning-tools.test.ts src/plan-import-tools.test.ts
pnpm test:api:delivery-db
```

## Report

`plans/software-definitions-and-planning-defaults/reports/07-completeness-check-report.md`.
