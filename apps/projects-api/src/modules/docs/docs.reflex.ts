import {
  docsCheckpointInputSchema,
  docsCheckpointResultSchema,
  docsPendingObservationSchema,
  MAX_DOCS_SNAPSHOT_BYTES,
  type DocsCheckpointInput,
} from '@876/projects/contracts'
import { resolveDocsPublicationBoundary } from '@876/projects/docs-reflex'
import { hasDurableDocsImpact } from '@876/projects/docs-reflex'
import { getError } from '../../http/errors.js'
import { getLogger } from '../../platform/logger.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import * as software from '../software/index.js'
import * as repository from './docs.reflex.repository.js'
import { listDraftsForRun } from './docs.merge.repository.js'
import { publishDraft } from './docs.revisions.js'
import { collectReference } from './docs.collectors.js'
import { listRunObligations } from './docs.reconcile.repository.js'

const log = getLogger('docs-reflex')

export async function pendingObservation(
  organizationId: string,
  projectRef: string,
  runId: string
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const run = await software.findRunForReconcile(tenant.id, project.id, runId)
  if (!run) return { data: null, error: getError('projects/run-not-found') }
  const state = await repository.getReflexState(tenant.id, project.id, runId)
  const observation = state
    ? docsCheckpointInputSchema.parse(state.observation)
    : null
  return {
    data: docsPendingObservationSchema.parse({
      dirty: state?.dirty ?? false,
      source: observation?.source ?? null,
      references: (observation?.references ?? []).map((snapshot) => ({
        sourceId: snapshot.sourceId,
        sourcePath: snapshot.sourcePath,
        collectorKey: snapshot.collectorKey,
        ...(snapshot.collectorKey === '876-error-registry'
          ? {
              owner:
                snapshot.payload.errors.find((error) => error.owner)?.owner ??
                null,
            }
          : {}),
      })),
    }),
    error: null,
  }
}

export async function recordDocsCheckpoint(
  organizationId: string,
  projectRef: string,
  input: DocsCheckpointInput
) {
  if (
    Buffer.byteLength(JSON.stringify(input.references ?? [])) >
    MAX_DOCS_SNAPSHOT_BYTES
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          'Checkpoint references exceed the bounded snapshot budget.',
      }),
    }
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const run = await software.findRunForReconcile(
    tenant.id,
    project.id,
    input.runId
  )
  if (!run) return { data: null, error: getError('projects/run-not-found') }
  if (
    input.acceptedLocalCommit &&
    (!input.source?.worktree?.clean ||
      input.source.vcs?.revision !== input.acceptedLocalCommit)
  )
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          'Accepted local commit must match a clean observation in this checkpoint.',
      }),
    }
  if (input.source) {
    const observed = await software.observeProjectSource(
      organizationId,
      project.id,
      input.source
    )
    if (observed.error) return observed
  }
  const state = await repository.recordCheckpoint(tenant.id, project.id, input)
  if (hasDurableDocsImpact(input) && input.intent !== 'explanation')
    await repository.markObservedSectionsStale(
      tenant.id,
      project.id,
      input.paths
    )
  return {
    data: docsCheckpointResultSchema.parse({
      object: 'projects.docs-checkpoint',
      dirty: state.dirty,
      status: state.status,
      published: [],
      warnings: [],
      additionalMcpCalls: 0,
    }),
    error: null,
  }
}

