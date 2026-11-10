---
brief: 01a-preference-schema
status: complete
result: Added user scope, revision counter, and audit table to the database schema and SDK preference types with unit tests.
worker:
  harness: agy
  account: agy2
  model: gemini-3.8-flash-high
  effort: high
started: 2026-11-09T16:02:34Z
ended: 2026-11-09T16:05:45Z
attempt: 1
---

# Phase 1a report: Preference schema, user scope and revisions

## Outcome

Complete. The database schema in Prisma now models `revision` on `PreferenceValue` and introduces the `PreferenceAudit` model for recording preference sets and clears. Migration `20261109120000_preference_user_scope_revisions` drops and recreates the scope check constraint to allow `user` scope, adds the `revision` column with default 1, and creates the `preference_audits` table with appropriate indexes and action checks. The Prisma client was regenerated successfully. SDK types in `sdk/src/types/preferences.ts` now support `'user'` scope, updated precedence rank, revision tracking, enforced status, optional userId/keys in context, and optimistic concurrency `expectedRevision` on write and delete inputs, along with `preferenceAuditSchema` and `PreferenceAudit`. Unit tests in `sdk/src/types/preferences.test.ts` verify the scope type schema, rank order, write input validation, and audit schema parsing.

## Changes

| Path                                                                                      | Change                                                                                                                                                                                                                                                                                                 |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/api/prisma/schema/preference.prisma`                                                | Added `revision` field to `PreferenceValue`, updated doc comment, and added `PreferenceAudit` model.                                                                                                                                                                                                   |
| `apps/api/prisma/migrations/20261109120000_preference_user_scope_revisions/migration.sql` | Migration to update `preference_values_scope_type_check` constraint with 'user', add `revision` column, and create `preference_audits` table with indexes.                                                                                                                                             |
| `sdk/src/types/preferences.ts`                                                            | Updated `preferenceScopeTypeSchema`, `PREFERENCE_SCOPE_RANK`, `preferenceValueSchema`, `preferenceSourceSchema`, `resolvedPreferenceSchema`, `preferenceContextSchema`, `preferenceWriteInputSchema`, `preferenceDeleteInputSchema`, and added/exported `preferenceAuditSchema` and `PreferenceAudit`. |
| `sdk/src/types/preferences.test.ts`                                                       | Added unit tests verifying `user` scope in `preferenceScopeTypeSchema`, precedence ranking, `expectedRevision` validation on `preferenceWriteInputSchema`, and `preferenceAuditSchema` validation.                                                                                                     |

## Contracts added or changed

- DB Table: `preference_audits` (columns: `id`, `organization_id`, `key`, `scope_type`, `scope_id`, `action`, `previous_value`, `value`, `locked`, `revision`, `actor_user_id`, `actor_app_id`, `created_at`; constraint `preference_audits_action_check` for `'set', 'clear'`)
- DB Column: `preference_values.revision` (INTEGER NOT NULL DEFAULT 1)
- DB Constraint: `preference_values_scope_type_check` updated to allow `'organization', 'team', 'project', 'user'`
- Types / Schemas:
  - `preferenceScopeTypeSchema`: added `'user'`
  - `PREFERENCE_SCOPE_RANK`: added `user: 3`
  - `preferenceValueSchema`: added `revision: z.number().int().positive()`
  - `preferenceSourceSchema`: added `'user'`
  - `resolvedPreferenceSchema`: added `revision: z.number().int().positive().nullable()`, `enforced: z.boolean()`
  - `preferenceContextSchema`: added `userId: z.string().min(1).optional()`, `keys: z.array(z.string().min(1)).max(100).optional()`
  - `preferenceWriteInputSchema`: added `expectedRevision: z.number().int().nonnegative().optional()`
  - `preferenceDeleteInputSchema`: added `expectedRevision: z.number().int().positive().optional()`
  - `preferenceAuditSchema` / `PreferenceAudit`: new schema and type

## Decisions taken and deviations

none

## Verification

| Command                                                                                     | Result                                                                     | Observed / not run / could not run here |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | --------------------------------------- |
| `ls apps/api/prisma/migrations \| tail -3`                                                  | Checked existing migrations; latest was `20261109010000_execution_notices` | Observed                                |
| `pnpm --filter @876/projects-api generate`                                                  | Generated Prisma Client (7.9.1) successfully                               | Observed                                |
| `pnpm exec prettier --write sdk/src/types/preferences.ts sdk/src/types/preferences.test.ts` | Formatted without issues                                                   | Observed                                |
| `pnpm exec eslint sdk/src/types/preferences.ts sdk/src/types/preferences.test.ts`           | Passed with 0 errors/warnings                                              | Observed                                |
| `pnpm --filter @876/projects exec vitest run src/types/preferences.test.ts`                 | 4 tests passed (100%)                                                      | Observed                                |

## Out-of-scope edits

none

## Not done

none

## Notes for the orchestrator

`sdk/src/preferences/resolver.ts` is expected to have type errors against `resolvedPreferenceSchema` (`revision`, `enforced`) until brief 01b updates the resolver implementation.

## Orchestrator review (attempt 1)

Verdict: accepted
Fixes: none
Checks: `pnpm exec vitest run src/types/preferences.test.ts` (sdk) — 4 passed — observed; diff read against brief scope — in scope
Notes for later briefs: resolver type errors expected until 01b.
