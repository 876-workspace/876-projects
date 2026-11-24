# Runbook

Orchestrator: one session on hz-main. Workers edit and report; the orchestrator reviews, tests, commits and opens pull requests. Research authorization is recorded on PROJ-132; implementation needs the owner's go-ahead and a new authorization record.

| Phase | Needs | Worker | Where | Status |
|---|---|---|---|---|
| Research | — | Gemini Neon ×4 (agy, agy2, agy3) | hz-main | features report applied; three reports running |
| 1 Workers | — | claude-sonnet (high) | foxy-boxy | not started |
| 2 Docs publishing | — | neon xhigh (agy) | hz-main | not started |
| DB 1 Rules and IDs | — | claude-sonnet (high) | hz-main | not started |
| DB 2 Census | — | neon xhigh | hz-main | not started |
| 3 Data model | DB 1 | claude-sonnet (high) | hz-main | not started |
| 4 Decisions and glossary | 3 | claude-sonnet (high) | foxy-boxy | not started |
| 5 One Brief | 3 | claude-sonnet (high) | hz-main | not started |
| 6 Module pages | 3 | claude-sonnet (high) | hz-main | not started |
| 9 Contract words | — | claude-sonnet (high), then neon xhigh | foxy-boxy | not started |
| DB 3, 4, 5 | 3 and their order | see the linked plan | one at a time | not started |
| 7 Quotes and invoices | 6 | agy neon, claude-sonnet, owner | — | not started |
| 8 Daily review | 6 | claude-sonnet (high) | — | not started |
| 10 References | 2, 9 | claude-sonnet, agy neon | — | not started |
| 11 People | 3 | claude-sonnet (high) | — | not started |
| 12 Remaining books | 7, 8 | agy neon, claude-sonnet | — | not started |
| DB 6 Retention, archive | DB 5, Neon | claude-sonnet (high) | — | not started |
| 13 Docs, deploy, finalize | all | agy neon, orchestrator | — | not started |

Per phase: check `df -h /`, memory and `fleet-reap`; launch through 876; read the report; read the diff; run the Brief's checks; commit explicit paths; update this table; import the folder. Owner instruction 2026-11-24: Sonnet sub-agents at high and Neon xhigh; Codex and the other Claude accounts are out; work in the main 876-projects worktree on disjoint paths. Never more than one schema worker. One deployment in Phase 13, plus the Phase 2 and Phase 8 deployments only if the owner asks for them earlier.
