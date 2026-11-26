# Review of Phase 8 (commit b3e44d9f), then three fixes

Work in `/root/projects/876-projects`, branch `feature/software-understanding`. Read `briefs/00-shared-rules.md`, `briefs/08-daily-review.md`, decisions D02, D11 and D12, and `reports/08-daily-review-report.md` (claims, not facts).

## 1. Review `git show b3e44d9f`
Write findings to the report as you go. Check these first:
- Can an agent, a worker credential or another organization lower a risk, set `reviewed`, answer, defer or "surprise", or see another project's changes?
- Does a private project, or a project the caller cannot read, appear anywhere: Review page, inbox item, Worth reading links, counts, the notify cron?
- Did any existing test get deleted, skipped or loosened?
- Is anything outside the Brief's scope?
Findings: Blocker, Should fix, Nit, each with file:line and a failure scenario.

## 2. Fix
- Every Blocker and Should fix you found.
- **Risk floor without an entity.** `apps/api/src/modules/behaviour/behaviour.risk.ts` `evaluateBehaviourRiskFloor` reads only the entity, its bound paths and the statement. A change attached to neither gets no floor, so an agent can file a money change as low risk. Also scan the change's own summary, before and after text. When a change has neither an entity nor a statement, it needs review. Test both cases.
- **Should fix 3 and Nit 4 in `reports/review-01-03-2-report.md`**: list statement, example and transition bindings in `listBindings` and in the module detail, so a stale one can be found and reviewed; and use `JSON.stringify` for the transition duplicate key. Test each.

Do not edit `apps/api/prisma/`, `apps/api/src/modules/{teams,projects}`, `apps/api/src/modules/software/project-access.ts`, `apps/api/src/http/person-attestation.ts`, `sdk/src/types/providers.ts` or `sdk/src/teams/`. A Phase 11 worker is changing access and schema in this tree, and another worker owns `apps/api/src/modules/delivery/delivery.policy-*`. Leave their files alone.

Make no MCP calls, no commits, no Git state changes, no pushes or deploys. Databases only: `export PROJECTS_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test PROJECTS_DIRECT_DATABASE_URL=$PROJECTS_DATABASE_URL`; never `.env`; never `migrate`, `db push` or `reset`. Run checks one at a time through `eight76 heavy` with `--maxWorkers=1` and `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`: the behaviour, software, docs and automation API folders, `src/features/daily-review`, and the `apps/api` typecheck (`NODE_OPTIONS=--max-old-space-size=6144`; report the count, and add no error in files you touch). Never delete, skip or loosen a test.

Report: `reports/review-08-report.md`. Start with a verdict line, then the findings, then each fix with its test, then commands with their real results.

End with the 876 report line from your prompt.
