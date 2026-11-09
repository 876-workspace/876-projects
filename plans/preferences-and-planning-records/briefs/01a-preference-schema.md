# Phase 1a: Preference schema, user scope and revisions

Size: S. Worker: Gemini (agy2). Parent: `briefs/01-preference-registry.md`, sections "Scopes and resolution" (first bullet only) and "Writes, revisions, audit and permissions" (first two bullets only).

## Goal

The database and SDK types support a `user` scope, a revision number on every stored preference, and an audit table. Proven by the migration file, regenerated Prisma client and passing SDK type tests.

## Context

- `apps/api/prisma/schema/preference.prisma` holds one model, `PreferenceValue`, mapped to table `preference_values`. Its columns are listed in the parent brief.
- The original migration `apps/api/prisma/migrations/20261108091000_preference_values/migration.sql` created the table with a CHECK constraint named `preference_values_scope_type_check` that allows only `'organization', 'team', 'project'`. **That constraint must be replaced**, or user rows will be rejected.
- `sdk/src/types/preferences.ts` defines `preferenceScopeTypeSchema`, `PREFERENCE_SCOPE_RANK`, `preferenceValueSchema`, `preferenceSourceSchema`, `resolvedPreferenceSchema`, `preferenceContextSchema`, `preferenceWriteInputSchema`, `preferenceDeleteInputSchema`.

## Scope

You may change only:

- `apps/api/prisma/schema/preference.prisma`
- `apps/api/prisma/migrations/20261109120000_preference_user_scope_revisions/migration.sql` (new)
- `sdk/src/types/preferences.ts`
- `sdk/src/types/preferences.test.ts` (new)
- generated Prisma client output (by running the generate command only)

## Steps

1. **Prisma model.** In `apps/api/prisma/schema/preference.prisma`:
   - Add `revision Int @default(1)` to `PreferenceValue`, after `locked`.
   - Update the model's doc comment: the first line becomes `/// Scoped overrides for typed preferences (organization, team, project or user).` Keep the other comment lines.
   - Add this model below it, exactly:

```prisma
/// One row per preference set or clear, written in the same transaction.
model PreferenceAudit {
  id             String  @id
  organizationId String  @map("organization_id")
  key            String
  scopeType      String  @map("scope_type")
  scopeId        String  @map("scope_id")
  action         String
  previousValue  Json?   @map("previous_value")
  value          Json?
  locked         Boolean @default(false)
  revision       Int
  actorUserId    String? @map("actor_user_id")
  actorAppId     String? @map("actor_app_id")
  createdAt      BigInt  @map("created_at")

  @@index([organizationId, key, createdAt])
  @@index([organizationId, scopeType, scopeId])
  @@map("preference_audits")
}
```

2. **Migration.** Create `apps/api/prisma/migrations/20261109120000_preference_user_scope_revisions/migration.sql` with exactly:

```sql
-- Preferences: user scope, revision counter and audit history.
ALTER TABLE "preference_values" DROP CONSTRAINT "preference_values_scope_type_check";
ALTER TABLE "preference_values" ADD CONSTRAINT "preference_values_scope_type_check"
  CHECK ("scope_type" IN ('organization', 'team', 'project', 'user'));
ALTER TABLE "preference_values" ADD COLUMN "revision" INTEGER NOT NULL DEFAULT 1;

CREATE TABLE "preference_audits" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "scope_type" TEXT NOT NULL,
  "scope_id" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "previous_value" JSONB,
  "value" JSONB,
  "locked" BOOLEAN NOT NULL DEFAULT false,
  "revision" INTEGER NOT NULL,
  "actor_user_id" TEXT,
  "actor_app_id" TEXT,
  "created_at" BIGINT NOT NULL,
  CONSTRAINT "preference_audits_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "preference_audits_action_check" CHECK ("action" IN ('set', 'clear'))
);

CREATE INDEX "preference_audits_organization_id_key_created_at_idx"
  ON "preference_audits"("organization_id", "key", "created_at");
CREATE INDEX "preference_audits_organization_id_scope_type_scope_id_idx"
  ON "preference_audits"("organization_id", "scope_type", "scope_id");
```

