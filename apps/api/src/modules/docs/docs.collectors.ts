import {
  docsCollectResultSchema,
  errorCatalogSnapshotSchema,
  errorAnnotationSchema,
  docsProvenanceSchema,
  errorAnnotationInputSchema,
  errorAnnotationResultSchema,
  mcpRegistrySnapshotSchema,
  normalizeRepositoryPath,
  MAX_DOCS_SNAPSHOT_BYTES,
  schemaSnapshotSchema,
  statisticsSnapshotSchema,
  typedocSnapshotSchema,
  type DocsCollectInput,
  type ErrorAnnotationInput,
  type DocsPublicationBoundary,
  type DocsSourceEvidence,
} from '@876/projects/contracts'
import { fingerprintJsonContract } from '@876/projects/fingerprints'
import { getError } from '../../http/errors.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import * as software from '../software/index.js'
import * as repository from './docs.collectors.repository.js'
import {
  refreshGeneratedSchema,
  refreshGeneratedSections,
  refreshGeneratedStatistics,
  refreshGeneratedTypedoc,
} from './docs.generators.js'
import { PublicationEvidenceError } from './docs.publication.repository.js'

type PublicationContext = {
  boundary: DocsPublicationBoundary
  revision: string | null
  runId?: string
  source?: DocsSourceEvidence
}

async function scope(organizationId: string, projectRef: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return { data: { tenant, project }, error: null }
}
function invalid(description: string) {
  return {
    data: null,
    error: getError('projects/invalid-request', { description }),
  }
}

