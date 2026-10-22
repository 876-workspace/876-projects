import {
  docsCollectResultSchema,
  errorCatalogSnapshotSchema,
  errorAnnotationSchema,
  docsProvenanceSchema,
  MAX_DOCS_SNAPSHOT_BYTES,
  normalizeRepositoryPath,
  type DocsCollectInput,
  type ErrorAnnotationPatch,
} from '@876/projects/contracts'
import { fingerprintJsonContract } from '@876/projects/fingerprints'
import { getError } from '../../http/errors.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import * as software from '../software/index.js'
import * as repository from './docs.collectors.repository.js'
import { refreshGeneratedSections } from './docs.generators.js'

export async function collectReference(
  organizationId: string,
  projectRef: string,
  input: DocsCollectInput,
  publication: {
    boundary: 'provider-merge' | 'local-commit' | 'run-completion'
    revision: string | null
  } = input.acceptedLocalCommit
    ? { boundary: 'local-commit', revision: input.acceptedLocalCommit }
    : { boundary: 'run-completion', revision: null }
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const snapshot = input.snapshot
  if (
    input.acceptedLocalCommit &&
    input.acceptedLocalCommit !== snapshot.observedRevision
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Accepted local commit must match the collected revision.',
      }),
    }
  if (
    Buffer.byteLength(JSON.stringify(snapshot)) > MAX_DOCS_SNAPSHOT_BYTES ||
    snapshot.collectedAt > Math.floor(Date.now() / 1000) + 300
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description: 'Collector snapshot exceeds its bounds.',
      }),
    }
  try {
    normalizeRepositoryPath(snapshot.sourcePath)
  } catch {
    return {
      data: null,
      error: getError('projects/invalid-request', { param: 'sourcePath' }),
    }
  }
  const fingerprint = fingerprintJsonContract(
    'collector-snapshot',
    snapshot.payload
  ).fingerprint
  if (fingerprint !== snapshot.fingerprint)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'fingerprint',
        description:
          'Collector fingerprint does not match the structured snapshot.',
      }),
    }
  const source = await software.findProjectSource(
    tenant.id,
    project.id,
    snapshot.sourceId
  )
  if (!source)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'sourceId',
        description: 'Source must belong to this Project.',
      }),
    }
  let entity = input.entityId
    ? await software.findEntityById(tenant.id, project.id, input.entityId)
    : null
  if (input.entityId && !entity)
    return { data: null, error: getError('projects/software-entity-not-found') }
  const generator =
    snapshot.collectorKey === 'openapi' ? 'openapi' : 'error-catalog'
  if (
    snapshot.collectorKey === '876-error-registry' &&
    snapshot.payload.errors.length === 0 &&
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
    const key = generator === 'openapi' ? 'http-api' : 'error-catalog'
    entity = await software.findEntityByKey(tenant.id, project.id, key)
    if (!entity) {
      const created = await software.upsertSoftwareEntity(
        organizationId,
        project.id,
        {
          key,
          name: generator === 'openapi' ? 'HTTP API' : 'Error Catalog',
          aliases: [],
          kind: 'subsystem',
          profile: generator === 'openapi' ? 'http-api' : 'generic',
          summary:
            generator === 'openapi'
              ? 'The documented HTTP interface.'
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
  let payload: unknown = stored.payload
  if (generator === 'error-catalog') {
    const snapshots = await repository.snapshotsForProject(
      tenant.id,
      project.id,
      '876-error-registry'
    )
    if (snapshots.length > 50)
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description: 'Error catalog source limit exceeded.',
        }),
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
        .errors) {
        if (
          !entries.has(entry.code) ||
          entries.get(entry.code)?.state === 'removed'
        )
          entries.set(entry.code, entry)
      }
    }
    for (const row of await repository.annotationsForProject(
      tenant.id,
      project.id
    )) {
      const entry = entries.get(row.code)
      if (entry) {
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
  }
  const target = await repository.ensureReferenceSection(
    tenant.id,
    project.id,
    entity.id,
    generator
  )
  if (!target)
    return { data: null, error: getError('projects/docs-section-conflict') }
  const refreshed = await refreshGeneratedSections(organizationId, project.id, {
    sections: [{ sectionId: target.section.id, generator, snapshot: payload }],
    verifiedSha: publication.revision,
    publicationBoundary: publication.boundary,
  })
  if (refreshed.error) return refreshed
  if (refreshed.data.failed.length)
    return {
      data: null,
      error: getError('projects/internal-error', {
        description:
          'Reference refresh needs attention; snapshot was preserved for retry.',
      }),
    }
  await software.setEntityDocDepth(
    tenant.id,
    project.id,
    entity.id,
    'documented',
    target.page.id
  )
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
  annotation: ErrorAnnotationPatch
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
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
  if (!found)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        param: 'code',
        description: 'Collect this error registry before annotating the code.',
      }),
    }
  const updated = await repository.annotateError(
    tenant.id,
    project.id,
    code,
    annotation,
    {
      origin: 'agent-inferred',
      trust: 'agent-attested',
      verifiedAt: Math.floor(Date.now() / 1000),
      sources: [
        {
          sourceId: found.sourceId,
          path: found.sourcePath,
          revision: found.observedRevision,
        },
      ],
    }
  )
  if (!updated)
    return {
      data: null,
      error: getError('projects/docs-section-conflict', {
        description:
          'Read the current error annotation version before changing its explanation.',
      }),
    }
  return collectReference(organizationId, project.id, {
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
}
