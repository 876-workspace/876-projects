import {
  DOCS_TEMPLATES,
  docsProjectProfileSchema,
  docsSetForPage,
  docsUnitKey,
  errorCatalogSnapshotSchema,
  errorAnnotationSchema,
  normalizeRepositoryPath,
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
import { provisionPublicationTx } from './docs.publications.repository.js'
import {
  resolvePublicationTx,
  type PublicationInput,
} from './docs.publication.repository.js'
import { ownerEntitiesForPaths } from './docs.requirements.repository.js'
import { unitContainerPath } from './docs.unit-entity.js'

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
/**
 * Stores a propose-only annotation as a draft (D11). The published
 * annotation, its version and its fingerprint stay as they are.
 */
export function draftErrorAnnotation(
  tenantId: string,
  projectId: string,
  code: string,
  input: ErrorAnnotationPatch,
  provenance: DocsProvenance,
  executionId: string | null
) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(hashtext(${tenantId}), hashtext(${projectId + ':' + code}))`
    )
    const where = { tenantId_projectId_code: { tenantId, projectId, code } }
    const previous = await tx.docsErrorAnnotation.findUnique({ where })
    const { expectedVersion: _expectedVersion, ...patch } = input
    void _expectedVersion
    const base = previous?.draftAnnotation ?? previous?.annotation ?? {}
    const draft = errorAnnotationSchema.parse({
      ...errorAnnotationSchema.parse(base),
      ...patch,
    })
    const now = BigInt(Math.floor(Date.now() / 1000))
    const row = await tx.docsErrorAnnotation.upsert({
      where,
      create: {
        id: generateId('docsErrorAnnotation'),
        tenantId,
        projectId,
        code,
        annotation: errorAnnotationSchema.parse({}),
        version: 0,
        draftAnnotation: draft,
        draftProvenance: provenance,
        draftedAt: now,
        draftExecutionId: executionId,
        updatedAt: now,
      },
      update: {
        draftAnnotation: draft,
        draftProvenance: provenance,
        draftedAt: now,
        draftExecutionId: executionId,
      },
    })
    return { row, draft }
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
        // Publishing supersedes a waiting draft.
        draftAnnotation: Prisma.DbNull,
        draftProvenance: Prisma.DbNull,
        draftedAt: null,
        draftExecutionId: null,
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
  generator: 'openapi' | 'error-catalog' | 'mcp-tool-registry'
) {
  const key =
    generator === 'openapi'
      ? 'api/reference'
      : generator === 'mcp-tool-registry'
        ? 'api/mcp-tools'
        : 'api/errors'
  const now = BigInt(Math.floor(Date.now() / 1000))
  return prisma.$transaction(async (tx) => {
    await lockDocsHierarchy(tx, tenantId, projectId)
    let parent = await tx.docsPage.findUnique({
      where: { projectId_key: { projectId, key: 'api' } },
    })
    if (parent && parent.archivedAt != null) return null
    if (!parent)
      parent = await tx.docsPage.create({
        data: {
          id: generateId('docsPage'),
          tenantId,
          projectId,
          // Generated reference pages have no unit kind, so the publication
          // comes from the generator, not the insert trigger (D02).
          publicationId: (
            await provisionPublicationTx(tx, {
              tenantId,
              projectId,
              kind: 'api-reference',
            })
          ).publication.id,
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
        page.lifecycle !== 'active' ||
        page.archivedAt != null)
    )
      return null
    if (!page)
      page = await tx.docsPage.create({
        data: {
          id: generateId('docsPage'),
          tenantId,
          projectId,
          publicationId: (
            await provisionPublicationTx(tx, {
              tenantId,
              projectId,
              kind:
                docsSetForPage({ unitKind: null, generator }) ??
                'api-reference',
            })
          ).publication.id,
          key,
          title:
            generator === 'openapi'
              ? 'HTTP API'
              : generator === 'mcp-tool-registry'
                ? 'MCP tools'
                : 'Errors',
          summary:
            generator === 'openapi'
              ? 'HTTP endpoints, parameters, schemas and responses.'
              : generator === 'mcp-tool-registry'
                ? 'MCP tools, descriptions and input schemas.'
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
    const owner =
      generator === 'openapi'
        ? 'generated-openapi'
        : generator === 'mcp-tool-registry'
          ? 'generated-tool-registry'
          : 'hybrid'
    if (section && section.owner !== owner) return null
    if (!section)
      section = await tx.docsSection.create({
        data: {
          id: generateId('docsSection'),
          tenantId,
          projectId,
          pageId: page.id,
          key: generator,
          title:
            generator === 'openapi' || generator === 'mcp-tool-registry'
              ? 'Reference'
              : 'Error catalog',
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
    await tx.docsPageRelease.create({
      data: {
        id: generateId('docsPageRelease'),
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

const TYPEDOC_GENERATOR_KEYS = {
  'sdk-resource': ['name', 'package', 'object', 'methods'],
  'sdk-method': ['resource', 'signature', 'parameters', 'returns'],
} as const

function parseExistingUnitFields(
  bodyMarkdown: string | null | undefined
): Record<string, unknown> {
  if (typeof bodyMarkdown !== 'string') return {}
  const trimmed = bodyMarkdown.trim()
  const inner = trimmed.startsWith('```')
    ? trimmed.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```$/, '')
    : trimmed
  try {
    const parsed: unknown = JSON.parse(inner)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {}
  } catch {
    return {}
  }
}

export async function prepareTypedocReferences(
  tenantId: string,
  projectId: string,
  snapshot: Extract<DocsCollectorSnapshot, { collectorKey: 'typedoc' }>,
  tx: Prisma.TransactionClient
) {
  const config = await tx.docsProjectConfig.findFirst({
    where: { tenantId, projectId },
  })
  const profile = config?.profile
    ? docsProjectProfileSchema.parse(config.profile)
    : null

  const rawEntries: Array<
    | {
        kind: 'sdk-resource'
        name: string
        title: string
        path: string
        symbol?: string
        generatedFields: Record<string, unknown>
      }
    | {
        kind: 'sdk-method'
        name: string
        title: string
        path: string
        symbol?: string
        generatedFields: Record<string, unknown>
      }
  > = []

  for (const resource of snapshot.payload.resources) {
    const firstSource = resource.methods[0]?.source ?? snapshot.sourcePath
    const [rawResourcePath, resourceSymbol] = firstSource.split('#')
    const resourcePath = normalizeRepositoryPath(rawResourcePath!)
    const resourceContainer = unitContainerPath(resourcePath, profile)
    const resourceUnitKey = docsUnitKey(
      'sdk-resource',
      resourceContainer,
      resource.name
    )

    const methodUnitKeys: string[] = []
    const methodItems: typeof rawEntries = []

    for (const method of resource.methods) {
      const [rawMethodPath, methodSymbol] = method.source.split('#')
      const methodPath = normalizeRepositoryPath(rawMethodPath!)
      const methodContainer = unitContainerPath(methodPath, profile)
      const methodIdentity = method.name.startsWith(`${resource.name}.`)
        ? method.name
        : `${resource.name}.${method.name}`
      const methodUnitKey = docsUnitKey(
        'sdk-method',
        methodContainer,
        methodIdentity
      )
      methodUnitKeys.push(methodUnitKey)
      methodItems.push({
        kind: 'sdk-method',
        name: methodIdentity,
        title: methodIdentity,
        path: methodPath,
        symbol: methodSymbol,
        generatedFields: {
          resource: resourceUnitKey,
          signature: method.signature,
          parameters: method.parameters,
          returns: method.returns,
        },
      })
    }

    rawEntries.push({
      kind: 'sdk-resource',
      name: resource.name,
      title: resource.name,
      path: resourcePath,
      symbol: resourceSymbol,
      generatedFields: {
        name: resource.name,
        package: resource.importPath,
        object: resource.object,
        methods: methodUnitKeys,
      },
    })
    rawEntries.push(...methodItems)
  }

  const lookupPaths = [
    ...new Set([
      ...rawEntries.map((item) => item.path),
      normalizeRepositoryPath(snapshot.sourcePath.split('#')[0]!),
    ]),
  ]
  const owners = await ownerEntitiesForPaths(
    tx,
    tenantId,
    projectId,
    lookupPaths
  )

  const targets = []
  const keys = new Set<string>()
  const packageEntityIds = new Set<string>()

  for (const owner of owners) {
    if (owner.entityKind === 'package') {
      packageEntityIds.add(owner.entityId)
    }
  }

  for (const item of rawEntries) {
    const owner = owners.find((candidate) => candidate.path === item.path)
    if (!owner) {
      return {
        targets: null,
        packageEntityIds: [] as string[],
        error: 'projects/docs-unit-owner-not-found' as const,
      }
    }
    packageEntityIds.add(owner.entityId)
    const container = unitContainerPath(item.path, profile)
    const unitKey = docsUnitKey(item.kind, container, item.name)
    if (keys.has(unitKey)) {
      return {
        targets: null,
        packageEntityIds: [] as string[],
        error: 'projects/invalid-request' as const,
      }
    }
    keys.add(unitKey)

    const page = await tx.docsPage.findFirst({
      where: { tenantId, projectId, unitKey },
      include: { sections: { include: { generatedSource: true } } },
    })
    const fields = page?.sections.find((section) => section.key === 'fields')
    const previous = fields?.generatedSource?.snapshotJson
    const previousSource =
      previous && typeof previous === 'object' && !Array.isArray(previous)
        ? (previous as Record<string, unknown>)
        : null
    if (
      (page &&
        (page.lifecycle !== 'active' ||
          page.archivedAt != null ||
          page.unitKind !== item.kind)) ||
      (fields &&
        (!fields.generatedSource ||
          fields.generatedSource.generator !== 'typedoc' ||
          (fields.owner !== 'hybrid' &&
            fields.owner !== 'authored' &&
            fields.owner !== 'generated-typedoc'))) ||
      (previousSource &&
        (previousSource.sourceId !== snapshot.sourceId ||
          previousSource.sourcePath !== snapshot.sourcePath))
    ) {
      return {
        targets: null,
        packageEntityIds: [] as string[],
        error: 'projects/docs-section-conflict' as const,
      }
    }

    const existingFields = parseExistingUnitFields(fields?.bodyMarkdown)
    const preservedFields: Record<string, unknown> = {}
    const ownedSet = new Set<string>(TYPEDOC_GENERATOR_KEYS[item.kind])
    for (const [k, v] of Object.entries(existingFields)) {
      if (!ownedSet.has(k)) {
        preservedFields[k] = v
      }
    }
    const mergedFields: Record<string, unknown> = {
      ...item.generatedFields,
      ...preservedFields,
    }

    targets.push({
      ...item,
      unitKey,
      entityId: owner.entityId,
      mergedFields,
      page,
      fields,
    })
  }

  return {
    targets,
    packageEntityIds: [...packageEntityIds],
    error: null,
  }
}

export async function updateTypedocPackageVersions(
  tenantId: string,
  projectId: string,
  packageEntityIds: readonly string[],
  version: string | null,
  tx: Prisma.TransactionClient
): Promise<boolean> {
  if (version === null || packageEntityIds.length === 0) return false
  const entities = await tx.softwareEntity.findMany({
    where: {
      tenantId,
      projectId,
      id: { in: [...packageEntityIds] },
      archivedAt: null,
    },
  })
  let updated = false
  for (const entity of entities) {
    if (entity.kind !== 'package') continue
    const currentAttrs =
      'attributes' in entity &&
      entity.attributes &&
      typeof entity.attributes === 'object' &&
      !Array.isArray(entity.attributes)
        ? (entity.attributes as Record<string, unknown>)
        : {}
    if (currentAttrs.version === version) continue
    const nextAttrs = { ...currentAttrs, version }
    if (
      'update' in tx.softwareEntity &&
      typeof tx.softwareEntity.update === 'function'
    ) {
      await tx.softwareEntity.update({
        where: { id: entity.id },
        data: { attributes: nextAttrs as Prisma.InputJsonValue },
      })
    } else {
      Object.assign(entity, { attributes: nextAttrs })
    }
    updated = true
  }
  return updated
}

export async function ensureTypedocReference(
  tenantId: string,
  projectId: string,
  target: NonNullable<
    Awaited<ReturnType<typeof prepareTypedocReferences>>['targets']
  >[number],
  now: bigint,
  tx: Prisma.TransactionClient
) {
  const template = DOCS_TEMPLATES[target.kind]
  const descriptionSummary =
    typeof target.mergedFields.description === 'string' &&
    target.mergedFields.description.trim()
      ? target.mergedFields.description.trim().slice(0, 160)
      : target.kind === 'sdk-method' &&
          typeof target.mergedFields.signature === 'string'
        ? target.mergedFields.signature.slice(0, 160)
        : `${target.title} (${String(target.mergedFields.package ?? 'SDK')})`.slice(
            0,
            160
          )
  const pageData = {
    entityId: target.entityId,
    title: target.title,
    summary: descriptionSummary,
    unitKind: target.kind,
    unitKey: target.unitKey,
    unitStatus: target.page?.unitStatus ?? 'draft',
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
        owner: 'hybrid',
        createdAt: now,
        updatedAt: now,
      },
    }))
  if (!target.page) {
    for (const [index, heading] of template.sections.entries()) {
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
    }
  }
  return { page, fields }
}

const SCHEMA_GENERATOR_KEYS = [
  'name',
  'table',
  'fields',
  'relations',
  'indexes',
  'constraints',
] as const

export async function prepareSchemaReferences(
  tenantId: string,
  projectId: string,
  snapshot: Extract<DocsCollectorSnapshot, { collectorKey: 'schema' }>,
  tx: Prisma.TransactionClient
) {
  const config = await tx.docsProjectConfig.findFirst({
    where: { tenantId, projectId },
  })
  const profile = config?.profile
    ? docsProjectProfileSchema.parse(config.profile)
    : null

  const sourcePath = normalizeRepositoryPath(snapshot.sourcePath.split('#')[0]!)
  const container = unitContainerPath(sourcePath, profile)
  const owners = await ownerEntitiesForPaths(tx, tenantId, projectId, [
    ...new Set([sourcePath, container]),
  ])
  const sourceOwner = owners.find((candidate) => candidate.path === sourcePath)
  const containerOwner = owners.find(
    (candidate) => candidate.path === container
  )
  const dedicatedOwnerId =
    sourceOwner && sourceOwner.entityId !== containerOwner?.entityId
      ? sourceOwner.entityId
      : null
  const containerEntityId =
    containerOwner?.entityId ?? sourceOwner?.entityId ?? null

  const targets = []
  const keys = new Set<string>()
  const ownedSet = new Set<string>(SCHEMA_GENERATOR_KEYS)

  for (const model of snapshot.payload.models) {
    const unitKey = docsUnitKey('data-model', container, model.name)
    if (keys.has(unitKey)) {
      return {
        targets: null,
        error: 'projects/invalid-request' as const,
      }
    }
    keys.add(unitKey)

    const page = await tx.docsPage.findFirst({
      where: { tenantId, projectId, unitKey },
      include: { sections: { include: { generatedSource: true } } },
    })
    const fields = page?.sections.find((section) => section.key === 'fields')
    const previous = fields?.generatedSource?.snapshotJson
    const previousSource =
      previous && typeof previous === 'object' && !Array.isArray(previous)
        ? (previous as Record<string, unknown>)
        : null
    if (
      (page &&
        (page.lifecycle !== 'active' ||
          page.archivedAt != null ||
          page.unitKind !== 'data-model')) ||
      (fields &&
        (!fields.generatedSource ||
          fields.generatedSource.generator !== 'schema' ||
          (fields.owner !== 'hybrid' &&
            fields.owner !== 'authored' &&
            fields.owner !== 'generated-schema'))) ||
      (previousSource &&
        (previousSource.sourceId !== snapshot.sourceId ||
          previousSource.sourcePath !== snapshot.sourcePath))
    ) {
      return {
        targets: null,
        error: 'projects/docs-section-conflict' as const,
      }
    }

    const constraints = [
      ...model.indexes
        .filter((idx) => idx.kind === 'id' || idx.kind === 'unique')
        .map((idx) => `${idx.kind}(${idx.fields.join(', ')})`),
      ...model.relations
        .filter((rel) => rel.onDelete !== null)
        .map(
          (rel) => `${rel.field} -> ${rel.target} (onDelete: ${rel.onDelete})`
        ),
    ]
    const generatedFields: Record<string, unknown> = {
      name: model.name,
      table: model.table,
      fields: model.fields.map((f) => ({
        name: f.name,
        type: f.list ? `${f.type}[]` : f.type,
        required: !f.nullable,
        nullable: f.nullable,
        list: f.list,
        default: f.default,
        attributes: f.attributes,
      })),
      relations: model.relations,
      indexes: model.indexes.map(
        (idx) => `${idx.kind}(${idx.fields.join(', ')})`
      ),
      constraints,
    }

    const existingFields = parseExistingUnitFields(fields?.bodyMarkdown)
    const preservedFields: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(existingFields)) {
      if (!ownedSet.has(k)) {
        preservedFields[k] = v
      }
    }
    const mergedFields: Record<string, unknown> = {
      ...generatedFields,
      ...preservedFields,
    }

    targets.push({
      kind: 'data-model' as const,
      name: model.name,
      title: model.name,
      path: sourcePath,
      symbol: model.name,
      unitKey,
      entityId: page?.entityId ?? dedicatedOwnerId,
      containerEntityId,
      mergedFields,
      page,
      fields,
    })
  }

  return {
    targets,
    error: null,
  }
}

export async function ensureSchemaReference(
  tenantId: string,
  projectId: string,
  target: NonNullable<
    Awaited<ReturnType<typeof prepareSchemaReferences>>['targets']
  >[number],
  now: bigint,
  tx: Prisma.TransactionClient
) {
  let entityId = target.entityId
  if (!entityId) {
    const entityKey = `unit-${fingerprintJsonContract('collector-snapshot', { unitKey: target.unitKey }).fingerprint.slice(4, 36)}`
    const modelEntity = await tx.softwareEntity.upsert({
      where: {
        tenantId_projectId_key: {
          tenantId,
          projectId,
          key: entityKey,
        },
      },
      create: {
        id: generateId('softwareEntity'),
        tenantId,
        projectId,
        key: entityKey,
        kind: 'data-model',
        profile: 'data-model',
        name: target.name,
        origin: 'agent',
        evidenceSource: 'repository',
        ...(target.containerEntityId
          ? { parentEntityId: target.containerEntityId }
          : {}),
        createdAt: now,
        updatedAt: now,
      },
      update: {
        archivedAt: null,
        name: target.name,
        ...(target.containerEntityId
          ? { parentEntityId: target.containerEntityId }
          : {}),
        updatedAt: now,
      },
      select: { id: true },
    })
    entityId = modelEntity.id
  }

  const template = DOCS_TEMPLATES['data-model']
  const descriptionSummary =
    typeof target.mergedFields.description === 'string' &&
    target.mergedFields.description.trim()
      ? target.mergedFields.description.trim().slice(0, 160)
      : target.mergedFields.table
        ? `${target.title} (${String(target.mergedFields.table)})`.slice(0, 160)
        : `${target.title} data model`.slice(0, 160)
  const pageData = {
    entityId,
    title: target.title,
    summary: descriptionSummary,
    unitKind: 'data-model' as const,
    unitKey: target.unitKey,
    unitStatus: target.page?.unitStatus ?? 'draft',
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
        owner: 'hybrid',
        createdAt: now,
        updatedAt: now,
      },
    }))
  if (!target.page) {
    for (const [index, heading] of template.sections.entries()) {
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
    }
  }
  return { page, fields, entityId }
}
