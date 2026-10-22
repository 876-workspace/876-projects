import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { withDocsTransaction } from './docs.transaction.repository.js'

import type { RevisionWithSections } from './docs.revisions.repository.js'
import {
  canReparentPage,
  lockDocsHierarchy,
} from './docs.hierarchy.repository.js'

export async function findPageByKey(
  tenantId: string,
  projectId: string,
  key: string,
  transaction: Prisma.TransactionClient = prisma
) {
  return transaction.docsPage.findFirst({
    where: { tenantId, projectId, key },
  })
}

export async function createPage(
  data: Prisma.DocsPageUncheckedCreateInput,
  transaction?: Prisma.TransactionClient
) {
  return withDocsTransaction(transaction, async (tx) => {
    if (!transaction) await lockDocsHierarchy(tx, data.tenantId, data.projectId)
    if (
      !(await canReparentPage(
        tx,
        data.tenantId,
        data.projectId,
        data.id,
        data.parentPageId ?? null
      ))
    )
      return null
    return tx.docsPage.create({ data })
  })
}

export async function getObligation(
  tenantId: string,
  projectId: string,
  obligationId: string
) {
  return prisma.docsObligation.findFirst({
    where: { id: obligationId, tenantId, projectId },
  })
}

export type DraftSectionUpsert = Omit<
  Prisma.DocsRevisionSectionUncheckedCreateInput,
  'revisionId'
>

/**
 * M13 patch persistence, in one transaction: reuse the Run's open draft
 * for the page when one exists, otherwise create it, then upsert each
 * section snapshot by key. Unrelated sections — live or already drafted —
 * are never touched.
 */
export async function upsertDraftSections(
  draftId: string | null,
  revision: Prisma.DocsRevisionUncheckedCreateInput,
  sections: DraftSectionUpsert[],
  expectedStructureVersion?: number,
  coveredEntityIds?: string[],
  transaction?: Prisma.TransactionClient
): Promise<RevisionWithSections | null> {
  return withDocsTransaction(transaction, async (tx) => {
    if (!transaction)
      await lockDocsHierarchy(tx, revision.tenantId, revision.projectId)
    const locked = await tx.$queryRaw<{ id: string }[]>(
      Prisma.sql`SELECT id FROM projects_docs_pages WHERE id = ${revision.pageId} AND tenant_id = ${revision.tenantId} AND project_id = ${revision.projectId} FOR UPDATE`
    )
    if (locked.length !== 1) return null
    const page = await tx.docsPage.findUniqueOrThrow({
      where: { id: revision.pageId },
    })
    const current = await tx.docsSection.findMany({
      where: { pageId: revision.pageId },
    })
    const byKey = new Map(current.map((section) => [section.key, section]))
    const byId = new Map(current.map((section) => [section.id, section]))
    const sectionIds = sections.flatMap((section) =>
      section.sectionId ? [section.sectionId] : []
    )
    if (new Set(sectionIds).size !== sectionIds.length) return null
    const liveSection = (section: DraftSectionUpsert) =>
      section.sectionId ? byId.get(section.sectionId) : byKey.get(section.key)
    if (
      sections.some((section) => {
        const live = liveSection(section)
        const collision = byKey.get(section.key)
        return (
          (section.sectionId && !live) ||
          (live && collision && collision.id !== live.id)
        )
      })
    )
      return null
    const structural =
      revision.reparent === true ||
      sections.some((section) => {
        const live = liveSection(section)
        return (
          !live ||
          live.order !== section.order ||
          live.key !== section.key ||
          section.removed === true
        )
      })
    if (structural && expectedStructureVersion !== page.structureVersion)
      return null
    if (
      sections.some((section) => {
        const live = liveSection(section)
        return live
          ? section.version !== live.version + 1
          : section.version !== 1
      })
    )
      return null
    let id = draftId
    if (id === null) {
      const existing = revision.runId
        ? await tx.docsRevision.findFirst({
            where: {
              tenantId: revision.tenantId,
              projectId: revision.projectId,
              pageId: revision.pageId,
              runId: revision.runId ?? null,
              state: 'draft',
            },
          })
        : null
      id =
        existing?.id ??
        (
          await tx.docsRevision.create({
            data: {
              ...revision,
              baseRevision: page.publishedRevisionId,
              baseStructureVersion: page.structureVersion,
            },
          })
        ).id
    } else {
      const open = await tx.docsRevision.findFirst({
        where: {
          id,
          tenantId: revision.tenantId,
          projectId: revision.projectId,
          pageId: revision.pageId,
          runId: revision.runId ?? null,
          state: 'draft',
        },
      })
      if (!open) return null
    }
    // A revision is a complete snapshot. Unchanged sections retain their
    // version and cannot count as documentation evidence for this Run.
    if (revision.reparent === true)
      await tx.docsRevision.update({
        where: { id },
        data: { reparent: true, parentPageId: revision.parentPageId ?? null },
      })
    for (const live of current) {
      await tx.docsRevisionSection.createMany({
        data: [
          {
            id: generateId('docsRevisionSection'),
            revisionId: id,
            sectionId: live.id,
            key: live.key,
            title: live.title,
            order: live.order,
            owner: live.owner,
            bodyMarkdown: live.bodyMarkdown,
            contentFormat: live.contentFormat,
            contentJson: live.contentJson ?? Prisma.JsonNull,
            provenance: live.provenance ?? Prisma.JsonNull,
            version: live.version,
            baseVersion: live.version,
            baseBodyMarkdown: live.bodyMarkdown,
          },
        ],
        skipDuplicates: true,
      })
    }
    for (const section of sections) {
      const live = liveSection(section)
      if (live && live.key !== section.key)
        await tx.docsRevisionSection.updateMany({
          where: { revisionId: id, sectionId: live.id, key: live.key },
          data: { key: section.key },
        })
      await tx.docsRevisionSection.upsert({
        where: { revisionId_key: { revisionId: id, key: section.key } },
        create: {
          ...section,
          provenance: section.provenance ?? live?.provenance ?? Prisma.JsonNull,
          revisionId: id,
          baseVersion: live?.version ?? 0,
          baseBodyMarkdown: live?.bodyMarkdown ?? null,
        },
        update: {
          sectionId: section.sectionId,
          title: section.title,
          order: section.order,
          owner: section.owner,
          bodyMarkdown: section.bodyMarkdown,
          contentFormat: section.contentFormat,
          contentJson: section.contentJson ?? undefined,
          provenance: section.provenance ?? undefined,
          version: section.version,
          removed: section.removed ?? false,
        },
      })
    }
    if (coveredEntityIds !== undefined) {
      await tx.docsPageLink.deleteMany({
        where: {
          tenantId: revision.tenantId,
          projectId: revision.projectId,
          pageId: revision.pageId,
          targetType: 'software-entity',
          relation: 'covers',
        },
      })
      await tx.docsPageLink.createMany({
        data: [...new Set(coveredEntityIds)].map((targetId) => ({
          id: generateId('docsPageLink'),
          tenantId: revision.tenantId,
          projectId: revision.projectId,
          pageId: revision.pageId,
          targetType: 'software-entity',
          targetId,
          relation: 'covers',
          createdAt: revision.createdAt,
        })),
      })
    }
    const [final, rows] = await Promise.all([
      tx.docsRevision.findFirstOrThrow({ where: { id } }),
      tx.docsRevisionSection.findMany({
        where: { revisionId: id },
        orderBy: { order: 'asc' },
      }),
    ])
    return { revision: final, sections: rows }
  })
}

