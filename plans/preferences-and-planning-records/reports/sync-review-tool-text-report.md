---
brief: sync-review-tool-text
status: done
result: success
worker:
  harness: claude-code
  model: claude-sonnet-5-5
  effort: low
---

# Sync review tool text

- Descriptions and every top-level parameter `.describe()` of review_findings_list, finding_update, review_quality, review_unreviewed and review_patterns now equal reviews.md exactly. The placeholder describes were replaced.
- The test now covers the Description block of all nine review tools, and every parameter row from each table, including `findings[].*` through the JSON schema. Two obsolete hardcoded description tests were removed. One of them held the old review_quality text, which lacked the sentence "Costs are estimates from the usage ledger, not bills."
- Checks: vitest run 78 files / 742 tests passed; `tsc --noEmit` clean; prettier applied.

## Schema parameters with no guidance row
None.

## Guidance rows with no schema parameter
None.

## Orchestrator review

Verified by the orchestrator after the pass: SDK 1785, API modules 4453, daemon+plans 197, MCP 742 passed; MCP and CLI tsc clean; check:instructions passes; web src/features|lib|app 3859 passed with 2 pre-existing load failures (collaboration post-body/post-feed lack a followsClient mock; not touched by this branch).
