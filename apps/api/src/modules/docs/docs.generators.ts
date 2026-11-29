import {
  GENERATOR_OWNER,
  docsCollectResultSchema,
  type DocsCollectorSnapshot,
  type DocsRefreshInput,
} from '@876/projects/contracts'
import {
  canonicalizeJsonContract,
  fingerprintJsonContract,
} from '@876/projects/fingerprints'
import { generateReference } from '@876/projects/doc-generators'
import { getError, type ProjectsError } from '../../http/errors.js'
import type { Prisma } from '../../db/generated/prisma/client.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds } from '../../platform/timestamps.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as collectorsRepository from './docs.collectors.repository.js'
import * as repository from './docs.generators.repository.js'
import { buildReferenceFormulaBody } from './docs.reference-generators.js'
import type { PublicationInput } from './docs.publication.repository.js'

export {
  buildCliFormula,
  buildErrorCatalogFormula,
  buildMcpToolFormula,
  buildOpenApiFormula,
  buildPrismaCollectorFormula,
  buildReferenceFormulaBody,
  buildSchemaFormula,
  buildTypeDocCollectorFormula,
  buildTypeDocFormula,
} from './docs.reference-generators.js'

/** TypeDoc snapshots populate generator-owned fields on sdk-resource and sdk-method unit pages while preserving agent-owned fields and prose. */
export async function refreshGeneratedTypedoc(
  tenantId: string,
  projectId: string,
  snapshot: Extract<DocsCollectorSnapshot, { collectorKey: 'typedoc' }>,
  publication: PublicationInput,
  tx: Prisma.TransactionClient
): Promise<ServiceResult<ReturnType<typeof docsCollectResultSchema.parse>>> {
  const prepared = await collectorsRepository.prepareTypedocReferences(
    tenantId,
    projectId,
    snapshot,
    tx
  )
  if (prepared.error) return { data: null, error: getError(prepared.error) }
  await collectorsRepository.updateTypedocPackageVersions(
    tenantId,
    projectId,
    prepared.packageEntityIds,
    snapshot.payload.package.version,
    tx
  )
  const now = BigInt(nowUnixSeconds())
  let refreshed = false,
    pagesCreated = 0
  let pageKey: string | null = null,
    sectionId: string | null = null
  for (const target of prepared.targets) {
    const expectedBodyMarkdown =
      '```json\n' + JSON.stringify(target.mergedFields, null, 2) + '\n```'
    const previousSource =
      target.fields?.generatedSource?.snapshotJson &&
      typeof target.fields.generatedSource.snapshotJson === 'object' &&
      !Array.isArray(target.fields.generatedSource.snapshotJson)
        ? (target.fields.generatedSource.snapshotJson as Record<
            string,
            unknown
          >)
        : null
    const baseSource = {
      fields: target.mergedFields,
      sourceId: snapshot.sourceId,
      sourcePath: snapshot.sourcePath,
      entityId: target.entityId,
    }
    const needsBodyReconcile =
      Boolean(target.fields) &&
      target.fields?.bodyMarkdown !== expectedBodyMarkdown
    const prevRevision =
      typeof previousSource?.reconcileRevision === 'number'
        ? previousSource.reconcileRevision
        : 0
    const reconcileRevision = needsBodyReconcile
      ? prevRevision + 1
      : prevRevision
    const source =
      reconcileRevision > 0 ? { ...baseSource, reconcileRevision } : baseSource
    const fingerprint = fingerprintJsonContract(
      'collector-snapshot',
      source
    ).fingerprint
    if (
      target.page?.publishedRevisionId &&
      target.fields?.sourceFingerprint === fingerprint &&
      target.fields.generatedSource?.generatorVersion ===
        snapshot.collectorVersion &&
      canonicalizeJsonContract(target.fields.generatedSource.snapshotJson) ===
        canonicalizeJsonContract(source) &&
      !needsBodyReconcile
    ) {
      pageKey ??= target.page.key
      sectionId ??= target.fields.id
      continue
    }
    const targetPage = await collectorsRepository.ensureTypedocReference(
      tenantId,
      projectId,
      target,
      now,
      tx
    )
    await repository.refreshSection(
      targetPage.fields.id,
      {
        bodyMarkdown: expectedBodyMarkdown,
        version: targetPage.fields.version + 1,
        sourceFingerprint: fingerprint,
        verifiedRevision: publication.revision ?? null,
        publicationBoundary: publication.requested,
        publicationSource: publication.source ?? undefined,
        publicationSourceId: publication.sourceId ?? undefined,
        publicationRunId: publication.runId ?? undefined,
        verifiedAt: now,
        updatedAt: now,
        generator: 'typedoc',
        generatorVersion: snapshot.collectorVersion,
        snapshotJson: JSON.parse(
          canonicalizeJsonContract(source)
        ) as Prisma.InputJsonValue,
        rendererKey: null,
        generatedSourceId: generateId('docsGeneratedSource'),
        tenantId,
        projectId,
      },
      tx
    )
    refreshed = true
    pagesCreated += Number(!target.page)
    pageKey ??= targetPage.page.key
    sectionId ??= targetPage.fields.id
  }
  return {
    data: docsCollectResultSchema.parse({
      object: 'projects.docs-collection',
      pageKey,
      sectionId,
      refreshed,
      fingerprint: snapshot.fingerprint,
      warnings: [],
      pagesCreated,
    }),
    error: null,
  }
}

