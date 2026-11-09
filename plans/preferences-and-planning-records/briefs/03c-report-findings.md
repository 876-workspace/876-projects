# Phase 3c: Report findings on submit (API, SDK, MCP)

Size: S. Worker: Gemini (agy2). Parent: `briefs/03-information-contracts.md`. Depends on 03a (accepted).

## Goal

When a worker submits a report, 876 checks it against the report contract and returns non-blocking findings, which the MCP shows in one paragraph. Proven by the API and MCP tests below.

## Context

- `apps/api/src/modules/delivery/delivery.report-service.ts`, `createExecutionReport(organizationId, executionId, body)` (~155). Inside `repository.withReportWrite(...)` it computes `kind` (`body.kind ?? briefKind…`). It returns `{ data: serializeExecutionReport(row), error: null }` at ~295 and `{ data: serializeExecutionReport(final), error: null }` at ~381. Read lines 155–390 before changing anything.
- `evaluateReport(markdown, kind)` and `reportFindingSchema` from `@876/projects/guidance` (03a). Check the exact subpath that exports `sdk/src/guidance/index.ts` (`grep -n '"./guidance"' sdk/package.json`).
- SDK `executionReportSchema` in `sdk/src/types.ts` (`grep -n "export const executionReportSchema" sdk/src/types.ts`).
- MCP `handleExecutionReportSubmit` in `mcp/src/handlers.ts` (~3540–3570) returns `toolSuccess(formatExecutionReportLine(created.data), …)`.
- `mcp/src/tool-definitions.ts` ~1638: `execution_report_submit` description.
- Texts: `guidance/runtime-text.md` §3 (paragraph format) and `guidance/tools.md` §`execution_report_submit` (description).

## Scope

You may change only:

- `apps/api/src/modules/delivery/delivery.report-service.ts`
- its tests in `apps/api/src/modules/delivery/`
- `sdk/src/types.ts` (only `executionReportSchema`)
- `mcp/src/handlers.ts` (only `handleExecutionReportSubmit`)
- `mcp/src/tool-definitions.ts` (only the `execution_report_submit` description)
- the MCP tests covering them

## Steps

1. **SDK.** Add `findings: z.array(reportFindingSchema).optional(),` to `executionReportSchema`. Import `reportFindingSchema` the way `types.ts` imports other guidance schemas. If importing from `./guidance/contracts.js` creates a cycle, import from that file directly.
2. **API.** Keep the computed `kind` available after the transaction (store it in a variable outside the callback, or return it from the callback; follow what the code allows). At **both** successful return points, return `{ data: { ...serializeExecutionReport(row), findings: evaluateReport(body.bodyMarkdown, kind) }, error: null }`. Check the field name of the Markdown body in `CreateExecutionReportBody` (probably `bodyMarkdown`) and use it. When `kind` is `'recovery'`, `evaluateReport` returns `[]`. If `evaluateReport` throws, catch it and use `[]`: a report is never rejected because of the check.
3. **MCP.**
   - Replace the `execution_report_submit` description with the exact `guidance/tools.md` text.
   - In `handleExecutionReportSubmit`, after building the success text, if `created.data.findings?.length`, append `\n\nReport check (does not block): ${created.data.findings.map((f) => f.text).join(' ')}`.

## Tests to write

1. API: a submitted implementation report missing `Not done` returns `findings` with one `missing-required` entry, and the report is still created (status unchanged).
2. API: a complete report returns `findings: []`.
3. API: a `recovery` kind report returns `findings: []`.
4. MCP: findings produce the exact paragraph, and no findings produce no paragraph.
5. MCP: the description equals the `tools.md` string.

## Done when

- `pnpm --filter @876/projects-api exec vitest run src/modules/delivery/delivery.report-service` passes (use the real test file names; list them). Observed.
- `pnpm --filter @876/projects-mcp exec vitest run <touched tests>` passes. Observed.
- MCP typecheck clean. Observed.

## Not in this brief

Changing how reports are stored. Report UI.

## Report

`plans/preferences-and-planning-records/reports/03c-report-findings-report.md`.
