# Runbook: Projects statistics and insights

Worktree `/root/wt/projects-insights`, branch `feat/projects-insights` from `origin/main` `ac9fa124c`. `node_modules` are symlinked from `/root/projects/876-projects` (same commit). The fleet orchestrator works on `feat/delegation-service-defaults` in `/root/wt/delegation-service`; its changes take precedence (D07).

## Status

| Phase | Issue | Brief | Worker | Starts after | Status |
| --- | --- | --- | --- | --- | --- |
| 1 Metric registry and batch query | PROJ-305 | 01 | claude3-sonnet-high | none | Committed 4c8d625ff |
| 2 My Work assigned, created and agent work | PROJ-303 | 02 | claude3-sonnet-high | none | Committed 2caa0b645 |
| Run creator on every path (corrective) | PROJ-303 | 18 | codex-sol | 1, 2 committed | Committed 81927aa98 |
| 3 Insight tiles | PROJ-306 | 03 | codex-terra-high | 1 committed | Committed c6286b3c0 |
| 4 List status view headings | PROJ-309 | 04 | codex-sol | 1 committed (parallel with 3) | Committed b315b642e |
| 5 Project overview | PROJ-307 | 05, 05a | codex-terra-high, then claude3-sonnet-high | 1, 3 | Partial (Codex out of quota); 05a remainder next |
| 6 Home and My Work headline insights | PROJ-308 | 06 | agy-neon high | 2, 3 (parallel with 5) | Not started |
| 7 Flow metrics | PROJ-316 | 07 | agy-neon high | 1 | Not started |
| 8 Goal and Issue overviews | PROJ-319 | 08 | agy-neon high | 3, 5 (parallel with 7) | Not started |
| 9 Report contract and run endpoint | PROJ-320 | 09 | agy-neon high | 7 | Not started |
| 10 Reports Center and viewer | PROJ-321 | 10 | agy-neon high | 9 | Not started |
| 11 Saved and pinned reports | PROJ-322 | 11 | agy-neon high | 10 | Not started |
| 12 MCP metric reads | PROJ-315 | 12 | agy-neon high | 1 (parallel with web-only phases) | Not started |
| 13 Next Issue suggestions | PROJ-317 | 13 | agy-neon high | 5, 6, 8 | Not started |
| 14 Custom dashboards | PROJ-313 | 14 | agy-neon high | 7–13 | Not started |
| 15 Fleet and execution insights | PROJ-314 | 15 | agy-neon high | 14 and fleet branch merged | Blocked on the fleet branch |
| 16 Console statistics source | PROJ-312 | 16 | agy-neon high | 7 | Not started |
| 17 Documentation | PROJ-310 | 17 | agy-neon high or agy4-hydrogen | all code phases | Not started |

Worker priority (owner, 2026-12-04): Codex `gpt-6.1-terra` high or `gpt-6.1-sol` medium when Codex has quota (back ~13:40 UTC), then agy-neon while any account has quota, then `claude3-sonnet-high`, then `claude2-sonnet-high`.

agy-neon means `agy1-neon`, `agy2-neon` or `agy3-neon` (gemini-4-neon-high). Never `agy4-neon` (PROJ-267). Fallback `claude2-sonnet-high` or `claude3-sonnet-high`; never Opus, never the main `claude` account.

## Each launch

1. `eight76 fleet board` and `eight76 fleet status`. No launch into memory pressure; two workers of mine at most.
2. `eight76 delegate --brief <id> --issue <key> --profile <profile> --cwd /root/wt/projects-insights`
3. Watch the process and quota every few minutes. A worker out of quota gets a partial report and its phase moves to the next worker in D06.

## After each phase

Read the full diff and the report, run the phase's checks, fix through a corrective Brief (never reuse the phase Brief), then commit on the branch with the phase name. Update this table and re-import the plan.

## Before merge

Full `pnpm typecheck`, scoped `pnpm test:web` on changed folders, `pnpm --filter @876/projects-api test` on the statistics and calendar modules, lint on changed files. Open the PR, merge after review, run `eight76 run finalize --run <id>`, then deploy Projects Cloud once with the rest of the queued work per the deployment rules. Phase 16 also needs a PR in the 876 repository (`feat/projects-statistics-source`).