Check first that no migration folder sorts after `20261109120000`. Run `ls apps/api/prisma/migrations | tail -3`. If one does, stop and report.

3. Run `pnpm --filter @876/projects-api generate`. It must succeed.

4. **SDK types.** In `sdk/src/types/preferences.ts`, make exactly these changes:
   - `preferenceScopeTypeSchema` becomes `z.enum(['organization', 'team', 'project', 'user'])`.
   - `PREFERENCE_SCOPE_RANK` becomes `{ organization: 0, team: 1, project: 2, user: 3 }`. Update its comment to `/** Narrowest scope wins; index is the precedence rank. A broader lock still wins. */`.
   - `preferenceValueSchema`: add `revision: z.number().int().positive(),` after `locked`.
   - `preferenceSourceSchema` becomes `z.enum(['default', 'organization', 'team', 'project', 'user'])`.
   - `resolvedPreferenceSchema`: add `revision: z.number().int().positive().nullable(),` and `enforced: z.boolean(),` after `lockedBy`. Add the comment `/** Revision of the winning stored value; null when the default applies. */` above `revision`.
   - `preferenceContextSchema`: add `userId: z.string().min(1).optional(),` and `keys: z.array(z.string().min(1)).max(100).optional(),`.
   - `preferenceWriteInputSchema`: add `expectedRevision: z.number().int().nonnegative().optional(),` after `locked`. Add the comment `/** Optimistic concurrency: the revision you read; 0 when you expect no stored value. */` above it.
   - `preferenceDeleteInputSchema`: add `expectedRevision: z.number().int().positive().optional(),`.
   - Add and export:

```ts
export const preferenceAuditSchema = z.object({
  id: z.string(),
  organizationId: z.string(),
  key: z.string(),
  scopeType: preferenceScopeTypeSchema,
  scopeId: z.string(),
  action: z.enum(['set', 'clear']),
  previousValue: z.unknown().nullable(),
  value: z.unknown().nullable(),
  locked: z.boolean(),
  revision: z.number().int().positive(),
  actorUserId: z.string().nullable(),
  actorAppId: z.string().nullable(),
  createdAt: z.number().int(),
})
export type PreferenceAudit = z.infer<typeof preferenceAuditSchema>
```

5. Do **not** change `sdk/src/preferences/resolver.ts` in this brief. It will fail to compile its return value against the new `resolvedPreferenceSchema` fields (`revision`, `enforced`). That is expected, and brief 01b fixes it. Do not "fix" it here.

## Tests to write

`sdk/src/types/preferences.test.ts`, with these cases:

- `preferenceScopeTypeSchema` accepts `user` and rejects `system`.
- `PREFERENCE_SCOPE_RANK.user` is greater than `PREFERENCE_SCOPE_RANK.project`.
- `preferenceWriteInputSchema` accepts `{ scopeType: 'user', scopeId: 'u1', value: 1, expectedRevision: 0 }` and rejects `expectedRevision: -1`.
- `preferenceAuditSchema` parses a full `set` row and rejects `action: 'update'`.

## Done when

- The migration file exists with the SQL above, and the Prisma model matches it. Command: `pnpm --filter @876/projects-api generate` exits 0.
- `pnpm --filter @876/projects exec vitest run src/types/preferences.test.ts` passes.
- `git diff --stat` shows only the files in Scope (plus generated client files).

## Not in this brief

Resolver changes and the catalog (01b). API service, permissions and audit writes (01c). MCP (01d).

## Report

`plans/preferences-and-planning-records/reports/01a-preference-schema-report.md`, using the shared rules §8 template. Under "Notes for the orchestrator", note that `resolver.ts` is expected to have type errors until 01b.