/** Schema snapshots populate generator-owned fields on data-model unit pages while preserving agent-owned fields and prose. */
export async function refreshGeneratedSchema(
  tenantId: string,
  projectId: string,
  snapshot: Extract<DocsCollectorSnapshot, { collectorKey: 'schema' }>,
  publication: PublicationInput,
  tx: Prisma.TransactionClient
): Promise<ServiceResult<ReturnType<typeof docsCollectResultSchema.parse>>> {
  const prepared = await collectorsRepository.prepareSchemaReferences(
    tenantId,
    projectId,
    snapshot,
    tx
  )
  if (prepared.error) return { data: null, error: getError(prepared.error) }
  const now = BigInt(nowUnixSeconds())
  let refreshed = false,
    pagesCreated = 0
  let pageKey: string | null = null,
    sectionId: string | null = null
  for (const target of prepared.targets) {
    const expectedBodyMarkdown =
      '```json\n' + JSON.stringify(target.mergedFields, null, 2) + '\n```'
    const previousSource =
      target.fields?.generatedSource?.snapshotJson &&
      typeof target.fields.generatedSource.snapshotJson === 'object' &&
      !Array.isArray(target.fields.generatedSource.snapshotJson)
        ? (target.fields.generatedSource.snapshotJson as Record<
            string,
            unknown
          >)
        : null
    const needsBodyReconcile =
      Boolean(target.fields) &&
      target.fields?.bodyMarkdown !== expectedBodyMarkdown
    const prevRevision =
      typeof previousSource?.reconcileRevision === 'number'
        ? previousSource.reconcileRevision
        : 0
    const reconcileRevision = needsBodyReconcile
      ? prevRevision + 1
      : prevRevision

    const buildSource = (resolvedEntityId: string | null) => {
      const baseSource = {
        fields: target.mergedFields,
        sourceId: snapshot.sourceId,
        sourcePath: snapshot.sourcePath,
        entityId: resolvedEntityId,
      }
      return reconcileRevision > 0
        ? { ...baseSource, reconcileRevision }
        : baseSource
    }

    const candidateSource = buildSource(target.entityId)
    const candidateFingerprint = fingerprintJsonContract(
      'collector-snapshot',
      candidateSource
    ).fingerprint
    if (
      target.page?.publishedRevisionId &&
      target.fields?.sourceFingerprint === candidateFingerprint &&
      target.fields.generatedSource?.generatorVersion ===
        snapshot.collectorVersion &&
      canonicalizeJsonContract(target.fields.generatedSource.snapshotJson) ===
        canonicalizeJsonContract(candidateSource) &&
      !needsBodyReconcile
    ) {
      pageKey ??= target.page.key
      sectionId ??= target.fields.id
      continue
    }
    const targetPage = await collectorsRepository.ensureSchemaReference(
      tenantId,
      projectId,
      target,
      now,
      tx
    )
    const finalSource = buildSource(targetPage.entityId)
    const finalFingerprint = fingerprintJsonContract(
      'collector-snapshot',
      finalSource
    ).fingerprint
    await repository.refreshSection(
      targetPage.fields.id,
      {
        bodyMarkdown: expectedBodyMarkdown,
        version: targetPage.fields.version + 1,
        sourceFingerprint: finalFingerprint,
        verifiedRevision: publication.revision ?? null,
        publicationBoundary: publication.requested,
        publicationSource: publication.source ?? undefined,
        publicationSourceId: publication.sourceId ?? undefined,
        publicationRunId: publication.runId ?? undefined,
        verifiedAt: now,
        updatedAt: now,
        generator: 'schema',
        generatorVersion: snapshot.collectorVersion,
        snapshotJson: JSON.parse(
          canonicalizeJsonContract(finalSource)
        ) as Prisma.InputJsonValue,
        rendererKey: null,
        generatedSourceId: generateId('docsGeneratedSource'),
        tenantId,
        projectId,
      },
      tx
    )
    refreshed = true
    pagesCreated += Number(!target.page)
    pageKey ??= targetPage.page.key
    sectionId ??= targetPage.fields.id
  }
  return {
    data: docsCollectResultSchema.parse({
      object: 'projects.docs-collection',
      pageKey,
      sectionId,
      refreshed,
      fingerprint: snapshot.fingerprint,
      warnings: [],
      pagesCreated,
    }),
    error: null,
  }
}

