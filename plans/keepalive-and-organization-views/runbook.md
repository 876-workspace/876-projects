# Runbook

| # | Phase | Worker | Status | Execution | Notes |
|---|-------|--------|--------|-----------|-------|
| 1 | Quota buckets and ping models | Codex sol medium; else claude3 Sonnet medium | waiting for delegation-service Phase 3 | | |
| 2 | Keep-alive in the daemon | Codex sol medium; else claude3 Sonnet medium | blocked by 1 | | |
| 3 | Account names and plan details | Codex sol medium; else claude3 Sonnet medium | waiting for delegation-service Phase 3 | | |
| 4 | Organization board and personal queue | Codex sol medium; else claude3 Sonnet medium | ready | | |
| 5 | Retire the keep-alive crons | orchestrator | blocked by 2 | | |
| 7 | Fleet page design and logos | claude3 Sonnet medium; else my Sonnet sub-agent | blocked by 3 | | owner feedback 2026-12-03 |
| 6 | Documentation | Gemini Hydrogen (agy2 or agy3) | blocked by 1 to 5 | | |

Limit: two workers on hz-main at once (memory). foxy-boxy needs its eight76 rebuilt and its checkout repointed before it takes workers.
