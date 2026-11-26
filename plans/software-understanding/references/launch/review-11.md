# Review of Phase 11 (commit 5f507359), then fixes

Work in `/root/projects/876-projects`, branch `feature/software-understanding`. Read `briefs/00-shared-rules.md`, `briefs/11-people-and-projects.md`, decisions 0010 (four kinds of truth, `.agents/adr/0010-*.md`) and 0013 (project visibility, `.agents/adr/0013-*.md`), and `reports/11-people-and-projects-report.md` (claims, not facts).

## 1. Review `git show 5f507359` (190 files)
This phase changed who can read and write what across the whole API, so access is the review. Write findings to the report as you go. Start here:
- `apps/api/src/modules/software/project-access.ts` (the one access function), `apps/api/src/modules/projects/project-roster.ts`, `apps/api/src/modules/delivery/delivery.access.ts`, `apps/api/src/http/person-attestation.ts`, `apps/api/src/http/session-auth.ts`, `apps/api/src/providers/identity/local.ts`. Can a guest, a project viewer, a member of another organization, an agent credential or a service key read or write a private project, or learn that it exists? Does any path fail open (missing actor, missing organization, unknown role, a directory lookup that errors)? The report says legacy roster rows without a role are treated as `viewer`, "readable": check that this cannot expose a private project.
- Every route file the commit touched: does each one call the access function before it reads or writes, and does every list, search, count, export and notification filter hidden projects? Name any route that does not.
- `apps/api/src/http/__tests__/project-access-matrix.integration.test.ts`: is it generated from the real route list, and does it cover every reading surface the Brief names? Name the surfaces it misses.
- The migration `apps/api/prisma/migrations/20261127010000_one_project_roster/`: would it fail on live data, does it lose any collaborator row, and does it keep tenant keys? (`pnpm check:database` must stay at its baseline.)
- `apps/api/src/scripts/merge-comm-cloud-into-proj.ts`: dry run by default; old keys keep resolving; nothing is deleted; idempotent.
- Deleted, skipped or loosened tests; scope beyond Brief 11.
Findings: Blocker, Should fix, Nit, each with file:line and a failure scenario.

## 2. Fix
Every Blocker and Should fix, each with a test that fails before the fix. No other worker is editing this tree.

Make no MCP calls, no commits, no Git state changes, no pushes or deploys. Databases only: `export PROJECTS_DATABASE_URL=postgresql://postgres:localtest@127.0.0.1:55444/projects_test PROJECTS_DIRECT_DATABASE_URL=$PROJECTS_DATABASE_URL`; never `.env`; never `migrate dev`, `db push` or `reset`. The `*-db` suites use `127.0.0.1:55438`. Run checks one at a time through `eight76 heavy`, with `--maxWorkers=1` and `env -u PROJECTS_EXECUTION_ID -u PROJECTS_PARENT_EXECUTION_ID`: the access matrix suite, then the API folders you touch, then the `apps/api` typecheck (`NODE_OPTIONS=--max-old-space-size=6144`; 246 errors at 5f507359; add none). Another worker uses the host's memory; if a heavy check is refused, wait and retry; never bypass it. Never delete, skip or loosen a test.

Report: `reports/review-11-report.md`. Start with a verdict line, then the findings, each fix with its test, and the commands with their real results.

End with the 876 report line from your prompt.