/** Statistics use the unit fields reader; publication still composes all authored prose. */
export async function refreshGeneratedStatistics(
  tenantId: string,
  projectId: string,
  snapshot: Extract<DocsCollectorSnapshot, { collectorKey: 'statistics' }>,
  publication: PublicationInput,
  tx: Prisma.TransactionClient
): Promise<ServiceResult<ReturnType<typeof docsCollectResultSchema.parse>>> {
  const prepared = await repository.prepareStatisticReferences(
    tenantId,
    projectId,
    snapshot,
    tx
  )
  if (prepared.error) return { data: null, error: getError(prepared.error) }
  const now = BigInt(nowUnixSeconds())
  let refreshed = false,
    pagesCreated = 0
  let pageKey: string | null = null,
    sectionId: string | null = null
  for (const target of prepared.targets) {
    const { module, ...fields } = target.entry
    const source = {
      fields,
      sourceId: snapshot.sourceId,
      sourcePath: snapshot.sourcePath,
      entityId: target.entityId,
      areaId: target.areaId,
      module: module ?? null,
    }
    const fingerprint = fingerprintJsonContract(
      'collector-snapshot',
      source
    ).fingerprint
    if (
      target.page?.publishedRevisionId &&
      target.fields?.sourceFingerprint === fingerprint &&
      target.fields.generatedSource?.generatorVersion ===
        snapshot.collectorVersion &&
      canonicalizeJsonContract(target.fields.generatedSource.snapshotJson) ===
        canonicalizeJsonContract(source)
    ) {
      pageKey ??= target.page.key
      sectionId ??= target.fields.id
      continue
    }
    const targetPage = await repository.ensureStatisticReference(
      tenantId,
      projectId,
      target,
      now,
      tx
    )
    await repository.refreshSection(
      targetPage.fields.id,
      {
        bodyMarkdown: '```json\n' + JSON.stringify(fields, null, 2) + '\n```',
        version: targetPage.fields.version + 1,
        sourceFingerprint: fingerprint,
        verifiedRevision: publication.revision ?? null,
        publicationBoundary: publication.requested,
        publicationSource: publication.source ?? undefined,
        publicationSourceId: publication.sourceId ?? undefined,
        publicationRunId: publication.runId ?? undefined,
        verifiedAt: now,
        updatedAt: now,
        generator: 'statistics',
        generatorVersion: snapshot.collectorVersion,
        snapshotJson: JSON.parse(
          canonicalizeJsonContract(source)
        ) as Prisma.InputJsonValue,
        rendererKey: null,
        generatedSourceId: generateId('docsGeneratedSource'),
        tenantId,
        projectId,
      },
      tx
    )
    refreshed = true
    pagesCreated += Number(!target.page)
    pageKey ??= targetPage.page.key
    sectionId ??= targetPage.fields.id
  }
  return {
    data: docsCollectResultSchema.parse({
      object: 'projects.docs-collection',
      pageKey,
      sectionId,
      refreshed,
      fingerprint: snapshot.fingerprint,
      warnings: [],
      pagesCreated,
    }),
    error: null,
  }
}

