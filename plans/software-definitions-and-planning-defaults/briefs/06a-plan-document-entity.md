---
size: small
parent: 06-plan-documents
dependsOn:
  - 05-planning-folder-default-and-guide
scopePaths:
  - apps/api/prisma/schema/plans.prisma
  - apps/api/prisma/schema/tenant.prisma
  - apps/api/prisma/migrations
  - apps/api/src/platform/ids.ts
  - apps/api/src/modules/plans/plan-documents.repository.ts
  - apps/api/src/modules/plans/plan-documents.repository.test.ts
  - sdk/src/plans.ts
forbiddenPaths:
  - apps/api/src/modules/delivery
---

# Phase 6a: The Plan document entity

Size: S. Worker: Gemini Flash High. Parent: `06-plan-documents.md`. Depends on: Phase 5.

## Goal

A `PlanDocument` table exists with a repository that upserts by plan and path and reports whether anything changed. Proven by the repository test on the loopback database.

## Confirm first (orchestrator, before launch)

- The latest migration folder name; give this brief the exact timestamp.
- The id prefix convention in `apps/api/src/platform/ids.ts` (the entry for `plan` or `planPhase`); choose the prefix for `planDocument` here.
- How `Plan` relates to `Tenant` in `apps/api/prisma/schema/plans.prisma` and whether new models must be listed on `Tenant` in `tenant.prisma`.
- Whether timestamps on `Plan` are `BigInt` seconds.

## Contracts

```prisma
model PlanDocument {
  id          String @id
  tenantId    String @map("tenant_id")
  planId      String @map("plan_id")
  kind        String
  path        String
  title       String
  body        String
  contentHash String @map("content_hash")
  byteSize    Int    @map("byte_size")
  createdAt   BigInt @map("created_at")
  updatedAt   BigInt @map("updated_at")

  tenant Tenant @relation(fields: [tenantId], references: [id], onDelete: Cascade)
  plan   Plan   @relation(fields: [planId], references: [id], onDelete: Cascade)

  @@unique([planId, path])
  @@index([tenantId, planId, kind])
  @@map("projects_plan_documents")
}
```

```ts
// sdk/src/plans.ts
export const PLAN_DOCUMENT_KINDS = ['runbook', 'guidance', 'research', 'verification', 'reference', 'other'] as const
export type PlanDocumentKind = (typeof PLAN_DOCUMENT_KINDS)[number]
export const PLAN_DOCUMENT_MAX_BYTES = 512 * 1024
export const PLAN_DOCUMENT_MAX_COUNT = 200
export const planDocumentSummarySchema   // id, planId, kind, path, title, byteSize, updatedAt
export const planDocumentSchema          // the summary plus body

// apps/api/src/modules/plans/plan-documents.repository.ts
export async function upsertPlanDocument(tx, input: {
  tenantId: string; planId: string; kind: PlanDocumentKind; path: string; title: string; body: string; now: number
}): Promise<'created' | 'updated' | 'unchanged'>
export async function listPlanDocuments(tenantId: string, planId: string, kind?: PlanDocumentKind)
export async function getPlanDocument(tenantId: string, planId: string, path: string)
export async function countPlanDocuments(tenantId: string, planId: string): Promise<number>
```

`contentHash` is the SHA-256 of `body`, hex. `byteSize` is the UTF-8 byte length. `upsertPlanDocument` returns `unchanged` and writes nothing when a row exists with the same hash, kind and title.

## Steps

1. Add the model and the relation fields on `Plan` and `Tenant`. Run `pnpm --filter @876/projects-api generate`.
2. Write the migration: one `CREATE TABLE`, its unique index, its index and its two foreign keys, and nothing else.
3. Add the id prefix and the SDK constants and schemas.
4. Write the repository with the four functions. `listPlanDocuments` orders by kind in `PLAN_DOCUMENT_KINDS` order, then path, and never selects `body`.

## Tests

On the loopback database: create, then upsert the same body (`unchanged`), then a changed body (`updated`, new hash and size); two documents with the same path in different plans coexist; deleting the plan deletes its documents; `listPlanDocuments` returns no `body`.

## Verification

```bash
pnpm --filter @876/projects-api generate
pnpm --filter @876/projects-api exec vitest run src/modules/plans/plan-documents.repository.test.ts
pnpm --filter @876/projects exec vitest run src/plans.test.ts
```

Apply the migration only to the loopback test database, with both database URLs set to it in the command. The orchestrator applies it elsewhere.

## Report

`plans/software-definitions-and-planning-defaults/reports/06a-plan-document-entity-report.md`. Include the migration SQL in full.
