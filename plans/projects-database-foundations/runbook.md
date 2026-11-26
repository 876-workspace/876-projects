# Runbook

| Phase | Needs | Worker | Status |
|---|---|---|---|
| 1 Rules, IDs, guard, check | — | claude-sonnet (high) | accepted; full typecheck pending |
| 2 Table census | — | Neon xhigh | done; owner approved the recommendations 2026-11-24 |
| Owner answers the census | 2 | owner | not started |
| 3 Tenant keys and indexes | 1, software-understanding phase 3 merged | claude-sonnet (high), agy2 Sonnet finish | committed; 158-line old drift and WorkflowState duplicate go to phase 4 |
| 4 Types and constraints | 3 | claude-sonnet (high) | not started |
| 5 Remove and split | owner answers, 4 | claude-sonnet (high) | not started |
| 6 Retention and archive | 5; archive waits for Neon | claude-sonnet (high) | not started |

One schema-changing worker at a time across both plans. The orchestrator restores a dump, rehearses, applies, compares counts, commits and opens the pull request. Run `fleet-reap` before and after each worker.