/**
 * M17 generated reference refresh. Regenerates machine facts for
 * generator-owned sections and publishes a complete composed revision under
 * the page lock. Authored prose is retained. A section refreshes only when its snapshot
 * fingerprint or generator version moved; authored sections and
 * generator/owner mismatches are refused, never coerced.
 */
export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type RefreshResult = {
  refreshed: Array<{ sectionId: string; version: number }>
  skipped: string[]
  failed: string[]
  warnings: string[]
}

export async function refreshGeneratedSections(
  organizationId: string,
  projectRef: string,
  input: DocsRefreshInput,
  transaction?: Prisma.TransactionClient
): Promise<ServiceResult<RefreshResult>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  const result: RefreshResult = {
    refreshed: [],
    skipped: [],
    failed: [],
    warnings: [],
  }
  const now = BigInt(nowUnixSeconds())
  for (const item of input.sections) {
    const section = await repository.getGeneratedSection(
      tenant.id,
      project.id,
      item.sectionId,
      transaction
    )
    if (!section) {
      result.failed.push(item.sectionId)
      result.warnings.push(`Section ${item.sectionId} does not exist; skipped.`)
      result.skipped.push(item.sectionId)
      continue
    }
    const expectedOwner =
      GENERATOR_OWNER[item.generator as keyof typeof GENERATOR_OWNER]
    if (expectedOwner === undefined) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          param: 'sections.generator',
          description: `Unknown Docs generator: ${item.generator}.`,
        }),
      }
    }
    if (section.owner !== expectedOwner) {
      result.failed.push(item.sectionId)
      result.warnings.push(
        `Section ${item.sectionId} is ${section.owner}, not ${expectedOwner}; refused.`
      )
      result.skipped.push(item.sectionId)
      continue
    }
    let generated
    try {
      generated = generateReference(item.generator, item.snapshot)
    } catch (error) {
      result.failed.push(item.sectionId)
      result.warnings.push(
        `Section ${item.sectionId}: invalid ${item.generator} snapshot (${error instanceof Error ? error.message : 'unknown error'}); skipped.`
      )
      result.skipped.push(item.sectionId)
      continue
    }
    const sameFingerprint = section.sourceFingerprint === generated.fingerprint
    const sameVersion =
      section.generatedSource?.generatorVersion === generated.generatorVersion
    if (
      sameFingerprint &&
      sameVersion &&
      section.generatedSource?.snapshotJson != null &&
      canonicalizeJsonContract(section.generatedSource.snapshotJson) ===
        canonicalizeJsonContract(item.snapshot)
    ) {
      result.skipped.push(item.sectionId)
      continue
    }
    const formulaBodyMarkdown = buildReferenceFormulaBody(
      generated.generator,
      item.snapshot
    )
    const updated = await repository.refreshSection(
      item.sectionId,
      {
        bodyMarkdown: formulaBodyMarkdown || generated.bodyMarkdown,
        version: section.version + 1,
        sourceFingerprint: generated.fingerprint,
        verifiedRevision: input.verifiedSha,
        publicationBoundary:
          input.publicationBoundary ??
          (input.verifiedSha ? 'provider-merge' : 'workspace-observation'),
        publicationSource: input.publicationSource,
        publicationSourceId: input.publicationSourceId,
        publicationRunId: input.publicationRunId,
        verifiedAt: now,
        updatedAt: now,
        generator: generated.generator,
        generatorVersion: generated.generatorVersion,
        // The generator validates this external JSON contract; store the same
        // canonical structured source for typed renderers and Markdown exports.
        snapshotJson: JSON.parse(
          canonicalizeJsonContract(item.snapshot)
        ) as Prisma.InputJsonValue,
        rendererKey: generated.generator,
        generatedSourceId: generateId('docsGeneratedSource'),
        tenantId: tenant.id,
        projectId: project.id,
      },
      transaction
    )
    result.refreshed.push({ sectionId: updated.id, version: updated.version })
  }
  return { data: result, error: null }
}
