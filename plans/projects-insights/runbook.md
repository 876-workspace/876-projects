# Runbook: Projects statistics and insights

Worktree `/root/wt/projects-insights`, branch `feat/projects-insights` from `origin/main` `ac9fa124c`. `node_modules` are symlinked from `/root/projects/876-projects` (same commit). The fleet orchestrator works on `feat/delegation-service-defaults` in `/root/wt/delegation-service`; its changes take precedence (D07).

## Status

| Phase | Issue | Brief | Worker | Starts after | Status |
| --- | --- | --- | --- | --- | --- |
| 1 Metric registry and batch query | PROJ-305 | 01 | codex-sol | none | Not started |
| 2 My Work assigned, created and agent work | PROJ-303 | 02 | claude2-sonnet-high | none (parallel with 1) | Not started |
| 3 Insight tiles | PROJ-306 | 03 | claude2-sonnet-high | 1 reviewed | Not started |
| 4 List status view headings | PROJ-309 | 04 | codex-sol, else claude2-sonnet-high | 1 reviewed (parallel with 3) | Not started |
| 5 Project overview on insight tiles | PROJ-307 | 05 | claude2-sonnet-high | 1 and 3 reviewed | Not started |
| 6 Home and My Work headline insights | PROJ-308 | 06 | claude2-sonnet-high | 2 and 3 reviewed (parallel with 5) | Not started |
| 7 Docs | PROJ-310 | 07 | Gemini Neon, else Hydrogen or Luna | merged | Not started |

## Each launch

1. `eight76 fleet board` and `eight76 fleet status`. No launch into memory pressure; two workers of mine at most.
2. `eight76 delegate --brief <id> --issue <key> --profile <profile> --cwd /root/wt/projects-insights`
3. Watch the process and quota every few minutes. A worker out of quota gets a partial report and its phase moves to the next worker in D06.

## After each phase

Read the full diff and the report, run the phase's checks, fix through a corrective Brief (never reuse the phase Brief), then commit on the branch with the phase name. Update this table and re-import the plan.

## Before merge

Full `pnpm typecheck`, scoped `pnpm test:web` on changed folders, `pnpm --filter @876/projects-api test` on the statistics and calendar modules, lint on changed files. Open the PR, merge after review, run `eight76 run finalize --run <id>`, then deploy Projects Cloud once with the rest of the queued work per the deployment rules.
