# Runbook

Orchestrator: one session on hz-main. Workers edit and report; the orchestrator reviews, tests, commits and opens pull requests. Research authorization is recorded on PROJ-132; implementation needs the owner's go-ahead and a new authorization record.

| Phase | Needs | Worker | Where | Status |
|---|---|---|---|---|
| Research | — | Gemini Neon ×4 (agy, agy2, agy3) | hz-main | all four reports applied |
| 1 Workers | — | claude-sonnet (high) | hz-main | reviewed; commits with Phase 2; live checks and full typecheck pending |
| 2 Docs publishing | — | neon xhigh (agy) | hz-main | running |
| DB 1 Rules and IDs | — | claude-sonnet (high) | hz-main | accepted; full typecheck pending |
| DB 2 Census | — | neon xhigh | hz-main | running |
| 3 Data model | DB 1 | claude-sonnet (high) | hz-main | not started |
| 4 Decisions and glossary | 3 | claude-sonnet (high) | foxy-boxy | not started |
| 5 One Brief | 3 | claude-sonnet (high) | hz-main | not started |
| 6 Module pages | 3 | claude-sonnet (high) | hz-main | not started |
| 9 Contract words | — | neon xhigh (agy3) | foxy-boxy, branch feature/contract-words | running |
| DB 3, 4, 5 | 3 and their order | see the linked plan | one at a time | not started |
| 7 Quotes and invoices | 6 | agy neon, claude-sonnet, owner | — | not started |
| 8 Daily review | 6 | claude-sonnet (high) | — | not started |
| 10 References | 2, 9 | claude-sonnet, agy neon | — | not started |
| 11 People | 3 | claude-sonnet (high) | — | not started |
| 12 Remaining books | 7, 8 | agy neon, claude-sonnet | — | not started |
| DB 6 Retention, archive | DB 5, Neon | claude-sonnet (high) | — | not started |
| 13 Docs, deploy, finalize | all | agy neon, orchestrator | — | not started |

Per phase: check `df -h /`, memory and `fleet-reap`; launch through 876; read the report; read the diff; run the Brief's checks; commit explicit paths; update this table; import the folder. Owner instruction 2026-11-24: Sonnet sub-agents at high and Neon xhigh; Codex and the other Claude accounts are out; work in the main 876-projects worktree on disjoint paths. Never more than one schema worker. One deployment in Phase 13, plus the Phase 2 and Phase 8 deployments only if the owner asks for them earlier.

## Projects Issue fixes (owner, 2026-11-24: fix Issues as they are filed; spend little Claude usage)

Neon xhigh fixes by default; Sonnet only for security, tenancy or the daemon. One batch per free agy account, reviewed and committed by the orchestrator.

| Batch | Issues | Status |
|---|---|---|
| Phase 1 | 111, 112, 113, 114, 128, 131, 136, 138, 159 | running |
| Phase 2 | 130, 135, 137 | running |
| A | 97, 125, 126 | running |
| B, after Phase 2 (owns mcp/src) | 158, 120, 161 | queued |
| C, after Phase 1 (owns the daemon and CLI) | 107, 108, 109, 115, 116, 117, 118, 160 | queued |
| Check and close | 4, 59, 88, 98, 101, 124 | queued |
| Omitted by the owner: fleet, quota, resources | 1, 105, 119, 129 | not in this work |
| Other sessions' branches | 100, 103 | check before touching |
