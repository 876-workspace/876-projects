import type {
  DocsRevision,
  DocsRevisionSection,
  Prisma,
} from '../../db/generated/prisma/client.js'
import { Prisma as PrismaRuntime } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'

/**
 * M9 draft-until-merge write repository. Published reads stay in
 * `./docs.repository`; everything here mutates revision state.
 */
export type RevisionWithSections = {
  revision: DocsRevision
  sections: DocsRevisionSection[]
}

export async function getRevisionWithSections(
  tenantId: string,
  projectId: string,
  revisionId: string
): Promise<RevisionWithSections | null> {
  const revision = await prisma.docsRevision.findFirst({
    where: { id: revisionId, tenantId, projectId },
  })
  if (!revision) return null
  const sections = await prisma.docsRevisionSection.findMany({
    where: { revisionId: revision.id },
    orderBy: { order: 'asc' },
  })
  return { revision, sections }
}

export async function getPageSections(tenantId: string, pageId: string) {
  return prisma.docsSection.findMany({
    where: { tenantId, pageId },
    orderBy: { order: 'asc' },
  })
}

export async function getDraftForRun(
  tenantId: string,
  projectId: string,
  pageId: string,
  runId: string
): Promise<RevisionWithSections | null> {
  const revision = await prisma.docsRevision.findFirst({
    where: { tenantId, projectId, pageId, runId, state: 'draft' },
    orderBy: { createdAt: 'desc' },
  })
  if (!revision) return null
  const sections = await prisma.docsRevisionSection.findMany({
    where: { revisionId: revision.id },
    orderBy: { order: 'asc' },
  })
  return { revision, sections }
}

export async function createDraft(
  revision: Prisma.DocsRevisionUncheckedCreateInput,
  sections: Array<
    Omit<Prisma.DocsRevisionSectionUncheckedCreateInput, 'revisionId'>
  >
): Promise<RevisionWithSections | null> {
  return prisma.$transaction(async (tx) => {
    const page = await tx.$queryRaw<{ id: string }[]>(
      PrismaRuntime.sql`SELECT id FROM projects_docs_pages WHERE id = ${revision.pageId} AND tenant_id = ${revision.tenantId} AND project_id = ${revision.projectId} FOR UPDATE`
    )
    if (page.length !== 1) return null
    const existing = await tx.docsRevision.findFirst({
      where: {
        tenantId: revision.tenantId,
        projectId: revision.projectId,
        pageId: revision.pageId,
        runId: revision.runId ?? null,
        state: 'draft',
      },
    })
    if (existing) return null
    const created = await tx.docsRevision.create({
      data: {
        ...revision,
        sections: { createMany: { data: sections } },
      },
      include: { sections: { orderBy: { order: 'asc' } } },
    })
    return { revision: created, sections: created.sections }
  })
}

/**
 * Merge promotion, in one transaction: the draft becomes the published
 * revision, the previous published revision is superseded, the page
 * pointer moves, and the live section rows take the snapshot bodies.
 */
export async function publishRevision(
  tenantId: string,
  projectId: string,
  pageId: string,
  revisionId: string,
  options: { mergeRevision: string; headRevision?: string | null; now: bigint }
): Promise<RevisionWithSections | null> {
  return prisma.$transaction(async (tx) => {
    const page = await tx.$queryRaw<{ id: string }[]>(
      PrismaRuntime.sql`SELECT id FROM projects_docs_pages WHERE id = ${pageId} AND tenant_id = ${tenantId} AND project_id = ${projectId} FOR UPDATE`
    )
    if (page.length !== 1) return null
    const revision = await tx.docsRevision.findFirst({
      where: { id: revisionId, tenantId, projectId, pageId },
    })
    if (!revision || revision.state !== 'draft') return null
    const sections = await tx.docsRevisionSection.findMany({
      where: { revisionId: revision.id },
      orderBy: { order: 'asc' },
    })
    const current = await tx.docsSection.findMany({
      where: { tenantId, projectId, pageId },
    })
    const byId = new Map(current.map((section) => [section.id, section]))
    const byKey = new Map(current.map((section) => [section.key, section]))
    // Validate under the page lock: another draft may have published since
    // merge verification read the section versions.
    if (
      sections.some((snapshot) => {
        if (!snapshot.sectionId) return byKey.has(snapshot.key)
        const live = byId.get(snapshot.sectionId)
        return (
          !live ||
          live.key !== snapshot.key ||
          live.version + 1 !== snapshot.version
        )
      })
    )
      return null
    // State-guarded promotion: a concurrent publish or discard that wins
    // first leaves zero rows and aborts this attempt instead of
    // double-publishing the draft.
    const promoted = await tx.docsRevision.updateMany({
      where: { id: revision.id, state: 'draft' },
      data: {
        state: 'published',
        mergeRevision: options.mergeRevision,
        headRevision: options.headRevision ?? revision.headRevision,
        publishedAt: options.now,
      },
    })
    if (promoted.count !== 1) return null
    await tx.docsRevision.updateMany({
      where: {
        tenantId,
        projectId,
        pageId,
        state: 'published',
        id: { not: revision.id },
      },
      data: { state: 'superseded' },
    })
    await tx.docsPage.update({
      where: { id: pageId },
      data: { publishedRevisionId: revision.id, updatedAt: options.now },
    })
    for (const snapshot of sections) {
      if (snapshot.sectionId) {
        await tx.docsSection.update({
          where: { id: snapshot.sectionId },
          data: {
            title: snapshot.title,
            order: snapshot.order,
            owner: snapshot.owner,
            bodyMarkdown: snapshot.bodyMarkdown,
            contentFormat: snapshot.contentFormat,
            version: snapshot.version,
            verifiedRevision: revision.id,
            verifiedAt: options.now,
            updatedAt: options.now,
          },
        })
      } else {
        // M13: new sections drafted without a live row materialize here;
        // without this branch publish silently drops them.
        await tx.docsSection.create({
          data: {
            id: generateId('docsSection'),
            tenantId,
            projectId,
            pageId,
            key: snapshot.key,
            title: snapshot.title,
            order: snapshot.order,
            owner: snapshot.owner,
            bodyMarkdown: snapshot.bodyMarkdown,
            contentFormat: snapshot.contentFormat,
            version: snapshot.version,
            verifiedRevision: revision.id,
            verifiedAt: options.now,
            createdAt: options.now,
            updatedAt: options.now,
          },
        })
      }
    }
    const published = await tx.docsRevision.findFirstOrThrow({
      where: { id: revision.id },
    })
    return { revision: published, sections }
  })
}

export async function discardRevision(
  tenantId: string,
  projectId: string,
  revisionId: string
): Promise<DocsRevision | null> {
  // State-guarded discard: a concurrent publish that wins first leaves
  // zero rows, so a published revision can never flip to discarded while
  // the page pointer still references it.
  const discarded = await prisma.docsRevision.updateMany({
    where: { id: revisionId, tenantId, projectId, state: 'draft' },
    data: { state: 'discarded' },
  })
  if (discarded.count !== 1) return null
  return prisma.docsRevision.findFirst({
    where: { id: revisionId, tenantId, projectId },
  })
}

export async function discardDraftsForRun(
  tenantId: string,
  projectId: string,
  runId: string
): Promise<number> {
  const result = await prisma.docsRevision.updateMany({
    where: { tenantId, projectId, runId, state: 'draft' },
    data: { state: 'discarded' },
  })
  return result.count
}
