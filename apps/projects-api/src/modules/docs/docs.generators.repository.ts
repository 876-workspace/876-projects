import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { flattenReferenceSnapshot } from '@876/projects/contracts'
import { canonicalizeJsonContract } from '@876/projects/fingerprints'
import type {
  DocsPublicationBoundary,
  DocsSourceEvidence,
} from '@876/projects/contracts'
import { resolvePublicationTx } from './docs.publication.repository.js'
import { withDocsTransaction } from './docs.transaction.repository.js'
import { lockDocsHierarchy } from './docs.hierarchy.repository.js'

export async function getGeneratedSection(
  tenantId: string,
  projectId: string,
  sectionId: string,
  transaction: Prisma.TransactionClient = prisma
) {
  return transaction.docsSection.findFirst({
    where: { id: sectionId, tenantId, projectId },
    include: { generatedSource: true },
  })
}

export async function refreshSection(
  sectionId: string,
  input: {
    bodyMarkdown: string
    version: number
    sourceFingerprint: string
    verifiedRevision: string | null
    publicationBoundary?: DocsPublicationBoundary
    publicationSource?: DocsSourceEvidence
    publicationSourceId?: string
    publicationRunId?: string
    verifiedAt: bigint
    updatedAt: bigint
    generator: string
    generatorVersion: string
    snapshotJson: Prisma.InputJsonValue
    rendererKey: string
    generatedSourceId: string
    tenantId: string
    projectId: string
  },
  transaction?: Prisma.TransactionClient
) {
  return withDocsTransaction(
    transaction,
    async (tx: Prisma.TransactionClient) => {
      if (!transaction)
        await lockDocsHierarchy(tx, input.tenantId, input.projectId)
      const publication = await resolvePublicationTx(
        tx,
        input.tenantId,
        input.projectId,
        {
          requested: input.publicationBoundary,
          revision: input.verifiedRevision,
          source: input.publicationSource,
          sourceId: input.publicationSourceId,
          runId: input.publicationRunId,
          providerMergeRevision:
            input.publicationBoundary === 'provider-merge'
              ? input.verifiedRevision
              : null,
        }
      )
      const target = await tx.docsSection.findFirstOrThrow({
        where: {
          id: sectionId,
          tenantId: input.tenantId,
          projectId: input.projectId,
        },
      })
      await tx.$queryRaw(
        Prisma.sql`SELECT id FROM projects_docs_pages WHERE id = ${target.pageId} FOR UPDATE`
      )
      const current = await tx.docsSection.findUniqueOrThrow({
        where: { id: sectionId },
        include: { generatedSource: true },
      })
      if (
        current.sourceFingerprint === input.sourceFingerprint &&
        current.generatedSource?.generatorVersion === input.generatorVersion &&
        canonicalizeJsonContract(current.generatedSource.snapshotJson) ===
          canonicalizeJsonContract(input.snapshotJson)
      ) {
        return current
      }
      const section = await tx.docsSection.update({
        where: { id: sectionId },
        data: {
          bodyMarkdown: input.bodyMarkdown,
          possiblyStale: false,
          version: { increment: 1 },
          sourceFingerprint: input.sourceFingerprint,
          verifiedRevision: input.verifiedRevision,
          verifiedAt: input.verifiedAt,
          updatedAt: input.updatedAt,
        },
      })
      await tx.docsGeneratedSource.upsert({
        where: { sectionId },
        create: {
          id: input.generatedSourceId,
          tenantId: input.tenantId,
          projectId: input.projectId,
          sectionId,
          generator: input.generator,
          generatorVersion: input.generatorVersion,
          snapshotJson: input.snapshotJson,
          rendererKey: input.rendererKey,
          sourceFingerprint: input.sourceFingerprint,
          verifiedSha: input.verifiedRevision,
          lastRefreshedAt: input.verifiedAt,
        },
        update: {
          generator: input.generator,
          generatorVersion: input.generatorVersion,
          snapshotJson: input.snapshotJson,
          rendererKey: input.rendererKey,
          sourceFingerprint: input.sourceFingerprint,
          verifiedSha: input.verifiedRevision,
          lastRefreshedAt: input.verifiedAt,
        },
      })
      await tx.docsSearchDocument.deleteMany({
        where: {
          tenantId: input.tenantId,
          projectId: input.projectId,
          sectionId,
        },
      })
      await tx.docsSearchDocument.create({
        data: {
          id: generateId('docsSearchDocument'),
          tenantId: input.tenantId,
          projectId: input.projectId,
          pageId: section.pageId,
          sectionId,
          title: section.title,
          body: flattenReferenceSnapshot(input.snapshotJson),
          updatedAt: input.updatedAt,
        },
      })
      const page = await tx.docsPage.findUniqueOrThrow({
        where: { id: section.pageId },
      })
      const sections = await tx.docsSection.findMany({
        where: { pageId: page.id },
        orderBy: { order: 'asc' },
      })
      const revisionId = generateId('docsRevision')
      await tx.docsRevision.create({
        data: {
          id: revisionId,
          tenantId: input.tenantId,
          projectId: input.projectId,
          pageId: page.id,
          state: 'published',
          baseRevision: page.publishedRevisionId,
          baseStructureVersion: page.structureVersion,
          mergeRevision:
            (input.publicationBoundary ?? 'provider-merge') === 'provider-merge'
              ? input.verifiedRevision
              : null,
          publicationBoundary: publication.boundary,
          publicationRevision: publication.revision,
          publicationEvidence: publication.evidence,
          runId: input.publicationRunId ?? null,
          draftedByKind: 'generator',
          draftedById: null,
          reason: `Refresh ${input.generator} reference from its canonical source.`,
          createdAt: input.updatedAt,
          publishedAt: input.updatedAt,
          sections: {
            create: sections.map((row) => ({
              id: generateId('docsRevisionSection'),
              sectionId: row.id,
              key: row.key,
              title: row.title,
              order: row.order,
              owner: row.owner,
              bodyMarkdown: row.bodyMarkdown,
              contentFormat: row.contentFormat,
              contentJson: row.contentJson ?? Prisma.JsonNull,
              provenance: row.provenance ?? Prisma.JsonNull,
              version: row.version,
              baseVersion: row.id === sectionId ? row.version - 1 : row.version,
              baseBodyMarkdown:
                row.id === sectionId ? current.bodyMarkdown : row.bodyMarkdown,
            })),
          },
        },
      })
      await tx.docsRevision.updateMany({
        where: { pageId: page.id, state: 'published', id: { not: revisionId } },
        data: { state: 'superseded' },
      })
      await tx.docsPage.update({
        where: { id: page.id },
        data: { publishedRevisionId: revisionId, updatedAt: input.updatedAt },
      })
      await tx.docsPublication.create({
        data: {
          id: generateId('docsPublication'),
          tenantId: input.tenantId,
          projectId: input.projectId,
          pageId: page.id,
          revisionId,
          visibility: page.visibility,
          publishedByKind: 'generator',
          publishedAt: input.updatedAt,
          createdAt: input.updatedAt,
        },
      })
      return section
    }
  )
}
