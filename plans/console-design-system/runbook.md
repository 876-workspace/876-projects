# Runbook

Orchestrator: Claude in `/root/wt/projects-design-system`, branch `feat/console-design-system`. Issue PROJ-242.

## Status

| Phase | Brief | Worker | Status | Report |
| --- | --- | --- | --- | --- |
| Phase 1 | 01-console-theme-and-tokens | `claude3-sonnet-medium` (Codex and Gemini out of quota on 2026-12-01) | Done, committed `42eb155e` | reports/01-console-theme-and-tokens.md |
| Phase 2 | 02-primitives-forms-and-overlays | `claude3-sonnet-high` stopped out of quota partway (no report); continued on `agy2-neon-xhigh` | Done, committed | reports/02-primitives-forms-and-overlays.md |
| Phase 3 | 03-data-layout-and-navigation | `claude3-sonnet-high` or agy Neon | Not started | |
| Phase 4 | 04-agent-timeline | `claude3-sonnet-high` or agy Neon | Not started | |
| Phase 5 | 05-grid-view | `claude3-sonnet-high` or agy Neon | Not started | |
| Phase 6 | 06-report-and-usage-dashboards | `claude3-sonnet-high` or agy Neon | Not started | |
| Phase 7 | 07-rota-and-week-calendar | `claude3-sonnet-high` or agy Neon | Not started | |
| Phase 8 | 08-documentation | Gemini Neon or Hydrogen | Not started | |

## Per phase

1. `fleet-reap` and `df -h /` before launch.
2. Launch with `eight76 run --brief <id>` in the worktree. One worker at a time.
3. When the worker exits with a stable report and no child processes, review the full diff and the report, run the verification checks, fix or send back, then commit the phase.
4. Update this table.

## Finish

Full `pnpm test`, pull request, merge, `eight76 run finalize --run <id>`, `plan.reconcile` dry run, then delete this folder in the same pull request. No deploy is part of this plan unless the owner asks.
