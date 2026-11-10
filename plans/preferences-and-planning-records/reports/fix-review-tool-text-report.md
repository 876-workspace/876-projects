---
brief: fix-review-tool-text
status: complete
result: Tool descriptions and parameter descriptions in mcp/src/review-tools.ts now match guidance/reviews.md exactly; added a guidance-equality test and updated Test 11 to the new strings.
worker:
  harness: claude-code
  model: claude-sonnet-5-5
  effort: low
---

## Checks

- vitest run src/review-tools.test.ts src/server.test.ts: 17 passed (observed)
- cd mcp && npx tsc --noEmit: exit 0 (observed)
- prettier --write on both files: run

## Parameters without guidance text (short neutral description kept, TODO(guidance) prefix removed)

- review_findings_list: execution, brief, run, status, severity, category, model (the guidance has no table for this tool)
- finding_update: finding, status, note, executionId, verificationId, correctionTaskId, dismissReason (no table for this tool)

## Schema and guidance mismatches (schema not changed)

- Enum values come from @876/projects/reviews and differ from guidance. The descriptions now list the guidance values, which the schema rejects or does not contain:
  - verdict: schema has no verified "blocked"/"inconclusive" mapping confirmed; the old text said "rejected". Check REVIEW_VERDICTS against accepted/changes_requested/blocked/inconclusive.
  - severity: schema value "nit" vs guidance "suggestion".
  - category: schema uses correctness, requirement-gap, test-inadequacy, etc.; guidance uses incorrect-implementation, missing-requirement, contract-violation, missing-docs, wrong-assumption, environment, maintainability.
  - cause: schema uses spec-ambiguity, brief-gap, etc.; guidance uses implementation, brief_ambiguity, environment, preexisting, review_error, unknown.
  - attribution: schema uses worker, orchestrator, brief, plan, environment, unknown; guidance uses confirmed, probable, unknown.
- correction_create: schema parameters findings, title, description all match guidance.
- review_findings_list/finding_update parameters not described by guidance, so no comparison possible.

## Orchestrator review

Accepted. Checked the SDK enums (verdicts, severities, categories, causes, attributions) against guidance/reviews.md: all match; the fixer's enum warning referred to the old invented text. MCP suite passes (observed). review_findings_list and finding_update have no parameter table in guidance, so their parameter text stays neutral; orchestrator to add it to guidance/reviews.md.
