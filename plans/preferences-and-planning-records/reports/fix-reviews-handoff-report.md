---
brief: fix-reviews-handoff
status: completed
result: success
worker:
  harness: claude-code
  model: claude-sonnet-5-5
  effort: low
---

# fix-reviews-handoff

`getCorrectionHandoff` now reads real `Result<T>` (`{ data, error }`) and list-envelope shapes. A task read failure throws an Error including the error message. Failed findings, attempts, reports, classification or attribution reads are counted as missing data, so `evidenceStatus` is never 'available' ('partial' if any read succeeded, else 'unavailable').

Tests now mock `{ data, error }`, and three tests were added (task failure throws, findings failure not available, attribution failure gives null sourceRevision).

| Command | Result | Observed |
| --- | --- | --- |
| `pnpm --filter @876/projects exec vitest run src/reviews-handoff.test.ts` | 13 passed | observed |
| `cd mcp && npx tsc --noEmit` | no errors (was 28) | observed |
| `npx prettier --write` on both files | unchanged/formatted | observed |

## Orchestrator review

Verified by the orchestrator after the pass: SDK 1785, API modules 4453, daemon+plans 197, MCP 742 passed; MCP and CLI tsc clean; check:instructions passes; web src/features|lib|app 3859 passed with 2 pre-existing load failures (collaboration post-body/post-feed lack a followsClient mock; not touched by this branch).
