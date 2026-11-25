# Fix database phase 1 and the worker daemon findings

Work in `/root/projects/876-projects`. Another worker is editing this tree (Phases 4 and 5: `apps/api/prisma`, `apps/api/src/modules/{delivery,glossary,plans,docs,software,agent-sessions}`, `mcp`, `sdk/src` except the paths below, `src`, `cli/src/plans*`, `cli/src/cli.ts`, `cli/src/knowledge-sync*`, `cli/src/charter-block*`, `cli/src/guidance-sync*`, `cli/src/daemon/local-tools-refresh*`). Never edit those; list any fix that needs them under "For the next worker".

## You may edit only
`scripts/check-database-schema.mjs`, its tests and baseline, `scripts/guard-migrate.mjs`, `.agents/rules/database-schema.md`, `.github/workflows/projects-migrations.yml`, package.json scripts, ID generation lines in `apps/api/src/modules/{guidance,preferences}`, `apps/api/src/providers`, `apps/api/scripts`; `cli/src/daemon` (except local-tools-refresh), `cli/src/heavy.ts`, `sdk/src/agent-daemon`.

## Read in full first
plans/software-understanding: plan.md, decisions/, briefs/00-shared-rules.md, briefs/01-workers-survive.md, reports/audit/audit-a.md sections 6 and 10 (Batch C), reports/audit/audit-b.md Scope 2. plans/projects-database-foundations: plan.md, decisions/, briefs/00-shared-rules.md, briefs/01-rules-ids-and-guard.md. Decisions are accepted. Findings are claims: confirm each in code, then fix it with a test that fails without the fix, or say why it is wrong.

## Work
1. Every audit-b Scope 2 Phase 1 finding within your paths: rule pointer, remaining non-time-ordered record IDs (leave secrets, tokens and temporary names random; keep prefix and 32-hex shape), the guard bypass, nullable tenant column, column order, CHECK detection including later drops, missing state column names, extension schemas, baseline update safety, CI and test wiring. Newly detected existing violations go in the baseline, listed in the report; add none of your own.
2. Every audit-a section 6 and Batch C finding within your paths: headroom in doctor and fleet output where the code lives in your paths, attached workers counted, `--after` on an unknown execution holds instead of launching, systemd scope with a custom home, unset variables, `wait --any` with no children, stale comments. The server side of PROJ-107 is for the next worker.

## Rules
No Git state changes, commits, pushes, deploys, 876 MCP calls, other agents, dev servers or installs. Do not start, stop or restart the real `eight76` daemon or any systemd unit: use fakes. No database connection and no Prisma command except `validate`; never use `.env` values. One test file at a time, `--maxWorkers=1`, `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`. Delete your own `/tmp` folders. Never delete, skip or loosen a test.
Report, kept current as you go: plans/software-understanding/reports/fix-db1-workers-report.md (each finding confirmed or wrong, fix, test, exact commands and exit codes, not done, for the next worker).

## Resume note (25 November, 00:42 UTC)
The first attempt ran 9 minutes and stopped on its account's limit with no report. Its edits cover part of Work 1 (checker, guard, IDs, rule, workflow); Work 2 (daemon) is not started. They are unreviewed: check each against the findings, finish Work 1, write the report, then do Work 2. Quota is short: read only the files you need and keep the report current.
