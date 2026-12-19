# Runbook: Developer documentation publications and source discovery

Implemented end to end by Claude Duet (Opus 5.5) from git. The orchestrator reviews every pull request, merges it, moves the Issues in 876 Projects, imports the reports, publishes documentation units, applies migrations and deploys once at the end.

## Branches

- Integration branch: `feature/documentation-publications`, cut from `main`, holds this plan.
- Each phase has its own branch, started from the previous phase's branch so later phases build on earlier code (a stack). Phase 1 starts from the integration branch.
- Phase 1's pull request targets `main` so implementation workers can save drafts early. Every other pull request targets `feature/documentation-publications`. The orchestrator merges them in phase order and opens the pull request to `main` when all phases are merged.

## Duet working rules

1. Do all of the work yourself in your Claude Duet session. Never start, delegate to or hand off to Claude Code or any other agent.
2. You have git and GitHub only: no 876 Projects, no MCP, no `eight76`, no browser. Never try to update 876 Projects; the orchestrator does.
3. Read `plan.md`, every file in `decisions/` and the Brief before you start a phase. The Brief is the assignment; if the code differs from what it describes, follow the code, keep the Brief's intent, and record the difference under Deviations in the report.
4. Commit titles follow Conventional Commits: `<type>(<scope>): <description>`, imperative, 50 to 72 characters (for example `fix(docs): Keep worker documentation writes as drafts`). Code, tests and the report are separate commits. No AI attribution, co-author trailers or "Generated with" lines in commits or pull requests.
5. Pull request title in plain sentence case naming the change (no "Phase N" prefix); body with Summary, Changes, Verification and the Issue key (for example PROJ-961).
6. Install with `pnpm install --frozen-lockfile`. Run only the test files you changed or added (`pnpm vitest run <files>`); no full suite and no repository-wide `tsc`. Report every check you could not run, with the reason.
7. Do not deploy, do not apply migrations to any database, do not change `.env` files.
8. Write the report the Brief names in `reports/` and push it with the phase.
9. Work through the phases in order. After pushing a phase, start the next from its branch without waiting for review.

## Status

| Phase | Issue | Brief | Branch | Pull request into | Status |
| --- | --- | --- | --- | --- | --- |
| 1 | PROJ-961 | 01 | `fix/implementation-worker-docs-drafts` | `main` | Not started |
| 2 | PROJ-971 | 02 | `feat/docs-publications-model` | integration | Not started |
| 3 | PROJ-962 | 03 | `feat/docs-settings` | integration | Not started |
| 4 | PROJ-972 | 04 | `feat/docs-contract-entities` | integration | Not started |
| 5 | PROJ-963 | 05 | `feat/docs-discovery` | integration | Not started |
| 6 | PROJ-964 | 06 | `feat/docs-error-catalog` | integration | Not started |
| 7 | PROJ-973 | 07 | `feat/docs-landing` | integration | Not started |
| 8 | PROJ-965 | 08 | `feat/docs-api-reader` | integration | Not started |
| 9 | PROJ-966 | 09 | `feat/docs-sdk-reader` | integration | Not started |
| 10 | PROJ-967 | 10 | `feat/docs-error-coverage` | integration | Not started |
| 11 | PROJ-974 | 11 | `feat/docs-entity-check` | integration | Not started |
| 12 | PROJ-975 | 12 | `feat/docs-duties` | integration | Not started |
| 13 | PROJ-968 | 13 | `feat/docs-reference-commands` | integration | Not started |
| 14 | PROJ-969 | 14 | `docs/projects-storage-billing-references` | integration | Not started |
| 15 | PROJ-970 | 15 | `docs/core-invoice-crm-work-references` | integration | Not started |

## Orchestrator steps per pull request

Review the full diff against the Brief, run the diff's test files, merge, set the phase Issue to Done with a comment naming the pull request, the agent (`claude-duet`) and the model, and re-import the plan with the report. For Phases 14 and 15, publish every batch in `docs-units/` with `docs.write`, then delete `docs-units/` with the plan folder at the end.