/**
 * Attestation is a terminal obligation resolution: exactly one attestation
 * row per obligation (unique on obligationId), created together with the
 * open → attested transition. Returns null when the obligation is no
 * longer open.
 */
export async function attestObligation(
  tenantId: string,
  projectId: string,
  obligationId: string,
  attestation: Prisma.DocsAttestationUncheckedCreateInput,
  now: bigint
) {
  return prisma.$transaction(async (tx) => {
    const open = await tx.docsObligation.findFirst({
      where: { id: obligationId, tenantId, projectId, state: 'open' },
    })
    if (!open) return null
    const created = await tx.docsAttestation.create({ data: attestation })
    await tx.docsObligation.update({
      where: { id: open.id },
      data: { state: 'attested', resolvedAt: now },
    })
    return created
  })
}

/**
 * Waived is a terminal obligation resolution: open → waived. The waiver row
 * is the audit record: who granted it, why, and when. Returns null when
 * the obligation is no longer open.
 */
export async function waiveObligation(
  tenantId: string,
  projectId: string,
  obligationId: string,
  waiver: Prisma.DocsWaiverUncheckedCreateInput,
  now: bigint
) {
  return prisma.$transaction(async (tx) => {
    const open = await tx.docsObligation.findFirst({
      where: { id: obligationId, tenantId, projectId, state: 'open' },
    })
    if (!open) return null
    const created = await tx.docsWaiver.create({ data: waiver })
    await tx.docsObligation.update({
      where: { id: open.id },
      data: { state: 'waived', resolvedAt: now },
    })
    return created
  })
}

/**
 * Blocked is a terminal obligation resolution: open → blocked. The caller
 * creates the Docs-debt Issue carrying the structured block reason.
 * Returns null when the obligation is no longer open.
 */
export async function blockObligation(
  tenantId: string,
  projectId: string,
  obligationId: string,
  now: bigint
): Promise<boolean> {
  const updated = await prisma.docsObligation.updateMany({
    where: { id: obligationId, tenantId, projectId, state: 'open' },
    data: { state: 'blocked', resolvedAt: now },
  })
  return updated.count === 1
}
