# Add next Issue suggestions from dependency data

Issue: PROJ-317 · Plan: Projects statistics and insights, Phase 13 · Worker: Gemini Neon high (agy1-3-neon)

## Objective

A project, a Goal and My Work can show the ready Issues that unblock the most other work, each with its reason. Orchestrators can read the same list through the API.

## Where you work

Beside a web-only phase that doesn't touch the project overview or My Work.

Earlier phases are merged into this branch:
- metrics are in `@876/projects/metrics` (`sdk/src/metrics/`), with the registry in `sdk/src/metrics/registry/`, the server module in `apps/api/src/modules/statistics/` and the SDK resource `projects.metrics`;
- insight components are in `src/design-system/insights/`;
- My Work has `assigned`, `created` and `agentWork` sections.

Read the earlier phase reports in `plans/projects-insights/reports/` only for exact names; the code is the source of truth.

## Facts you need (verified 2026-12-04 unless marked)

- **Decision D13:** rank ready Issues (open, with no open blocker) by the number of open Issues they block, directly and transitively, then by priority, then by age. Show the reason. Never assign, start, launch or close anything. No AI model.
- `IssueRelation` (`apps/api/prisma/schema/issue.prisma`): `sourceIssueId`, `targetIssueId`, `type` (`relates-to|duplicates|blocks`), `directed`. Phase 1 confirmed the `blocks` direction; read `issues-blocked` in `sdk/src/metrics/registry/issues.ts` for it.
- Open means a workflow category of backlog, unstarted or started (Decision D03).

## Requirements

1. **Server:** `GET /v1/organizations/:organizationId/suggestions/next-issues?scope=project|goal|user&id=&limit=` in a new `apps/api/src/modules/suggestions/` module.
   - Compute it with one recursive CTE over open `blocks` relations within the scope and the access scope. Cap the depth at 10 and guard against cycles.
   - Return `{ issue: { id, identifier, title, priority, projectKey }, unblocks: number, chain: string[] (identifiers, up to 5), reason: string }`.
   - Circular dependencies are reported in a separate `cycles` array, never followed.
2. **SDK:** a `projects.suggestions.nextIssues` resource with a Zod schema.
3. **UI:** an `InsightList` tile "Unblocks the most work" on the project overview (below Needs attention), on the Goal overview, and on My Work (scope user: ready Issues assigned to me or unassigned in my projects).
   - Each row: key, title, "Unblocks 5" and a tooltip with the chain.
   - Empty: "No dependencies to resolve."
4. **Tests:** chain counting, transitive counting, cycle detection, scope limits, the ready-only filter, and the tile states.

## Constraints

- Work only in `/root/wt/projects-insights` (branch `feat/projects-insights`; `node_modules` are linked from `/root/projects/876-projects`). If a phase running beside you is named under "Where you work", don't touch its files.
- Before any command, set `PROJECTS_DATABASE_URL` and `PROJECTS_DIRECT_DATABASE_URL` to `postgresql://invalid:invalid@127.0.0.1:9/none`. No `prisma migrate`, `prisma db` or `*-db` test configs.
- Don't edit: `src/features/{fleet,agents,delivery}/**`, `src/app/api/delivery/**`, `apps/api/src/modules/{delivery,agent-sessions,execution-requests}/**`, `apps/api/prisma/**`, `src/design-system/theme/tokens.css`, `sdk/src/resources/{machines,delivery}.ts`, unless this Brief says otherwise. Another orchestrator's fleet work owns them.
- Pre-launch: no compatibility aliases, re-exports, old routes or version fields. Replace and delete.
- No raw colours (a test enforces it). Reuse `src/design-system/insights/` and the dashboard charts.
- Heavy commands only through `eight76 heavy` (for example `eight76 heavy --class check -- pnpm --filter @876/projects typecheck`). Run vitest by path with `--maxWorkers=1`, never the whole suite.
- Don't commit, push, switch branches, stash or reset. The orchestrator reviews and commits.
- If your quota is running out, stop, write the report with what is done and what remains, and leave the tree compiling.

## Out of scope

Automatic assignment or launch, AI ranking, MCP exposure (it can come later through `projects_read`).

## Verification

Report the real output of each:

- `pnpm --filter @876/projects typecheck`
- `pnpm --filter @876/projects-api typecheck`
- web `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit -p tsconfig.json`
- the suggestions tests and the overview and My Work tests, by path

## Deliverables

Write `plans/projects-insights/reports/13-next-issue-suggestions.md` (Summary, Changes, Changed files, Verification table, Deviations, Known limitations).

## Checks (2026-12-04)

Don't run typecheck, lint or `eight76 heavy`, because the orchestrator runs those on hostbox. You may run your own test files directly with `node_modules/.bin/vitest run <path>`. Don't commit.
