# Phase 5a: Brief size and parent/child composition

Size: M. Worker: Gemini (agy2). Parent: `briefs/05-briefs-and-context.md`, sections "Schema (05a)" and "MCP (05a)". Depends on Phase 04 (accepted).

## Goal

Briefs carry a size and an optional parent Brief with cited section headings, validated so that a parent is in the same Run and never creates a cycle. Agents can set both through `briefs_create` and `briefs_update`. Proven by the API and MCP tests below.

## Context

- Prisma `Brief` (`delivery.prisma` ~307). Its existing self relation `BriefLineage` (`predecessor`/`successors`) is the model for the new `BriefComposition` relation.
- `Execution` (`delivery.prisma` ~401).
- `createBriefBodySchema` (~685) and `updateBriefBodySchema` (~724) in `delivery.schemas.ts`.
- `createBrief(organizationId, runId, body)` (~396) and `updateBrief(organizationId, briefId, body)` (~543) in `delivery.plan-service.ts`. Read both fully: they validate the predecessor, executions and scope overlap. Follow how `predecessorBriefId` is validated for the new parent check.
- `delivery.repository.ts`: `createBrief(params)` (~800), `updateBrief` (~931), `retrieveBrief(tenantId, id)`.
- Serializer: `serializeBrief` (find it in `delivery.serializers.ts`) and the `BriefRow` type.
- SDK `briefSchema` (`sdk/src/types.ts` ~4622), `CreateBriefInput`, `UpdateBriefInput`. Size enum: `briefSizeSchema` from `@876/projects/preferences` (01b, `sdk/src/preferences/catalog.ts`). Import it into `types.ts` the way other cross-module schemas are imported; if that creates a cycle, declare `z.enum(['small', 'medium', 'large'])` locally and note it.
- MCP: `briefsCreateSchema` and `briefsUpdateSchema` in `mcp/src/schemas.ts` (~2960); `briefs_create` and `briefs_update` registrations in `mcp/src/tool-definitions.ts` (~1347, ~1373).
- Texts: `guidance/tools.md` §Phase 05; `guidance/errors.md` (`projects/brief-parent-invalid`).
- Migration timestamp: `20261109160000_brief_composition` (check that nothing later exists).

## Scope

You may change only: `delivery.prisma` (`Brief` and `Execution`), the new migration, `delivery.schemas.ts` (brief body schemas), `delivery.plan-service.ts` (`createBrief`, `updateBrief`), `delivery.repository.ts` (brief create, update and one new read), `delivery.serializers.ts` (brief), `apps/api/src/http/errors.ts`, `sdk/src/types.ts` (brief schema and inputs), `mcp/src/schemas.ts`, `mcp/src/tool-definitions.ts` (two descriptions), and tests.

## Steps

1. **Prisma.**
   - `Brief` gains:
     - `size String?`
     - `parentBriefId String? @map("parent_brief_id")`
     - `parentSections String[] @default([]) @map("parent_sections")`
     - `snapshot Json?`
     - `parent Brief? @relation("BriefComposition", fields: [parentBriefId], references: [id], onDelete: SetNull)`
     - `children Brief[] @relation("BriefComposition")`
     - `@@index([tenantId, parentBriefId])`
   - `Execution` gains `briefSnapshot Json? @map("brief_snapshot")`.
   - Migration SQL, matching the Prisma names:

```sql
ALTER TABLE "projects_briefs" ADD COLUMN "size" TEXT,
  ADD COLUMN "parent_brief_id" TEXT,
  ADD COLUMN "parent_sections" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "snapshot" JSONB;
ALTER TABLE "projects_briefs" ADD CONSTRAINT "projects_briefs_size_check"
  CHECK ("size" IS NULL OR "size" IN ('small', 'medium', 'large'));
ALTER TABLE "projects_briefs" ADD CONSTRAINT "projects_briefs_parent_brief_id_fkey"
  FOREIGN KEY ("parent_brief_id") REFERENCES "projects_briefs"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "projects_briefs_tenant_id_parent_brief_id_idx" ON "projects_briefs"("tenant_id", "parent_brief_id");
ALTER TABLE "projects_executions" ADD COLUMN "brief_snapshot" JSONB;
```

   Check the existing predecessor foreign key's naming in an earlier migration (`grep -rn "predecessor_brief_id" apps/api/prisma/migrations`) and match its style. Run generate.
2. **Error** `projects/brief-parent-invalid` (422) with the exact message.
3. **Body schemas.**
   - Both create and update gain:
     - `size: z.enum(['small', 'medium', 'large']).nullable().optional()`
     - `parentBriefId: z.string().trim().min(1).nullable().optional()`
     - `parentSections: z.array(z.string().trim().min(1).max(200)).max(20).optional()`
   - Create also gains `.refine((b) => !b.parentSections?.length || b.parentBriefId, { message: 'parentSections require parentBriefId.', path: ['parentSections'] })`. On update, apply the same rule against the stored `parentBriefId`, in the service.
4. **Repository**: `create` and `update` pass the three fields. Add `retrieveBriefParentChain(tenantId, briefId, maxDepth = 10): Promise<string[]>`, which follows `parentBriefId` upward and returns the ids.
5. **Validation** `assertBriefParent(tenantId, runId, briefId | null, parentBriefId)` in `delivery.plan-service.ts`:
   - the parent exists, is in the tenant, and has `runId === runId`;
   - `parentBriefId !== briefId`;
   - on update, `briefId` is not in `retrieveBriefParentChain(tenantId, parentBriefId)`.

   Otherwise return `projects/brief-parent-invalid`. Call it in `createBrief` (with `briefId` null) and in `updateBrief` when `parentBriefId` is in the body and non-null.
6. **Immutability**: `size`, `parentBriefId` and `parentSections` join the fields that cannot change once the Brief has an Execution. Find how `bodyMarkdown` and `kind` are guarded in `updateBrief` and add the three keys to the same check.
7. **Serializer and SDK**: `briefSchema` gains `size: z.enum(['small', 'medium', 'large']).nullable().default(null)`, `parentBriefId: z.string().nullable().default(null)`, `parentSections: z.array(z.string()).default([])`. Do **not** expose `snapshot` in `briefSchema` (05b adds it to brief context only). Input types gain the three fields.
8. **MCP**: replace the two descriptions, and add the three parameters with their `tools.md` descriptions to `briefsCreateSchema` and `briefsUpdateSchema`. Make sure the handlers pass them through. Check `handleBriefsCreate` and `handleBriefsUpdate`; if they pick fields explicitly, add the three.

## Tests to write

1. Create with `size: 'small'`, a parent in the same Run and `parentSections: ['Contracts']` succeeds and serializes the three fields.
2. A parent in another Run → `projects/brief-parent-invalid`. The Brief as its own parent → invalid. A cycle on update (A parent of B; update A to have parent B) → invalid.
3. `parentSections` without a parent → a validation error.
4. Changing `size` after an Execution exists → `projects/brief-immutable`.
5. MCP: the descriptions equal the `tools.md` strings, and the parameters are passed through.

## Done when

- Generate exits 0. Observed.
- `pnpm --filter @876/projects-api exec vitest run <brief service tests>` passes. Observed.
- `pnpm --filter @876/projects-mcp exec vitest run <touched tests>` passes, and the MCP typecheck is clean. Observed.

## Not in this brief

Snapshots (05b). Context blocks (05c). Size routing limits (Phase 06).

## Report

`plans/preferences-and-planning-records/reports/05a-brief-size-and-parent-report.md`.
