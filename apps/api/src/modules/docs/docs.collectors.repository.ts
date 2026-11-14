import {
  errorCatalogSnapshotSchema,
  errorAnnotationSchema,
  type DocsCollectorSnapshot,
  type ErrorAnnotationPatch,
  type DocsProvenance,
} from '@876/projects/contracts'
import {
  canonicalizeJsonContract,
  fingerprintJsonContract,
} from '@876/projects/fingerprints'
import { Prisma } from '../../db/generated/prisma/client.js'
import { prisma } from '../../db/index.js'
import { generateId } from '../../platform/ids.js'
import { lockDocsHierarchy } from './docs.hierarchy.repository.js'
import {
  resolvePublicationTx,
  type PublicationInput,
} from './docs.publication.repository.js'

export function resolveCollectorPublication(
  tenantId: string,
  projectId: string,
  input: PublicationInput
) {
  return prisma.$transaction((tx) =>
    resolvePublicationTx(tx, tenantId, projectId, input)
  )
}
export function withCatalogRefresh<T>(
  tenantId: string,
  projectId: string,
  key: string,
  work: (tx: Prisma.TransactionClient) => Promise<T>
) {
  return prisma.$transaction(
    async (tx) => {
      await lockDocsHierarchy(tx, tenantId, projectId)
      await tx.$executeRaw(
        Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${projectId + ':catalog:' + key}))`
      )
      return work(tx)
    },
    { timeout: 30000 }
  )
}

export async function storeSnapshot(
  tenantId: string,
  projectId: string,
  input: DocsCollectorSnapshot
) {
  return prisma.$transaction(async (tx) => {
    const previous = await snapshotForRefresh(tenantId, projectId, input, tx)
    const where = {
      tenantId_projectId_sourceId_collectorKey_sourcePath: {
        tenantId,
        projectId,
        sourceId: input.sourceId,
        collectorKey: input.collectorKey,
        sourcePath: input.sourcePath,
      },
    }
    if (
      previous &&
      (previous.collectedAt > BigInt(input.collectedAt) ||
        (previous.collectedAt === BigInt(input.collectedAt) &&
          (previous.fingerprint !== input.fingerprint ||
            previous.observedRevision !== input.observedRevision)))
    )
      return previous
    if (
      previous &&
      previous.fingerprint === input.fingerprint &&
      previous.observedRevision === input.observedRevision &&
      previous.collectorVersion === input.collectorVersion &&
      previous.collectedAt === BigInt(input.collectedAt)
    )
      return previous
    let history: Prisma.InputJsonValue = []
    if (input.collectorKey === '876-error-registry' && previous) {
      const old = errorCatalogSnapshotSchema.parse(previous.payload)
      const retained = errorCatalogSnapshotSchema.parse({
        errors: previous.history,
      }).errors
      const currentCodes = new Set(
        input.payload.errors.map((error) => error.code)
      )
      history = [
        ...new Map(
          [...retained, ...old.errors]
            .filter((error) => !currentCodes.has(error.code))
            .map((error) => [
              error.code,
              { ...error, state: error.renamedTo ? 'renamed' : 'removed' },
            ])
        ).values(),
      ].slice(-2000)
    }
    const data = {
      collectorVersion: input.collectorVersion,
      trust: input.trust,
      observedRevision: input.observedRevision,
      fingerprint: input.fingerprint,
      payload: input.payload as Prisma.InputJsonValue,
      history,
      collectedAt: BigInt(input.collectedAt),
    }
    return tx.docsCollectorSnapshot.upsert({
      where,
      create: {
        id: generateId('docsCollectorSnapshot'),
        tenantId,
        projectId,
        sourceId: input.sourceId,
        collectorKey: input.collectorKey,
        sourcePath: input.sourcePath,
        ...data,
      },
      update: data,
    })
  })
}

/** Keep this canonical source stable until the generated pages commit. */
export async function snapshotForRefresh(
  tenantId: string,
  projectId: string,
  input: DocsCollectorSnapshot,
  tx: Prisma.TransactionClient
) {
  await tx.$executeRaw(
    Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${projectId + input.sourceId + input.collectorKey + input.sourcePath}))`
  )
  return tx.docsCollectorSnapshot.findUnique({
    where: {
      tenantId_projectId_sourceId_collectorKey_sourcePath: {
        tenantId,
        projectId,
        sourceId: input.sourceId,
        collectorKey: input.collectorKey,
        sourcePath: input.sourcePath,
      },
    },
  })
}

