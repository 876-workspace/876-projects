import type {
  DocsRevision,
  DocsRevisionSection,
  Prisma,
} from '../../db/generated/prisma/client.js'
import { Prisma as PrismaRuntime } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { mergeMarkdownLines } from '@876/projects/richdoc'
import type {
  DocsPublicationBoundary,
  DocsSourceEvidence,
} from '@876/projects/contracts'
import { docsPublicationEvidenceSchema } from '@876/projects/contracts'
import { resolvePublicationTx } from './docs.publication.repository.js'
import { withDocsTransaction } from './docs.transaction.repository.js'
import {
  canReparentPage,
  lockDocsHierarchy,
} from './docs.hierarchy.repository.js'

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
  revisionId: string,
  transaction: Prisma.TransactionClient = prisma
): Promise<RevisionWithSections | null> {
  const revision = await transaction.docsRevision.findFirst({
    where: { id: revisionId, tenantId, projectId },
  })
  if (!revision) return null
  const sections = await transaction.docsRevisionSection.findMany({
    where: { revisionId: revision.id },
    orderBy: { order: 'asc' },
  })
  return { revision, sections }
}

export async function getPageSections(
  tenantId: string,
  pageId: string,
  transaction: Prisma.TransactionClient = prisma
) {
  return transaction.docsSection.findMany({
    where: { tenantId, pageId },
    include: { generatedSource: true },
    orderBy: { order: 'asc' },
  })
}

export async function getDraftForRun(
  tenantId: string,
  projectId: string,
  pageId: string,
  runId: string | null,
  transaction: Prisma.TransactionClient = prisma
): Promise<RevisionWithSections | null> {
  const revision = await transaction.docsRevision.findFirst({
    where: { tenantId, projectId, pageId, runId, state: 'draft' },
    orderBy: { createdAt: 'desc' },
  })
  if (!revision) return null
  const sections = await transaction.docsRevisionSection.findMany({
    where: { revisionId: revision.id },
    orderBy: { order: 'asc' },
  })
  return { revision, sections }
}

