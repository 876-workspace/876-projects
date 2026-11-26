import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import {
  flattenReferenceSnapshot,
  docsProjectProfileSchema,
  docsUnitKey,
  DOCS_TEMPLATES,
  normalizeRepositoryPath,
  type DocsCollectorSnapshot,
} from '@876/projects/contracts'
import {
  canonicalizeJsonContract,
  fingerprintJsonContract,
} from '@876/projects/fingerprints'
import type {
  DocsPublicationBoundary,
  DocsSourceEvidence,
} from '@876/projects/contracts'
import { resolvePublicationTx } from './docs.publication.repository.js'
import { withDocsTransaction } from './docs.transaction.repository.js'
import { lockDocsHierarchy } from './docs.hierarchy.repository.js'
import { ownerEntitiesForPaths } from './docs.requirements.repository.js'
import { unitContainerPath } from './docs.unit-entity.js'

/** Resolve the whole export before writing so a missing owner cannot publish a partial catalog. */
export async function prepareStatisticReferences(
  tenantId: string,
  projectId: string,
  snapshot: Extract<DocsCollectorSnapshot, { collectorKey: 'statistics' }>,
  tx: Prisma.TransactionClient
) {
  const config = await tx.docsProjectConfig.findFirst({
    where: { tenantId, projectId },
  })
  const profile = config?.profile
    ? docsProjectProfileSchema.parse(config.profile)
    : null
  const entries = [
    ...snapshot.payload.metrics.map((entry) => ({
      kind: 'metric' as const,
      entry,
    })),
    ...snapshot.payload.reports.map((entry) => ({
      kind: 'analytics-report' as const,
      entry,
    })),
  ].map((item) => {
    const [path, symbol] = item.entry.source.split('#')
    return { ...item, path: normalizeRepositoryPath(path!), symbol }
  })
  const owners = await ownerEntitiesForPaths(
    tx,
    tenantId,
    projectId,
    entries.map((item) => item.path)
  )
  const targets = []
  const keys = new Set<string>()
  for (const item of entries) {
    const owner = owners.find((candidate) => candidate.path === item.path)
    if (!owner)
      return {
        targets: null,
        error: 'projects/docs-unit-owner-not-found' as const,
      }
    const container = unitContainerPath(item.path, profile)
    const unitKey = docsUnitKey(
      item.kind,
      container,
      `${item.entry.owner}.${item.entry.key}`
    )
    if (keys.has(unitKey))
      return { targets: null, error: 'projects/invalid-request' as const }
    keys.add(unitKey)
    const area = item.entry.module
      ? await tx.softwareEntity.findFirst({
          where: {
            tenantId,
            projectId,
            kind: 'area',
            archivedAt: null,
            attributes: { path: ['moduleKey'], equals: item.entry.module },
          },
          select: { id: true },
          orderBy: { id: 'asc' },
        })
      : null
    const page = await tx.docsPage.findFirst({
      where: { tenantId, projectId, unitKey },
      include: { sections: { include: { generatedSource: true } } },
    })
    const fields = page?.sections.find((section) => section.key === 'fields')
    const previous = fields?.generatedSource?.snapshotJson
    const previousSource =
      previous && typeof previous === 'object' && !Array.isArray(previous)
        ? previous
        : null
    if (
      (page && (page.lifecycle !== 'active' || page.unitKind !== item.kind)) ||
      (fields &&
        (fields.owner !== 'generated-schema' ||
          fields.generatedSource?.generator !== 'statistics')) ||
      (previousSource &&
        (previousSource.sourceId !== snapshot.sourceId ||
          previousSource.sourcePath !== snapshot.sourcePath))
    )
      return { targets: null, error: 'projects/docs-section-conflict' as const }
    targets.push({
      ...item,
      unitKey,
      entityId: owner.entityId,
      areaId: area?.id ?? null,
      previousAreaId: previousSource?.areaId,
      page,
      fields,
    })
  }
  return { targets, error: null }
}

export async function ensureStatisticReference(
  tenantId: string,
  projectId: string,
  target: NonNullable<
    Awaited<ReturnType<typeof prepareStatisticReferences>>['targets']
  >[number],
  now: bigint,
  tx: Prisma.TransactionClient
) {
  const template = DOCS_TEMPLATES[target.kind]
  const pageData = {
    entityId: target.entityId,
    title: `${target.entry.owner}.${target.entry.key}`,
    summary: target.entry.definition.slice(0, 160),
    unitKind: target.kind,
    unitKey: target.unitKey,
    unitStatus: 'verified',
    mode: template.mode,
    sourceAnchors: [
      {
        path: target.path,
        ...(target.symbol ? { symbol: target.symbol } : {}),
      },
    ],
    updatedAt: now,
  }
  const page = target.page
    ? await tx.docsPage.update({
        where: { id: target.page.id },
        data: pageData,
      })
    : await tx.docsPage.create({
        data: {
          id: generateId('docsPage'),
          tenantId,
          projectId,
          key: `unit-${fingerprintJsonContract('collector-snapshot', { unitKey: target.unitKey }).fingerprint.slice(4, 36)}`,
          audience: 'developer',
          visibility: 'internal',
          createdAt: now,
          ...pageData,
        },
      })
  const fields =
    target.fields ??
    (await tx.docsSection.create({
      data: {
        id: generateId('docsSection'),
        tenantId,
        projectId,
        pageId: page.id,
        key: 'fields',
        title: template.title,
        order: 0,
        owner: 'generated-schema',
        createdAt: now,
        updatedAt: now,
      },
    }))
  // Only seed prose on creation. Subsequent refreshes leave authored sections alone.
  if (!target.page)
    for (const [index, heading] of template.sections.entries())
      await tx.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: page.id,
          key: `section-${index + 1}`,
          title: heading,
          order: index + 1,
          owner: 'authored',
          bodyMarkdown: '',
          createdAt: now,
          updatedAt: now,
        },
      })
  if (
    typeof target.previousAreaId === 'string' &&
    target.previousAreaId !== target.areaId
  )
    await tx.docsPageLink.deleteMany({
      where: {
        tenantId,
        projectId,
        pageId: page.id,
        targetType: 'software-entity',
        targetId: target.previousAreaId,
        relation: 'covers',
      },
    })
  if (target.areaId)
    await tx.docsPageLink.createMany({
      data: [
        {
          id: generateId('docsPageLink'),
          tenantId,
          projectId,
          pageId: page.id,
          targetType: 'software-entity',
          targetId: target.areaId,
          relation: 'covers',
          createdAt: now,
        },
      ],
      skipDuplicates: true,
    })
  return { page, fields }
}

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
    rendererKey: string | null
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
        where: {
          tenantId_sectionId: { tenantId: input.tenantId, sectionId },
        },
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
