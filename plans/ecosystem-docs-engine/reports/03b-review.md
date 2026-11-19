# Phase 3b review

Verdict: **fix needed** (one Medium, two Low). Reviewed the migration, `docs/__tests__/docs.project-config.test.ts` and the `module-state.test.ts` diff. I re-ran `docs.project-config.test.ts` and `module-state.test.ts` (2 files, 17 tests, pass).

No runtime default was changed. The worker's claim holds: `documentation` is `enabledByDefault: true` (`sdk/src/settings-catalog.ts:8`) and `docs.approval` defaults to `'off'` in the SDK preference catalog. No other module default was changed.

## Findings

### F01 Medium: the migration deletes explicit enabled rows
`apps/api/prisma/migrations/20261119010718_docs_default_on/migration.sql:7-9`

- **Problem:** `DELETE ... WHERE "module" IN ('documentation','software') AND "is_enabled" = TRUE` removes explicit settings.
  - It erases `updated_by`, `created_at` and `updated_at` for every org that ever toggled docs on.
  - It also deletes the legacy `software` rows. `module-state.service.ts:25` and `settings-catalog.ts:21` read those rows as the legacy docs gate.
  - It only works because absence currently resolves to enabled. If `enabledByDefault` later changes, those orgs silently lose docs.
  - The brief asks for enabling rows "that have no explicit setting", not for removing rows that are set.
  - It is idempotent but destructive. Rows with `is_enabled = FALSE` are correctly kept, and no other module is touched.
- **Fix:** delete lines 1-9 (the `DELETE` statement and its comment block 3-6). Do not replace it with an `INSERT` or `UPDATE` on `projects_organization_modules`. Keep the header comment and renumber the remaining comments. The org table needs no change because absence already means enabled.

### F02 Low: the local-modules insert is not tested and its legacy-`software` clause is unexplained
`migration.sql:14-30`

- **SQL check:** the columns (`"organizationId"`, `"key"`, `"enabled"`) match `local-providers.prisma:68-73` and the `20261025120000_local_providers` DDL. `ON CONFLICT ("organizationId","key")` matches the composite primary key. The statement is idempotent. It touches only `documentation` and skips orgs that explicitly disabled `software`.
- **Problem:** no test or dry-run proves this statement.
- **Fix:** add a comment above line 14: `-- Rows are inserted for local orgs only; org tables are untouched.` Then run once against a scratch database: `pnpm --filter ./apps/api exec prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema --shadow-database-url <scratch>`. Paste the result into the report. If no scratch DB exists, state that in the report as unverified.

### F03 Low: the tests only describe current behaviour, and one assertion is vacuous
- `module-state.test.ts` diff, the `for` loop over `client-portal`, `delivery`, `time-tracking` and `project-finance` asserting `optional: true`.
- `docs/__tests__/docs.project-config.test.ts:1-332`.
- **Problems:**
  - `optional: true` holds for every module except `projects` and `issues`, so the loop can never fail on a default change.
  - Despite the filename, most of this file tests `docs.units.repository.writeBatch`. The `publishBatch` mock is asserted, but only the `approvalEnabled` argument is checked, not that `preferences.resolveForProject` was called with `docs.approval`.
  - The default `'off'` assertion is real, because it goes through `PREFERENCE_CATALOG`.
- **Fix:**
  - In `module-state.test.ts`, replace the loop with `expect(row).toMatchObject({ module: moduleKey, optional: true, isEnabled: true })`. Add a comment noting that D07 does not yet require these modules to default off. The report states they currently default on.
  - In `docs.project-config.test.ts`, rename the `describe` to `'D07 docs defaults and project config'`, and add `expect(mocks.preferencesRepo.listValues).toHaveBeenCalled()` to the default-approval test.

### F04 Info (orchestrator decision, no code fix)
- The brief's step 2 command `pnpm --filter ./apps/api prisma validate` fails because there is no `prisma` script. The correct command is `pnpm --filter ./apps/api exec prisma validate`, which passes per the report.
- Correct the brief or runbook text.
- D07's "per project" wording does not match the org-scoped module model. The report's notes 1-3 raise this. Hosted Core entitlements are untouched and remain a Phase 7 concern.
