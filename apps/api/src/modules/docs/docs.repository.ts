import type { DocsPage, Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'

/**
 * Docs-owned page resolution. Reader listing and search live in
 * `./docs.reads.repository.js`; drafts and publications own their stores.
 * Plans live in projects_plans (modules/plans) and never resolve here.
 */

export type ResolvedDocsPage = {
  page: DocsPage
}

const LIVE_PAGE = { lifecycle: { not: 'archived' }, archivedAt: null } as const

export async function resolvePageRef(
  tenantId: string,
  projectId: string,
  ref: string,
  transaction: Prisma.TransactionClient = prisma
): Promise<ResolvedDocsPage | null> {
  const direct = await transaction.docsPage.findFirst({
    where: {
      tenantId,
      projectId,
      OR: [{ id: ref }, { key: ref }],
      ...LIVE_PAGE,
    },
  })
  if (direct) return { page: direct }
  const alias = await transaction.docsAlias.findFirst({
    where: { tenantId, projectId, alias: ref },
    include: { page: true },
  })
  if (
    !alias ||
    alias.page.projectId !== projectId ||
    alias.page.lifecycle === 'archived' ||
    alias.page.archivedAt !== null
  ) {
    return null
  }
  return { page: alias.page }
}

/**
 * Cross-module existence check for docs-page subjects. Software and other
 * domains route through here instead of querying Docs tables directly.
 */
export async function docsPageExists(
  tenantId: string,
  projectId: string,
  pageId: string
): Promise<boolean> {
  const page = await prisma.docsPage.findFirst({
    where: { id: pageId, tenantId, projectId, ...LIVE_PAGE },
    select: { id: true },
  })
  return page !== null
}
