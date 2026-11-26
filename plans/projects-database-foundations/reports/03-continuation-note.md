# Continuation note: database phase 3 (2026-11-26 07:10 UTC)

Who: agy session (Claude Opus, medium) in `/root/projects/876-projects`, branch `feature/software-understanding`, while the orchestrator's usage is out. Owner asked to finish an in-progress phase for later review. 876 presence setup skipped at the owner's request.

## Phase picked
Database phase 3, tenant keys and indexes (`briefs/03-tenant-keys-and-indexes.md`, launch note `briefs/03-launch.md`). The earlier worker stopped about 22:58 UTC on 25 November: all six subject migrations, schema, code and the tenant-keys test are in the working tree, but the report ends with "see the final table" and "What is left" that were never written, and a seventh migration `20261126070000_tenant_keys_one_to_one` was added after the last report update and is not described.

## What I will do (same rules as `03-launch.md`)
- Local databases only (127.0.0.1:55444 and :55438); no MCP calls, no commits, no Git state changes, no pushes, no deploys, no `migrate dev`/`db push`/`reset`, no container stops.
- Review migration 07 and check the migrations match the schema (`prisma migrate diff` migrations → schema on a scratch shadow copy).
- Run the Brief's checks one at a time: `pnpm check:database`, `prisma validate`, tenant-keys test, the database suites (`--maxWorkers=1`), the API typecheck (6 GB heap; 248 known errors, add none).
- Fix only what this phase broke; never delete, skip or loosen a test.
- Finish `03-tenant-keys-and-indexes-report.md` (migration 07, suite results, what is left) and write `03-session-report.md` for the orchestrator.
- Leave the commit, the runbook status and the plan import to the orchestrator.
