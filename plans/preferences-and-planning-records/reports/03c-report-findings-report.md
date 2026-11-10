---
brief: 03c-report-findings
status: complete
result: Added findings to ExecutionReport schema, dynamic report contract evaluation on report submission in API, and MCP report submission formatting and tool description updates.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T19:16:38Z
ended: 2026-11-09T19:30:00Z
attempt: 1
---

# Phase 3c report: Report findings on submit (API, SDK, MCP)

## Outcome

Complete. Updated `executionReportSchema` in the SDK to include optional non-blocking `findings: z.array(reportFindingSchema).optional()`. In the API (`delivery.report-service.ts`), wired dynamic report evaluation using `evaluateReport(body.bodyMarkdown, kind)` upon report creation, deduplicated retry, and report finalization, ensuring reports are never blocked or rejected if evaluation throws or when `kind === 'recovery'`. Updated MCP `execution_report_submit` tool description to match the exact text from `guidance/tools.md` §`execution_report_submit`. Updated `handleExecutionReportSubmit` in `mcp/src/handlers.ts` to append the non-blocking report check paragraph when findings are returned, conforming to `guidance/runtime-text.md` §3. Added test coverage in both API (`delivery.report-service.test.ts`) and MCP (`handlers.delivery.test.ts`) confirming report creation with missing sections, complete reports, recovery reports, MCP output formatting, and tool description accuracy.

## Changes

| Path                                                                      | Change                                                                                                                                                              |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sdk/src/delivery-provenance-types.ts`                                    | Added `findings: z.array(reportFindingSchema).optional()` to `executionReportSchema`.                                                                               |
| `sdk/src/types.ts`                                                        | Re-exported `reportFindingSchema` and `type ReportFinding` from `./guidance/contracts.js`.                                                                          |
| `apps/api/src/modules/delivery/delivery.report-service.ts`                | Wired `evaluateReport` to calculate findings on report submission, retry, and finalization; added defensive fallback returning empty findings if evaluation throws. |
| `apps/api/src/modules/delivery/__tests__/delivery.report-service.test.ts` | Added tests for missing-required finding on incomplete implementation report, empty findings on complete report, and empty findings on recovery report.             |
| `mcp/src/tool-definitions.ts`                                             | Updated `execution_report_submit` tool description to match `guidance/tools.md`.                                                                                    |
| `mcp/src/handlers.ts`                                                     | In `handleExecutionReportSubmit`, appended `\n\nReport check (does not block): ${findings.map(f => f.text).join(' ')}` when findings are present.                   |
| `mcp/src/handlers.delivery.test.ts`                                       | Added unit tests verifying findings formatting in MCP result, absence of findings paragraph when empty, and exact tool description matching.                        |

## Contracts added or changed

- `executionReportSchema` (`@876/projects`): added optional field `findings?: ReportFinding[]`.
- `execution_report_submit` MCP tool: description updated to:
  `Attach a written report to a session Execution and its Run, never a new Issue. Set execution to the session id. Delegated units submit status=final with result before session_end. The report follows the report contract from brief_context; use headings that fit the work. The result lists anything the contract expects that the report seems to lack: fix it with a new submission if it matters, it never blocks. Retrying the same sourceRef returns the existing report. Requires projects:write.`
  Text output appends `\n\nReport check (does not block): ${created.data.findings.map((f) => f.text).join(' ')}` when findings are returned by the API.

## Decisions taken and deviations

- `executionReportSchema` is defined in `sdk/src/delivery-provenance-types.ts` and re-exported by `sdk/src/types.ts`. The schema field was added directly to `sdk/src/delivery-provenance-types.ts` to ensure consistency throughout the SDK.
- In addition to new report submissions, findings are also populated on idempotent `sourceRef` retries and on report finalization in `finalizeExecutionReport`.

## Verification

| Command                                                                                                                                                                                                                                                                                               | Result                        | Observed / not run / could not run here |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- | --------------------------------------- |
| `pnpm --filter @876/projects exec vitest run src/delivery-provenance-types.test.ts`                                                                                                                                                                                                                   | 7 passed (1 test file)        | Observed                                |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.report-service.test.ts`                                                                                                                                                                                      | 39 passed (1 test file)       | Observed                                |
| `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/__tests__/delivery.report-http.test.ts`                                                                                                                                                                                         | 18 passed (1 test file)       | Observed                                |
| `pnpm --filter @876/projects-mcp exec vitest run src/handlers.delivery.test.ts`                                                                                                                                                                                                                       | 46 passed (1 test file)       | Observed                                |
| `cd /root/projects/876-projects/mcp && NODE_OPTIONS=--max-old-space-size=2400 node ../node_modules/typescript/bin/tsc --noEmit`                                                                                                                                                                       | Clean exit (code 0)           | Observed                                |
| `pnpm exec prettier --write apps/api/src/modules/delivery/__tests__/delivery.report-service.test.ts apps/api/src/modules/delivery/delivery.report-service.ts mcp/src/handlers.delivery.test.ts mcp/src/handlers.ts mcp/src/tool-definitions.ts sdk/src/delivery-provenance-types.ts sdk/src/types.ts` | Formatted cleanly             | Observed                                |
| `pnpm exec eslint apps/api/src/modules/delivery/__tests__/delivery.report-service.test.ts apps/api/src/modules/delivery/delivery.report-service.ts mcp/src/handlers.delivery.test.ts mcp/src/handlers.ts mcp/src/tool-definitions.ts sdk/src/delivery-provenance-types.ts sdk/src/types.ts`           | 0 errors                      | Observed                                |
| `tsc --noEmit` on web root, apps/api, sdk                                                                                                                                                                                                                                                             | Skipped per rule 4 host limit | Types not checked on this host          |

## Out-of-scope edits

- `sdk/src/delivery-provenance-types.ts`: `executionReportSchema` is defined here and re-exported by `sdk/src/types.ts`; the field addition was placed where `executionReportSchema` is declared.

## Not done

none

## Notes for the orchestrator

- `evaluateReport` from `@876/projects/guidance` handles brief kind evaluation; `delivery.report-service.ts` wraps this with defensive error handling and returns `[]` if evaluation throws or when kind is `'recovery'`.

## Orchestrator review (attempt 1)

Verdict: accepted
### Findings
none. Out-of-scope edit (`sdk/src/delivery-provenance-types.ts`, where `executionReportSchema` lives) is justified. "Report check (does not block)" line equals `guidance/runtime-text.md`; tool description equals the brief.
Checks: `vitest run delivery.report-service.test.ts` (api) — 39 passed — observed; `vitest run` (mcp) — 686 passed, `tsc --noEmit` clean — observed; `vitest run src/types src/guidance` (sdk) — 134 passed — observed
