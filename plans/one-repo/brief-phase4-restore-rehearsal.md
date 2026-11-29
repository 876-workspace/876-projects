# PROJ-188 Phase 4: rehearse the candidate against an isolated hostbox restore

Work in `/root/projects/876-projects` on branch `feat/proj-188-one-open-source-repo` (HEAD `d03e4990`). Do not commit, push, deploy or touch any live service. Read `plans/one-repo/plan.md` ("Merge the migration history safely", steps 2–4) and `plans/one-repo/phase2-migration-rehearsal.md` first; follow the same method.

## Goal
Prove the candidate's migrations and app behave correctly on a restore of today's real hostbox Projects database.

## Steps
1. On `hostbox` (ssh, read-only): find the live Projects DB name from its units/env. Copy the newest `/var/backups/postgres/<date>/<projects db>.dump` to hz-main under `/root/scratch/proj188-restore/` (create it). Never run writes on hostbox.
2. On hz-main, restore into a disposable Docker PostgreSQL 18 container (cap it with `--memory 1g`, bind 127.0.0.1 only). Run every heavy command through `eight76 heavy` like Phase 2 did.
3. Read the restored `_prisma_migrations`; compare names/checksums/finished/rolled_back against the candidate inventory. Expect the seven hosted migrations already applied and only the approved `20261013060000_project_identity` checksum exception.
4. With `PROJECTS_SCHEMA_EXTENSIONS_DIR` unset and both DB URL vars pointing only at the disposable DB: `migrate status`, `db:deploy`, `migrate status`, `db:deploy` again. Expect zero applied, the expected seed warning only, and a no-op repeat.
5. Compare before/after: row counts of all public tables, the existing project identity (`manual_identity`) values, and schema dump vs the Phase 2 candidate dump (note any legitimate data-only differences).
6. Start the candidate API against the restore (memory-capped, local port) and exercise a read and a write for Customers, Delivery Library, Time and Finance; also a scoped denial. Then confirm the old app artifact's schema compatibility if feasible; if not feasible, say why.
7. Tear down: remove the container, the dump copy and `/root/scratch/proj188-restore/`, and any process you started.

## Report
Write `plans/one-repo/phase4-restore-rehearsal.md` in the style of `phase2-migration-rehearsal.md`: inputs (backup date, dump sha256, candidate SHA), commands, a results table, observed warnings, and a clear verdict: PASS or BLOCKED with reasons. If memory kills a step, record it and the partial results rather than retrying endlessly.
