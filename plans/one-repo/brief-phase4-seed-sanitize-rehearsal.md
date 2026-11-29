# PROJ-188 Phase 4: sanitize the historical seed and re-rehearse the restore

Work in `/root/projects/876-projects` on `feat/proj-188-one-open-source-repo`. Do not commit, push, deploy or write on hostbox. Read `plans/one-repo/phase4-restore-rehearsal.md` (the BLOCKED result), `plan.md` "Merge the migration history safely" step 2, and `publication-inventory.md` lines 110–120 and 270–276.

## 1. Sanitize
- In `apps/api/prisma/migrations/20261013060000_project_identity/migration.sql`, delete lines 6–9 only, keeping lines 1–5 byte-identical (blank line 5 stays), exactly as the inventory specifies.
- `sha256sum` must equal `2534dda3ffd905bdfa547feb098ee6fbca0c639d068c05ba75d0920d3557f8f5`. If not, stop and report.
- Search the candidate for any migration manifest, checksum list, preflight or test that pins this file's checksum (`f5ef9337…`) and update it to the approved exception: accept the old checksum only for this migration name on databases that already applied it, the new one for fresh databases; anything else fails. If no preflight exists yet, add the smallest one next to the existing migration tooling (`apps/api/scripts/` or the deploy scripts), with a unit test.

## 2. Re-rehearse
Repeat the restore rehearsal from `brief-phase4-restore-rehearsal.md` steps 1–5 and 7 (the API checks already passed; skip step 6) on hz-main, with one addition: before deploying, set a non-null `manual_identity` on one restored project and confirm that it survives unchanged. Expect Prisma 7.9.1 to report only the modified-migration warning for this one migration, apply nothing, leave ledger rows unchanged, and make the repeat deploy a no-op. Also run a fresh empty-database deploy and confirm the ledger records the sanitized checksum. Run the preflight against both databases.

## Report
Append a "Re-rehearsal with sanitized seed" section to `plans/one-repo/phase4-restore-rehearsal.md` and update its verdict line to PASS or BLOCKED. List every changed file. Clean up everything you started.
