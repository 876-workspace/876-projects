import { Prisma } from '../../db/generated/prisma/client.js'

/** The project lock serializes tree mutations, including concurrent cycles. */
export async function lockDocsHierarchy(
  tx: Prisma.TransactionClient,
  tenantId: string,
  projectId: string
) {
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM projects_projects WHERE id = ${projectId} AND tenant_id = ${tenantId} FOR UPDATE`
  )
}

export async function canReparentPage(
  tx: Prisma.TransactionClient,
  tenantId: string,
  projectId: string,
  pageId: string,
  parentPageId: string | null
) {
  if (
    parentPageId !== null &&
    !(await tx.docsPage.findFirst({
      where: { id: parentPageId, tenantId, projectId },
      select: { id: true },
    }))
  )
    return false
  const [result] = await tx.$queryRaw<{ valid: boolean }[]>(Prisma.sql`
    WITH RECURSIVE ancestors AS (
      SELECT id, parent_page_id, 1 AS depth FROM projects_docs_pages
      WHERE id = ${parentPageId} AND tenant_id = ${tenantId} AND project_id = ${projectId}
      UNION ALL
      SELECT p.id, p.parent_page_id, a.depth + 1 FROM projects_docs_pages p
      JOIN ancestors a ON p.id = a.parent_page_id
      WHERE p.tenant_id = ${tenantId} AND p.project_id = ${projectId} AND a.depth < 5
    ), descendants AS (
      SELECT id, 0 AS depth FROM projects_docs_pages WHERE id = ${pageId} AND tenant_id = ${tenantId} AND project_id = ${projectId}
      UNION ALL
      SELECT p.id, d.depth + 1 FROM projects_docs_pages p JOIN descendants d ON p.parent_page_id = d.id
      WHERE p.tenant_id = ${tenantId} AND p.project_id = ${projectId} AND d.depth < 5
    )
    SELECT NOT EXISTS (SELECT 1 FROM ancestors WHERE id = ${pageId})
      AND COALESCE((SELECT MAX(depth) FROM ancestors), 0) + COALESCE((SELECT MAX(depth) FROM descendants), 0) <= 4 AS valid
  `)
  return result?.valid === true
}
