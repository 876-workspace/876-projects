# Second review of the Phase 11 access fixes (uncommitted), then fixes

Work in `/root/projects/876-projects`, branch `feature/software-understanding`. The uncommitted code diff (`git diff -- apps` plus the untracked `apps/api/src/http/__tests__/review-11-route-access.test.ts` and `apps/api/src/modules/software/__tests__/review-11-core-access.test.ts`) is one reviewer's fixes for its own findings on commit `5f507359`. Read `plans/software-understanding/reports/review-11-report.md` (its findings and claims, not facts) and `plans/software-understanding/briefs/11-people-and-projects.md` (the task). Nobody has reviewed these fixes yet. This is access-control code: a private project must never leak, and nothing may fail open.

## Review
1. Each finding B1–B18 and S1–S9: is the fix right for every caller and every route, not only the new test? Look for any project-reading or project-writing route still unguarded, and any list still filtered after the query (counts, pagination, cursors).
2. Fail-closed everywhere: an actor with no resolved directory identity, `memberType` undefined, a missing organization, an unknown agent session, or an agent with no launcher must never read or write a private project or shared records. Check `canReadSharedScope` in `apps/api/src/modules/software/project-access.ts`: `if (!actor) return true` and `memberType !== undefined` treat a missing identity as a member. Is every caller's actor resolved through `ensureDirectoryIdentity` first? If not, fix it so it fails closed.
3. Code quality (the owner rejects test-shaped production code). Fix each of these in `project-access.ts`, changing the test mocks instead where a branch exists only for a mock:
   - `evaluateResolvedProjectAccess`: the `prisma.projectMember?.findMany` / `findFirst` / `null` branches and the `row.projectId` post-filter. Use one `findMany` query.
   - `ensureDirectoryIdentity`: the `prisma.tenant?.findUnique` guard and the "pure in-process unit test mock" fallback that returns `memberType: 'member'`.
   - `attachOrganizationProjectScope`: the `isBareService` fast path, which repeats the actor-resolution rules header by header. Keep one source of truth (`resolveProjectActor`). Keep the fast path only if it is needed, and only by reusing that logic.
   - `resolveAgentLauncher`: the execution lookup is no longer scoped by `tenantId`. Keep it scoped, and fail closed when an explicit `x-876-agent-session` is not found in this tenant.
   - `canReadSharedScope` sits in the middle of the import block. Move it below the imports.
   - `ROSTER_ROLE_RANK`, `validRosterRole` and `pickStrongestValidRosterRole` belong with `PROJECT_ROSTER_ROLES` in `apps/api/src/modules/projects/project-roster.ts`; reuse it from both places that rank roles.
   - Across the 55 files: duplicated guard helpers, a second way of doing what an existing guard does, dead code, unclear names. Follow `AGENTS.md` and `.agents/rules/code/index.md`.
4. `apps/api/scripts/merge-comm-cloud-into-proj.ts` (S7): renaming colliding records (`context: 'comm'`, a `code` or `key` prefix) must be deterministic and idempotent, and must lose no data on a second run.
5. The migration `20261127010000_one_project_roster` change: safe on live data, and the existing lead is never downgraded.

Findings: Blocker, Should fix, Nit, with file:line and a failure scenario. Write them to the report as you go.

## Fix
Fix every Blocker and Should fix, each with a test that fails first. Never delete, skip or loosen a test. Then run:
- the unit suites the report lists (both `review-11-*` files, `project-access.test.ts`, and the 24 module suites);
- `project-access-matrix.integration.test.ts` and `merge-comm-cloud-into-proj.integration.test.ts`, on `127.0.0.1:55444/projects_test`, exactly as the report runs them;
- `pnpm check:database`;
- the API typecheck: `NODE_OPTIONS=--max-old-space-size=6144 eight76 heavy --class check --key projects-api:typecheck -- pnpm --filter @876/projects-api exec tsc --noEmit`. The baseline is 246 errors at `5f507359`; the result must add none. If the host stays busy, say so in the report; never bypass `eight76 heavy`.

Every heavy command goes through `eight76 heavy`, one at a time, with `--maxWorkers=1` and `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`. Make no MCP writes, no commits, no Git state changes, no pushes or deploys. Never `.env`, `migrate dev`, `db push` or `reset`. Work through the whole task in this run, and write the report before you stop.

Report: `plans/software-understanding/reports/review-11-fixes-report.md`. Start with a verdict line, then the findings, the fixes with their tests, and the commands with their real results.

End with the 876 report line from your prompt.