export async function finalizeRunDocs(
  organizationId: string,
  projectId: string,
  runId: string,
  providerMergeRevision?: string
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return
  const run = await software.findRunForReconcile(tenant.id, projectId, runId)
  if (!run || (!providerMergeRevision && run.result !== 'completed')) return
  const state = await repository.getReflexState(tenant.id, projectId, runId)
  const drafts = await listDraftsForRun(tenant.id, projectId, runId)
  if (!state && !drafts.length) {
    log.info(
      { runId, pagesCreated: 0, sectionsModified: 0, additionalMcpCalls: 0 },
      'docs.reflex.no-change'
    )
    return docsCheckpointResultSchema.parse({
      object: 'projects.docs-checkpoint',
      dirty: false,
      status: 'reviewed-no-change',
      published: [],
      warnings: [],
      additionalMcpCalls: 0,
    })
  }
  const observation = state
    ? docsCheckpointInputSchema.parse(state.observation)
    : null
  if (state && !state.dirty && !drafts.length) {
    if (state.status === 'reviewed-no-change')
      await repository.recordReflexOutcome(
        tenant.id,
        projectId,
        runId,
        'reviewed-no-change',
        {
          pagesCreated: 0,
          sectionsModified: 0,
          activations: 0,
          noChangeAttestations: 1,
          additionalMcpCalls: 0,
        }
      )
    return docsCheckpointResultSchema.parse({
      object: 'projects.docs-checkpoint',
      dirty: false,
      status: state.status,
      published: [],
      warnings: [],
      additionalMcpCalls: 0,
    })
  }
  const boundary = resolveDocsPublicationBoundary({
    source: observation?.source,
    completedRun: true,
    providerMergeRevision,
  })
  const published: string[] = [],
    warnings: string[] = []
  let sectionsModified = 0,
    pagesCreated = 0,
    deferred = 0
  let referencesRefreshed = 0
  const failedReferences = new Set(observation?.referenceFailures ?? [])
  if (failedReferences.size)
    warnings.push(
      'Final local reference verification needs attention; earlier snapshots are preserved for retry.'
    )
  const providerExpected =
    drafts.some((draft) => draft.pullRequestUrl) &&
    (await software.listRunChanges(tenant.id, runId)).some(
      (change) => change.source === 'github-pr' && change.invalidatedAt === null
    )
  const awaitingProvider = !providerMergeRevision && providerExpected
  for (const snapshot of awaitingProvider
    ? []
    : (observation?.references ?? [])) {
    if (
      failedReferences.has('*') ||
      failedReferences.has(
        `${snapshot.sourceId}:${snapshot.collectorKey}:${snapshot.sourcePath}`
      )
    )
      continue
    if (
      providerMergeRevision &&
      (snapshot.observedRevision !== providerMergeRevision ||
        !snapshot.sourceEvidence?.worktree?.clean)
    ) {
      warnings.push(
        `Reference ${snapshot.sourcePath} awaits local observation at the merged revision.`
      )
      continue
    }
    try {
      const result = await collectReference(
        organizationId,
        projectId,
        { snapshot },
        { ...boundary, runId, source: snapshot.sourceEvidence }
      )
      if (result.error)
        warnings.push(`Reference needs attention (${result.error.code}).`)
      else if (result.data.refreshed) {
        referencesRefreshed += 1
        sectionsModified += 1
        pagesCreated += result.data.pagesCreated ?? 0
      }
    } catch {
      warnings.push(
        'Reference refresh failed; the bounded snapshot is preserved for retry.'
      )
    }
  }
  for (const draft of drafts) {
    // A linked PR retains the stronger provider publication path.
    if (draft.pullRequestUrl && providerExpected) {
      deferred += 1
      continue
    }
    const result = await publishDraft(organizationId, projectId, draft.id, {
      mergeRevision: providerMergeRevision ?? null,
      headRevision: boundary.revision,
      publicationBoundary: boundary.boundary,
      publicationRevision: boundary.revision,
      source: observation?.source,
    })
    if (result.error) {
      warnings.push(result.error.code)
      continue
    }
    published.push(draft.id)
    pagesCreated += draft.page.publishedRevisionId === null ? 1 : 0
    sectionsModified += draft.sections.filter(
      (section) => section.version !== section.baseVersion
    ).length
    if (draft.page.entityId)
      await software.setEntityDocDepth(
        tenant.id,
        projectId,
        draft.page.entityId,
        'documented',
        draft.pageId
      )
  }
  const obligations =
    state?.dirty && !drafts.length
      ? await listRunObligations(tenant.id, projectId, runId)
      : []
  const reviewed =
    obligations.length > 0 &&
    obligations.every((obligation) =>
      ['satisfied', 'attested', 'waived'].includes(obligation.state)
    )
  if (
    state?.dirty &&
    !drafts.length &&
    !reviewed &&
    (!observation?.references?.length ||
      observation.changes.some(
        (change) => !['error', 'endpoint', 'schema'].includes(change)
      ))
  )
    warnings.push('Durable changes have no documentation reconciliation yet.')
  const status = warnings.length
    ? 'needs-attention'
    : deferred
      ? 'pending'
      : published.length || referencesRefreshed
        ? 'updated'
        : 'reviewed-no-change'
  const metrics = {
    pagesCreated,
    sectionsModified,
    activations: state?.dirty ? 1 : 0,
    noChangeAttestations: status === 'reviewed-no-change' ? 1 : 0,
    additionalMcpCalls: 0,
    additionalTokenCost: null,
    collectorLatencyMs: (observation?.references ?? []).reduce(
      (total, snapshot) => total + (snapshot.collectorLatencyMs ?? 0),
      0
    ),
    referencesRefreshed,
    warnings,
    published,
  }
  if (state)
    await repository.recordReflexOutcome(
      tenant.id,
      projectId,
      runId,
      status,
      metrics
    )
  log.info({ runId, ...metrics, status }, 'docs.reflex.completed')
  return docsCheckpointResultSchema.parse({
    object: 'projects.docs-checkpoint',
    dirty: status === 'needs-attention' || status === 'pending',
    status,
    published,
    warnings,
    additionalMcpCalls: 0,
  })
}
