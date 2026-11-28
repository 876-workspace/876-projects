# Phase 5 fixes (launch note)

Read `briefs/00-shared-rules.md`, `briefs/05-one-brief.md`, `decisions/D06-one-brief-per-phase.md`, plan.md sections 5 and 6, and `reports/audit/review-phase5-full-diff.md`. Fix all 21 items; every test must fail without its fix. Work Brief 05's Work and Verification lines again as your checklist.
Database: export `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to the throwaway local Postgres the orchestrator names in your prompt, and print the host before each database command; it must be 127.0.0.1. Never use `.env` values. Run the delivery, plans, docs and projects database suites there.
Do not commit, push, deploy, make MCP calls or touch `/root/projects/876`. Report: `reports/fix-05-report.md`.