export async function collectReference(
  organizationId: string,
  projectRef: string,
  input: DocsCollectInput,
  context?: PublicationContext
) {
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return resolved
  const { tenant, project } = resolved.data
  const snapshot = input.snapshot
  if (
    Buffer.byteLength(JSON.stringify(snapshot)) > MAX_DOCS_SNAPSHOT_BYTES ||
    snapshot.collectedAt > Math.floor(Date.now() / 1000) + 300
  )
    return invalid('Collector snapshot exceeds its bounds.')
  try {
    normalizeRepositoryPath(snapshot.sourcePath)
    if (snapshot.collectorKey === 'statistics') {
      const payload = statisticsSnapshotSchema.parse(snapshot.payload)
      for (const entry of [...payload.metrics, ...payload.reports])
        normalizeRepositoryPath(entry.source.split('#')[0]!)
    } else if (snapshot.collectorKey === 'typedoc') {
      const payload = typedocSnapshotSchema.parse(snapshot.payload)
      for (const resource of payload.resources)
        for (const method of resource.methods)
          normalizeRepositoryPath(method.source.split('#')[0]!)
    } else if (snapshot.collectorKey === 'schema') {
      schemaSnapshotSchema.parse(snapshot.payload)
    } else if (snapshot.collectorKey === 'mcp-tools') {
      mcpRegistrySnapshotSchema.parse(snapshot.payload)
    }
  } catch {
    return invalid('Collector paths must remain relative to their source.')
  }
  if (
    fingerprintJsonContract('collector-snapshot', snapshot.payload)
      .fingerprint !== snapshot.fingerprint
  )
    return invalid(
      'Collector fingerprint does not match the structured snapshot.'
    )
  const source = await software.findProjectSource(
    tenant.id,
    project.id,
    snapshot.sourceId
  )
  if (!source) return invalid('Source must belong to this Project.')
  const observation = snapshot.sourceEvidence ?? context?.source
  if (observation && observation.observedAt > snapshot.collectedAt)
    return invalid('Source observation must precede snapshot collection.')
  if (
    observation &&
    (observation.key !== source.key ||
      (observation.vcs?.revision ?? null) !== snapshot.observedRevision)
  )
    return invalid('Snapshot revision and source observation must match.')
  if (
    input.acceptedLocalCommit &&
    (!observation?.worktree?.clean ||
      observation.vcs?.revision !== input.acceptedLocalCommit)
  )
    return invalid(
      'Accepted local commit requires matching clean source evidence.'
    )
  let publication: Awaited<
    ReturnType<typeof repository.resolveCollectorPublication>
  >
  try {
    publication = await repository.resolveCollectorPublication(
      tenant.id,
      project.id,
      {
        source: observation,
        sourceId: observation ? snapshot.sourceId : undefined,
        runId: context?.runId,
        ...(input.acceptedLocalCommit
          ? {
              requested: 'local-commit' as const,
              revision: input.acceptedLocalCommit,
            }
          : {}),
        ...(context?.boundary === 'provider-merge'
          ? {
              requested: 'provider-merge' as const,
              revision: context.revision,
              providerMergeRevision: context.revision,
            }
          : {}),
      }
    )
  } catch (error) {
    if (error instanceof PublicationEvidenceError) return invalid(error.message)
    throw error
  }
  let entity = input.entityId
    ? await software.findEntityById(tenant.id, project.id, input.entityId)
    : null
  if (input.entityId && !entity)
    return { data: null, error: getError('projects/software-entity-not-found') }
  if (snapshot.collectorKey === 'statistics') {
    const stored = await repository.storeSnapshot(
      tenant.id,
      project.id,
      snapshot
    )
    if (
      stored.fingerprint !== snapshot.fingerprint ||
      stored.observedRevision !== snapshot.observedRevision
    )
      return invalid(
        'A newer or simultaneous differing snapshot is already canonical; observe again before refreshing.'
      )
    return repository.withCatalogRefresh(
      tenant.id,
      project.id,
      'statistics',
      async (tx) => {
        const latest = await repository.snapshotForRefresh(
          tenant.id,
          project.id,
          snapshot,
          tx
        )
        if (
          !latest ||
          latest.fingerprint !== snapshot.fingerprint ||
          latest.observedRevision !== snapshot.observedRevision
        )
          return invalid(
            'A newer or simultaneous differing snapshot is already canonical; observe again before refreshing.'
          )
        return refreshGeneratedStatistics(
          tenant.id,
          project.id,
          {
            ...snapshot,
            payload: statisticsSnapshotSchema.parse(latest.payload),
            collectorVersion: latest.collectorVersion,
          },
          {
            requested: publication.boundary,
            revision: publication.revision,
            source: observation,
            sourceId: observation ? snapshot.sourceId : undefined,
            runId: context?.runId,
            providerMergeRevision:
              publication.boundary === 'provider-merge'
                ? publication.revision
                : null,
          },
          tx
        )
      }
    )
  }
  if (snapshot.collectorKey === 'typedoc') {
    const stored = await repository.storeSnapshot(
      tenant.id,
      project.id,
      snapshot
    )
    if (
      stored.fingerprint !== snapshot.fingerprint ||
      stored.observedRevision !== snapshot.observedRevision
    )
      return invalid(
        'A newer or simultaneous differing snapshot is already canonical; observe again before refreshing.'
      )
    return repository.withCatalogRefresh(
      tenant.id,
      project.id,
      'typedoc',
      async (tx) => {
        const latest = await repository.snapshotForRefresh(
          tenant.id,
          project.id,
          snapshot,
          tx
        )
        if (
          !latest ||
          latest.fingerprint !== snapshot.fingerprint ||
          latest.observedRevision !== snapshot.observedRevision
        )
          return invalid(
            'A newer or simultaneous differing snapshot is already canonical; observe again before refreshing.'
          )
        return refreshGeneratedTypedoc(
          tenant.id,
          project.id,
          {
            ...snapshot,
            payload: typedocSnapshotSchema.parse(latest.payload),
            collectorVersion: latest.collectorVersion,
          },
          {
            requested: publication.boundary,
            revision: publication.revision,
            source: observation,
            sourceId: observation ? snapshot.sourceId : undefined,
            runId: context?.runId,
            providerMergeRevision:
              publication.boundary === 'provider-merge'
                ? publication.revision
                : null,
          },
          tx
        )
      }
    )
  }
  if (snapshot.collectorKey === 'schema') {
    const stored = await repository.storeSnapshot(
      tenant.id,
      project.id,
      snapshot
    )
    if (
      stored.fingerprint !== snapshot.fingerprint ||
      stored.observedRevision !== snapshot.observedRevision
    )
      return invalid(
        'A newer or simultaneous differing snapshot is already canonical; observe again before refreshing.'
      )
    return repository.withCatalogRefresh(
      tenant.id,
      project.id,
      'schema',
      async (tx) => {
        const latest = await repository.snapshotForRefresh(
          tenant.id,
          project.id,
          snapshot,
          tx
        )
        if (
          !latest ||
          latest.fingerprint !== snapshot.fingerprint ||
          latest.observedRevision !== snapshot.observedRevision
        )
          return invalid(
            'A newer or simultaneous differing snapshot is already canonical; observe again before refreshing.'
          )
        return refreshGeneratedSchema(
          tenant.id,
          project.id,
          {
            ...snapshot,
            payload: schemaSnapshotSchema.parse(latest.payload),
            collectorVersion: latest.collectorVersion,
          },
          {
            requested: publication.boundary,
            revision: publication.revision,
            source: observation,
            sourceId: observation ? snapshot.sourceId : undefined,
            runId: context?.runId,
            providerMergeRevision:
              publication.boundary === 'provider-merge'
                ? publication.revision
                : null,
          },
          tx
        )
      }
    )
  }
  const generator =
    snapshot.collectorKey === 'openapi'
      ? 'openapi'
      : snapshot.collectorKey === 'mcp-tools'
        ? 'mcp-tool-registry'
        : 'error-catalog'
  if (
    snapshot.collectorKey === '876-error-registry' &&
    !snapshot.payload.errors.length &&
    !(
      await repository.snapshotsForProject(
        tenant.id,
        project.id,
        snapshot.collectorKey
      )
    ).length
  )
    return {
      data: docsCollectResultSchema.parse({
        object: 'projects.docs-collection',
        pageKey: null,
        sectionId: null,
        refreshed: false,
        fingerprint: snapshot.fingerprint,
        warnings: [],
        pagesCreated: 0,
      }),
      error: null,
    }
  if (!entity) {
    const key =
      generator === 'openapi'
        ? 'http-api'
        : generator === 'mcp-tool-registry'
          ? 'mcp-tools'
          : 'error-catalog'
    entity = await software.findEntityByKey(tenant.id, project.id, key)
    if (!entity) {
      const created = await software.upsertSoftwareEntity(
        organizationId,
        project.id,
        {
          key,
          name:
            generator === 'openapi'
              ? 'HTTP API'
              : generator === 'mcp-tool-registry'
                ? 'MCP tools'
                : 'Error Catalog',
          aliases: [],
          kind: 'subsystem',
          profile: generator === 'openapi' ? 'http-api' : 'generic',
          summary:
            generator === 'openapi'
              ? 'The documented HTTP interface.'
              : generator === 'mcp-tool-registry'
                ? 'The documented MCP tool registry.'
                : 'Stable error conditions and recovery.',
          lifecycle: 'active',
          docDepth: 'stub',
          reviewState: 'accepted',
          evidenceSource: 'generated',
          confidence: 'high',
          verificationState: 'observed',
          clientVisible: true,
        }
      )
      if (created.error) return created
      entity = await software.findEntityById(
        tenant.id,
        project.id,
        created.data.id
      )
      if (!entity) throw new Error('Created reference entity is missing.')
    }
  }
  const stored = await repository.storeSnapshot(tenant.id, project.id, snapshot)
  if (
    stored.fingerprint !== snapshot.fingerprint ||
    stored.observedRevision !== snapshot.observedRevision
  )
    return invalid(
      'A newer or simultaneous differing snapshot is already canonical; observe again before refreshing.'
    )
  const target = await repository.ensureReferenceSection(
    tenant.id,
    project.id,
    entity.id,
    generator
  )
  if (!target)
    return { data: null, error: getError('projects/docs-section-conflict') }
  const refreshed = await repository.withCatalogRefresh(
    tenant.id,
    project.id,
    generator,
    async (tx) => {
      let payload: unknown = stored.payload
      let refreshBoundary = publication.boundary,
        refreshRevision = publication.revision
      if (generator === 'error-catalog') {
        const snapshots = await repository.snapshotsForProject(
          tenant.id,
          project.id,
          '876-error-registry',
          tx
        )
        if (snapshots.length > 50)
          throw new Error('Error catalog source limit exceeded.')
        const current = snapshots.find(
          (row) =>
            row.sourceId === snapshot.sourceId &&
            row.sourcePath === snapshot.sourcePath
        )
        if (
          !current ||
          current.fingerprint !== snapshot.fingerprint ||
          current.observedRevision !== snapshot.observedRevision
        )
          throw new Error(
            'Canonical registry advanced during refresh; retry the current observation.'
          )
        // One clean commit observation cannot establish a common revision for a
        // catalog composed from other sources. Keep that aggregate conservative.
        if (snapshots.length > 1) {
          refreshBoundary = context?.runId
            ? 'run-completion'
            : 'workspace-observation'
          refreshRevision = null
        }
        const entries = new Map<
          string,
          ReturnType<typeof errorCatalogSnapshotSchema.parse>['errors'][number]
        >()
        for (const row of snapshots) {
          for (const entry of errorCatalogSnapshotSchema.parse({
            errors: row.history,
          }).errors)
            if (!entries.has(entry.code)) entries.set(entry.code, entry)
          for (const entry of errorCatalogSnapshotSchema.parse(row.payload)
            .errors)
            if (
              !entries.has(entry.code) ||
              entries.get(entry.code)?.state === 'removed'
            )
              entries.set(entry.code, entry)
        }
        for (const row of await repository.annotationsForProject(
          tenant.id,
          project.id,
          tx
        )) {
          const entry = entries.get(row.code)
          // A draft-only row (version 0) has nothing published yet (D11).
          if (entry && row.version > 0) {
            entry.annotation = errorAnnotationSchema.parse(row.annotation)
            entry.annotationVersion = row.version
            if (row.provenance)
              entry.annotationProvenance = docsProvenanceSchema.parse(
                row.provenance
              )
          }
        }
        payload = errorCatalogSnapshotSchema.parse({
          errors: [...entries.values()].sort((a, b) =>
            a.code.localeCompare(b.code)
          ),
        })
      } else {
        // Re-read after taking the catalog lock; an older request cannot render
        // over a newer canonical snapshot which committed while it was waiting.
        const latest = (
          await repository.snapshotsForProject(
            tenant.id,
            project.id,
            snapshot.collectorKey,
            tx
          )
        ).find(
          (row) =>
            row.sourceId === snapshot.sourceId &&
            row.sourcePath === snapshot.sourcePath
        )
        if (
          !latest ||
          latest.fingerprint !== snapshot.fingerprint ||
          latest.observedRevision !== snapshot.observedRevision
        )
          throw new Error(
            'Canonical snapshot advanced during refresh; retry from current observation.'
          )
        payload = latest.payload
      }
      return refreshGeneratedSections(
        organizationId,
        project.id,
        {
          sections: [
            { sectionId: target.section.id, generator, snapshot: payload },
          ],
          verifiedSha: refreshRevision,
          publicationBoundary: refreshBoundary,
          publicationSource: observation,
          publicationSourceId: observation ? snapshot.sourceId : undefined,
          publicationRunId: context?.runId,
        },
        tx
      )
    }
  )
  if (refreshed.error) return refreshed
  if (refreshed.data.failed.length)
    return {
      data: null,
      error: getError('projects/internal-error', {
        description:
          'Reference refresh needs attention; snapshot was preserved for retry.',
      }),
    }
  await repository.publishReferenceCategory(
    tenant.id,
    project.id,
    target.parent.id
  )
  return {
    data: docsCollectResultSchema.parse({
      object: 'projects.docs-collection',
      pageKey: target.page.key,
      sectionId: target.section.id,
      refreshed: refreshed.data.refreshed.length > 0,
      fingerprint: stored.fingerprint,
      warnings: refreshed.data.warnings,
      pagesCreated:
        Number(target.page.publishedRevisionId === null) +
        Number(target.parent.publishedRevisionId === null),
    }),
    error: null,
  }
}