export async function createDraft(
  revision: Prisma.DocsRevisionUncheckedCreateInput,
  sections: Array<
    Omit<
      Prisma.DocsRevisionSectionUncheckedCreateInput,
      'revisionId' | 'tenantId'
    >
  >,
  expectedStructureVersion?: number
): Promise<RevisionWithSections | null> {
  return prisma.$transaction(async (tx) => {
    await lockDocsHierarchy(tx, revision.tenantId, revision.projectId)
    const page = await tx.$queryRaw<{ id: string }[]>(
      PrismaRuntime.sql`SELECT id FROM projects_docs_pages WHERE id = ${revision.pageId} AND tenant_id = ${revision.tenantId} AND project_id = ${revision.projectId} FOR UPDATE`
    )
    if (page.length !== 1) return null
    const currentPage = await tx.docsPage.findUniqueOrThrow({
      where: { id: revision.pageId },
    })
    const current = await tx.docsSection.findMany({
      where: { pageId: revision.pageId },
    })
    const byKey = new Map(current.map((section) => [section.key, section]))
    if (
      sections.some(
        (section) =>
          !byKey.has(section.key) ||
          byKey.get(section.key)!.order !== section.order
      ) &&
      expectedStructureVersion !== currentPage.structureVersion
    )
      return null
    const editedKeys = new Set(sections.map((section) => section.key))
    const snapshots = [
      ...current
        .filter((section) => !editedKeys.has(section.key))
        .map((section) => ({
          id: generateId('docsRevisionSection'),
          sectionId: section.id,
          key: section.key,
          title: section.title,
          order: section.order,
          owner: section.owner,
          bodyMarkdown: section.bodyMarkdown,
          contentFormat: section.contentFormat,
          contentJson: section.contentJson ?? PrismaRuntime.JsonNull,
          version: section.version,
          baseVersion: section.version,
          baseBodyMarkdown: section.bodyMarkdown,
        })),
      ...sections.map((section) => ({
        ...section,
        baseVersion: byKey.get(section.key)?.version ?? 0,
        baseBodyMarkdown: byKey.get(section.key)?.bodyMarkdown ?? null,
      })),
    ]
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
        baseRevision: currentPage.publishedRevisionId,
        baseStructureVersion: currentPage.structureVersion,
        sections: { createMany: { data: snapshots } },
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
  options: {
    mergeRevision: string | null
    headRevision?: string | null
    publicationBoundary?: DocsPublicationBoundary
    publicationRevision?: string | null
    source?: DocsSourceEvidence
    sourceId?: string
    completionSource?: DocsSourceEvidence
    publishedBy?: { membershipId: string; userId: string }
    now: bigint
  },
  transaction?: Prisma.TransactionClient
): Promise<RevisionWithSections | null> {
  return withDocsTransaction(transaction, async (tx) => {
    if (!transaction) await lockDocsHierarchy(tx, tenantId, projectId)
    const page = await tx.$queryRaw<{ id: string }[]>(
      PrismaRuntime.sql`SELECT id FROM projects_docs_pages WHERE id = ${pageId} AND tenant_id = ${tenantId} AND project_id = ${projectId} FOR UPDATE`
    )
    if (page.length !== 1) return null
    const currentPage = await tx.docsPage.findUniqueOrThrow({
      where: { id: pageId },
    })
    const revision = await tx.docsRevision.findFirst({
      where: { id: revisionId, tenantId, projectId, pageId },
    })
    if (!revision) return null
    // Every publication entry point, including merge and the agent publish route,
    // must respect the human approval boundary.
    if (revision.awaitingApproval && !options.publishedBy) return null
    if (revision.state !== 'draft') {
      const expected =
        options.publicationBoundary ??
        (options.mergeRevision ? 'provider-merge' : undefined)
      if (
        ['published', 'superseded'].includes(revision.state) &&
        (!expected || expected === revision.publicationBoundary) &&
        (options.publicationRevision ?? options.mergeRevision ?? null) ===
          revision.publicationRevision
      )
        return {
          revision,
          sections: await tx.docsRevisionSection.findMany({
            where: { revisionId },
          }),
        }
      return null
    }
    const publication = revision.awaitingApproval
      ? (() => {
          const evidence = docsPublicationEvidenceSchema.parse(
            revision.publicationEvidence
          )
          return {
            boundary: evidence.boundary,
            revision: revision.publicationRevision,
            evidence,
          }
        })()
      : await resolvePublicationTx(tx, tenantId, projectId, {
          requested:
            options.publicationBoundary ??
            (options.mergeRevision ? 'provider-merge' : undefined),
          revision: options.publicationRevision ?? options.mergeRevision,
          source: options.source,
          sourceId: options.sourceId,
          runId: revision.runId,
          providerMergeRevision: options.mergeRevision,
          completionSource: options.completionSource,
        })
    const sections = await tx.docsRevisionSection.findMany({
      where: { revisionId: revision.id },
      orderBy: { order: 'asc' },
    })
    const current = await tx.docsSection.findMany({
      where: { tenantId, projectId, pageId },
    })
    const byId = new Map(current.map((section) => [section.id, section]))
    const byKey = new Map(current.map((section) => [section.key, section]))
    const base = revision.baseRevision
      ? await tx.docsRevisionSection.findMany({
          where: { revisionId: revision.baseRevision },
        })
      : []
    const baseByKey = new Map(base.map((section) => [section.key, section]))
    let structural = revision.reparent
    if (
      revision.reparent &&
      !(await canReparentPage(
        tx,
        tenantId,
        projectId,
        pageId,
        revision.parentPageId
      ))
    )
      return null
    const composed = new Map<string, DocsRevisionSection>(
      current.map((live) => [
        live.key,
        {
          id: generateId('docsRevisionSection'),
          tenantId: revision.tenantId,
          revisionId: revision.id,
          sectionId: live.id,
          key: live.key,
          title: live.title,
          order: live.order,
          owner: live.owner,
          bodyMarkdown: live.bodyMarkdown,
          contentFormat: live.contentFormat,
          contentJson: live.contentJson,
          provenance: live.provenance,
          version: live.version,
          baseVersion: live.version,
          baseBodyMarkdown: live.bodyMarkdown,
          removed: false,
        },
      ])
    )
    for (const snapshot of sections) {
      const baseVersion = snapshot.baseVersion ?? snapshot.version - 1
      if (snapshot.version === baseVersion) continue
      const live = snapshot.sectionId ? byId.get(snapshot.sectionId) : undefined
      if (snapshot.removed) {
        if (
          !live ||
          live.version !== baseVersion ||
          live.owner.startsWith('generated-')
        )
          return null
        structural = true
        composed.delete(live.key)
        continue
      }
      if (!live) {
        if (snapshot.sectionId || byKey.has(snapshot.key)) return null
        structural = true
        composed.set(snapshot.key, {
          ...snapshot,
          sectionId: generateId('docsSection'),
        })
        continue
      }
      if (live.owner.startsWith('generated-')) return null
      if (live.key !== snapshot.key) {
        if (byKey.has(snapshot.key)) return null
        structural = true
        composed.delete(live.key)
      }
      let bodyMarkdown = snapshot.bodyMarkdown
      if (live.version !== baseVersion) {
        const ancestor = baseByKey.get(snapshot.key)
        // RichDoc JSON and concurrent structural edits need explicit repair.
        if (
          snapshot.contentFormat !== 'markdown' ||
          live.contentFormat !== 'markdown' ||
          live.title !== snapshot.title ||
          live.order !== snapshot.order ||
          (ancestor &&
            (snapshot.title !== ancestor.title ||
              live.title !== ancestor.title ||
              snapshot.order !== ancestor.order ||
              live.order !== ancestor.order))
        )
          return null
        bodyMarkdown = mergeMarkdownLines(
          snapshot.baseVersion !== null
            ? (snapshot.baseBodyMarkdown ?? '')
            : (ancestor?.bodyMarkdown ?? ''),
          snapshot.bodyMarkdown ?? '',
          live.bodyMarkdown ?? ''
        )
        if (bodyMarkdown === null) return null
      }
      if (live.order !== snapshot.order) structural = true
      composed.set(snapshot.key, {
        ...snapshot,
        bodyMarkdown,
        version: live.version + 1,
      })
    }
    if (
      structural &&
      revision.baseStructureVersion !== null &&
      revision.baseStructureVersion !== currentPage.structureVersion
    )
      return null
    // State-guarded promotion: a concurrent publish or discard that wins
    // first leaves zero rows and aborts this attempt instead of
    // double-publishing the draft.
    const promoted = await tx.docsRevision.updateMany({
      where: { id: revision.id, state: 'draft' },
      data: {
        state: 'published',
        awaitingApproval: false,
        publishedByMembershipId: options.publishedBy?.membershipId ?? null,
        mergeRevision: options.mergeRevision,
        publicationBoundary: publication.boundary,
        publicationRevision: publication.revision,
        publicationEvidence: publication.evidence,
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
    const pagePromotion = await tx.docsPage.updateMany({
      where: {
        id: pageId,
        publishedRevisionId: currentPage.publishedRevisionId,
      },
      data: {
        publishedRevisionId: revision.id,
        updatedAt: options.now,
        ...(structural ? { structureVersion: { increment: 1 } } : {}),
        ...(revision.reparent ? { parentPageId: revision.parentPageId } : {}),
      },
    })
    if (pagePromotion.count !== 1)
      throw new Error(
        'Published Docs pointer changed while holding the page lock'
      )
    const changedKeys = new Set(
      sections
        .filter((section) => section.version !== section.baseVersion)
        .map((section) => section.key)
    )
    const finalSections = [...composed.values()].sort(
      (a, b) => a.order - b.order
    )
    await tx.docsRevisionSection.deleteMany({
      where: { revisionId: revision.id },
    })
    await tx.docsRevisionSection.createMany({
      data: finalSections.map((section) => ({
        ...section,
        contentJson: section.contentJson ?? PrismaRuntime.JsonNull,
        provenance: section.provenance ?? PrismaRuntime.JsonNull,
      })),
    })
    const removedIds = sections
      .filter((section) => section.removed)
      .flatMap((section) => (section.sectionId ? [section.sectionId] : []))
    if (removedIds.length) {
      await tx.docsSearchDocument.deleteMany({
        where: { tenantId, projectId, pageId, sectionId: { in: removedIds } },
      })
      await tx.docsSection.deleteMany({
        where: { tenantId, projectId, pageId, id: { in: removedIds } },
      })
    }
    for (const snapshot of finalSections) {
      if (!changedKeys.has(snapshot.key)) continue
      if (snapshot.sectionId && byId.has(snapshot.sectionId)) {
        await tx.docsSection.update({
          where: { id: snapshot.sectionId },
          data: {
            key: snapshot.key,
            title: snapshot.title,
            order: snapshot.order,
            owner: snapshot.owner,
            bodyMarkdown: snapshot.bodyMarkdown,
            possiblyStale: false,
            contentFormat: snapshot.contentFormat,
            contentJson: snapshot.contentJson ?? PrismaRuntime.JsonNull,
            provenance: snapshot.provenance ?? PrismaRuntime.JsonNull,
            version: snapshot.version,
            verifiedRevision: publication.revision,
            verifiedAt: options.now,
            updatedAt: options.now,
          },
        })
      } else {
        // M13: new sections drafted without a live row materialize here;
        // without this branch publish silently drops them.
        await tx.docsSection.create({
          data: {
            id: snapshot.sectionId!,
            tenantId,
            projectId,
            pageId,
            key: snapshot.key,
            title: snapshot.title,
            order: snapshot.order,
            owner: snapshot.owner,
            bodyMarkdown: snapshot.bodyMarkdown,
            contentFormat: snapshot.contentFormat,
            contentJson: snapshot.contentJson ?? PrismaRuntime.JsonNull,
            provenance: snapshot.provenance ?? PrismaRuntime.JsonNull,
            version: snapshot.version,
            verifiedRevision: publication.revision,
            verifiedAt: options.now,
            createdAt: options.now,
            updatedAt: options.now,
          },
        })
      }
      await tx.docsSearchDocument.deleteMany({
        where: { tenantId, projectId, pageId, sectionId: snapshot.sectionId },
      })
      await tx.docsSearchDocument.create({
        data: {
          id: generateId('docsSearchDocument'),
          tenantId,
          projectId,
          pageId,
          sectionId: snapshot.sectionId,
          title: snapshot.title,
          body: snapshot.bodyMarkdown ?? '',
          updatedAt: options.now,
        },
      })
    }
    const published = await tx.docsRevision.findFirstOrThrow({
      where: { id: revision.id },
    })
    await tx.docsPageRelease.create({
      data: {
        id: generateId('docsPageRelease'),
        tenantId,
        projectId,
        pageId,
        revisionId,
        visibility: currentPage.visibility,
        publishedAt: options.now,
        createdAt: options.now,
        publishedByKind: options.publishedBy ? 'user' : revision.draftedByKind,
        publishedById: options.publishedBy?.userId ?? revision.draftedById,
      },
    })
    return { revision: published, sections: finalSections }
  })
}

export async function discardRevision(
  tenantId: string,
  projectId: string,
  revisionId: string,
  transaction: Prisma.TransactionClient = prisma
): Promise<DocsRevision | null> {
  // State-guarded discard: a concurrent publish that wins first leaves
  // zero rows, so a published revision can never flip to discarded while
  // the page pointer still references it.
  const discarded = await transaction.docsRevision.updateMany({
    where: { id: revisionId, tenantId, projectId, state: 'draft' },
    data: { state: 'discarded', awaitingApproval: false },
  })
  if (discarded.count !== 1) return null
  return transaction.docsRevision.findFirst({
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