export function snapshotsForProject(
  tenantId: string,
  projectId: string,
  collectorKey: string,
  transaction: Prisma.TransactionClient = prisma
) {
  return transaction.docsCollectorSnapshot.findMany({
    where: { tenantId, projectId, collectorKey },
    orderBy: { collectedAt: 'desc' },
    take: 51,
  })
}
export function annotationsForProject(
  tenantId: string,
  projectId: string,
  transaction: Prisma.TransactionClient = prisma
) {
  return transaction.docsErrorAnnotation.findMany({
    where: { tenantId, projectId },
    take: 2000,
  })
}
export function annotateError(
  tenantId: string,
  projectId: string,
  code: string,
  input: ErrorAnnotationPatch,
  provenance: DocsProvenance
) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${projectId + ':' + code}))`
    )
    const where = { tenantId_projectId_code: { tenantId, projectId, code } }
    const previous = await tx.docsErrorAnnotation.findUnique({ where })
    const { expectedVersion, ...patch } = input
    const annotation = errorAnnotationSchema.parse({
      ...(previous ? errorAnnotationSchema.parse(previous.annotation) : {}),
      ...patch,
    })
    const { verifiedAt: _verifiedAt, ...semanticEvidence } = provenance
    void _verifiedAt
    semanticEvidence.sources = [...semanticEvidence.sources].sort((a, b) =>
      canonicalizeJsonContract(a).localeCompare(canonicalizeJsonContract(b))
    )
    const requestFingerprint = fingerprintJsonContract('error-annotation', {
      annotation,
      evidence: semanticEvidence,
    }).fingerprint
    if (previous?.requestFingerprint === requestFingerprint)
      return { row: previous, changed: false }
    if (
      previous
        ? expectedVersion !== previous.version
        : expectedVersion !== undefined && expectedVersion !== 0
    )
      return null
    const row = await tx.docsErrorAnnotation.upsert({
      where,
      create: {
        id: generateId('docsErrorAnnotation'),
        tenantId,
        projectId,
        code,
        annotation,
        provenance,
        requestFingerprint,
        version: 1,
        updatedAt: BigInt(Math.floor(Date.now() / 1000)),
      },
      update: {
        annotation,
        provenance,
        requestFingerprint,
        version: { increment: 1 },
        updatedAt: BigInt(Math.floor(Date.now() / 1000)),
      },
    })
    return { row, changed: true }
  })
}

export async function ensureReferenceSection(
  tenantId: string,
  projectId: string,
  entityId: string,
  generator: 'openapi' | 'error-catalog'
) {
  const key = generator === 'openapi' ? 'api/reference' : 'api/errors'
  const now = BigInt(Math.floor(Date.now() / 1000))
  return prisma.$transaction(async (tx) => {
    await lockDocsHierarchy(tx, tenantId, projectId)
    let parent = await tx.docsPage.findUnique({
      where: { projectId_key: { projectId, key: 'api' } },
    })
    if (!parent)
      parent = await tx.docsPage.create({
        data: {
          id: generateId('docsPage'),
          tenantId,
          projectId,
          key: 'api',
          title: 'API Reference',
          summary: 'Interfaces, schemas and error recovery.',
          mode: 'overview',
          audience: 'developer',
          visibility: 'internal',
          createdAt: now,
          updatedAt: now,
        },
      })
    let page = await tx.docsPage.findUnique({
      where: { projectId_key: { projectId, key } },
    })
    if (
      page &&
      (page.tenantId !== tenantId ||
        page.entityId !== entityId ||
        page.lifecycle !== 'active')
    )
      return null
    if (!page)
      page = await tx.docsPage.create({
        data: {
          id: generateId('docsPage'),
          tenantId,
          projectId,
          key,
          title: generator === 'openapi' ? 'HTTP API' : 'Errors',
          summary:
            generator === 'openapi'
              ? 'HTTP endpoints, parameters, schemas and responses.'
              : 'Error codes, meanings, triggers and recovery.',
          mode: 'reference',
          audience: 'developer',
          entityId,
          parentPageId: parent.id,
          createdAt: now,
          updatedAt: now,
        },
      })
    let section = await tx.docsSection.findUnique({
      where: { pageId_key: { pageId: page.id, key: generator } },
    })
    const owner = generator === 'openapi' ? 'generated-openapi' : 'hybrid'
    if (section && section.owner !== owner) return null
    if (!section)
      section = await tx.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: page.id,
          key: generator,
          title: generator === 'openapi' ? 'Reference' : 'Error catalog',
          order: 0,
          owner,
          createdAt: now,
          updatedAt: now,
        },
      })
    return { section, page, parent }
  })
}

export async function publishReferenceCategory(
  tenantId: string,
  projectId: string,
  pageId: string
) {
  return prisma.$transaction(async (tx) => {
    await lockDocsHierarchy(tx, tenantId, projectId)
    await tx.$queryRaw(
      Prisma.sql`SELECT id FROM projects_docs_pages WHERE id=${pageId} AND tenant_id=${tenantId} AND project_id=${projectId} FOR UPDATE`
    )
    const page = await tx.docsPage.findFirst({
      where: { id: pageId, tenantId, projectId },
    })
    if (!page || page.publishedRevisionId) return
    const now = BigInt(Math.floor(Date.now() / 1000)),
      revisionId = generateId('docsRevision')
    await tx.docsRevision.create({
      data: {
        id: revisionId,
        tenantId,
        projectId,
        pageId,
        state: 'published',
        draftedByKind: 'generator',
        publicationBoundary: null,
        publicationRevision: null,
        publicationEvidence: Prisma.JsonNull,
        reason: 'Reference category containing published reference material.',
        createdAt: now,
        publishedAt: now,
      },
    })
    await tx.docsPage.update({
      where: { id: pageId },
      data: { publishedRevisionId: revisionId },
    })
    await tx.docsPublication.create({
      data: {
        id: generateId('docsPublication'),
        tenantId,
        projectId,
        pageId,
        revisionId,
        visibility: page.visibility,
        publishedByKind: 'generator',
        publishedAt: now,
        createdAt: now,
      },
    })
  })
}