export async function annotateError(
  organizationId: string,
  projectRef: string,
  code: string,
  input: ErrorAnnotationInput,
  options: { draftOnly?: boolean; executionId?: string | null } = {}
) {
  const parsed = errorAnnotationInputSchema.safeParse(input)
  if (!parsed.success) return invalid(parsed.error.message)
  const resolved = await scope(organizationId, projectRef)
  if (!resolved.data) return resolved
  const { tenant, project } = resolved.data
  const evidence = parsed.data.evidence
  for (const source of evidence.sources) {
    if (source.path)
      try {
        normalizeRepositoryPath(source.path)
      } catch {
        return invalid('Annotation source paths must be relative.')
      }
    if (source.sourceId) {
      const owned = await software.findProjectSource(
        tenant.id,
        project.id,
        source.sourceId
      )
      if (!owned)
        return invalid('Annotation sources must belong to this Project.')
      if (evidence.origin === 'code-derived' && owned.vcs && !source.revision)
        return invalid(
          'Code-derived evidence from Git requires the examined revision.'
        )
    }
  }
  const snapshots = await repository.snapshotsForProject(
    tenant.id,
    project.id,
    '876-error-registry'
  )
  const found = snapshots.find(
    (row) =>
      errorCatalogSnapshotSchema
        .parse(row.payload)
        .errors.some((entry) => entry.code === code) ||
      errorCatalogSnapshotSchema
        .parse({ errors: row.history })
        .errors.some((entry) => entry.code === code)
  )
  // The annotation attaches to the code's error entity (D11); a code that
  // discovery stored needs no registry snapshot.
  const entity = await software.findErrorEntityByCode(
    tenant.id,
    project.id,
    code
  )
  if (!found && !entity)
    return invalid('Collect this error registry before annotating the code.')
  if (options.draftOnly) {
    const drafted = await repository.draftErrorAnnotation(
      tenant.id,
      project.id,
      code,
      parsed.data.annotation,
      {
        ...evidence,
        trust: 'agent-attested' as const,
        verifiedAt: Math.floor(Date.now() / 1000),
      },
      options.executionId ?? null
    )
    return {
      data: errorAnnotationResultSchema.parse({
        object: 'projects.error-annotation',
        status: 'drafted',
        entityId: entity?.id ?? null,
        annotation: {
          code,
          version: drafted.row.version,
          content: drafted.draft,
          provenance: drafted.row.draftProvenance,
        },
        reference: 'unchanged',
        retryable: false,
      }),
      error: null,
    }
  }
  if (
    evidence.origin === 'code-derived' &&
    found?.observedRevision &&
    evidence.sources.some((source) => source.path && !source.revision)
  )
    return invalid(
      'Code-derived annotation requires the examined Git revision.'
    )
  const provenance = {
    ...evidence,
    trust: 'agent-attested' as const,
    verifiedAt: Math.floor(Date.now() / 1000),
  }
  const updated = await repository.annotateError(
    tenant.id,
    project.id,
    code,
    parsed.data.annotation,
    provenance
  )
  if (!updated)
    return {
      data: null,
      error: getError('projects/docs-section-conflict', {
        description:
          'Read the current annotation version before changing its content or evidence.',
      }),
    }
  let reference: 'refreshed' | 'unchanged' | 'refresh-failed' = found
    ? 'refresh-failed'
    : 'unchanged'
  if (found)
    try {
      const refreshed = await collectReference(organizationId, project.id, {
        snapshot: {
          collectorKey: '876-error-registry',
          sourceId: found.sourceId,
          sourcePath: found.sourcePath,
          collectorVersion: found.collectorVersion,
          trust: 'client-observed',
          observedRevision: found.observedRevision,
          collectedAt: Number(found.collectedAt),
          fingerprint: found.fingerprint,
          payload: errorCatalogSnapshotSchema.parse(found.payload),
        },
      })
      if (!refreshed.error)
        reference = refreshed.data.refreshed ? 'refreshed' : 'unchanged'
    } catch {
      /* Annotation is committed. A later refresh converges from storage. */
    }
  return {
    data: errorAnnotationResultSchema.parse({
      object: 'projects.error-annotation',
      status:
        reference === 'refresh-failed'
          ? 'needs-attention'
          : updated.changed
            ? 'updated'
            : 'unchanged',
      entityId: entity?.id ?? null,
      annotation: {
        code,
        version: updated.row.version,
        content: updated.row.annotation,
        provenance: updated.row.provenance,
      },
      reference,
      retryable: reference === 'refresh-failed',
    }),
    error: null,
  }
}
