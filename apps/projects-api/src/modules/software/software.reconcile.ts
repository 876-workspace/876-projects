import type {
  SoftwareReconcileInput,
  RunDocumentationEvidence,
} from '@876/projects/contracts'
import { normalizeRepositoryPath } from '@876/projects/contracts'
import { runDocumentationEvidenceSchema } from '@876/projects/contracts'

import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './software.repository.js'

// Thrown when a reconciliation call asserts documentation evidence that
// does not exist. Converted to an invalid-request error for the reconcile
// write only; it never blocks Run termination.
class ReconciliationAssertionError extends Error {}

export async function reconcile(
  organizationId: string,
  projectRef: string,
  input: SoftwareReconcileInput
) {
  // Tracking v2 hard invariant: contradictory contract metadata must not
  // be recorded. This rejects the false write, never blocks Run completion;
  // caller should use docsStatus pending instead.
  if (input.publicContractChanged && input.docsStatus === 'not-needed')
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          'publicContractChanged contradicts docsStatus not-needed; use pending.',
      }),
    }
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const run = await repository.findReconcileRun(
    tenant.id,
    project.id,
    input.runId
  )
  if (!run)
    return {
      data: null,
      error: getError('projects/implementation-run-not-found'),
    }
  if (
    input.executionId &&
    !(await repository.findReconcileExecution(
      tenant.id,
      run.id,
      input.executionId
    ))
  )
    return { data: null, error: getError('projects/agent-execution-not-found') }

  const normalizedChanges: Array<{
    repositoryId: string
    headRevision: string
    baseRevision?: string
    paths: Array<{
      path: string
      oldPath?: string
      status: 'added' | 'modified' | 'deleted' | 'renamed'
    }>
  }> = []
  const seenRepositories = new Set<string>()
  for (const change of input.changes) {
    if (seenRepositories.has(change.repositoryId))
      return {
        data: null,
        error: getError('projects/software-reconciliation-conflict'),
      }
    seenRepositories.add(change.repositoryId)
    const linked = await repository.findProjectRepositoryLink(
      tenant.id,
      project.id,
      change.repositoryId
    )
    if (!linked)
      return {
        data: null,
        error: getError('projects/project-repository-not-found'),
      }
    try {
      normalizedChanges.push({
        ...change,
        paths: change.paths.map((item) => ({
          ...item,
          path: normalizeRepositoryPath(item.path),
          ...(item.oldPath
            ? { oldPath: normalizeRepositoryPath(item.oldPath) }
            : {}),
        })),
      })
    } catch {
      return {
        data: null,
        error: getError('projects/software-binding-invalid'),
      }
    }
  }

  for (const change of normalizedChanges) {
    const prior = await repository.findPriorRepositoryChange(
      tenant.id,
      `${input.sourceRef}:${change.repositoryId}`
    )
    if (!prior) continue
    const recorded = prior.changedPaths
      .map((path) => `${path.status}:${path.oldPath ?? ''}:${path.path}`)
      .sort()
    const supplied = change.paths
      .map((path) => `${path.status}:${path.oldPath ?? ''}:${path.path}`)
      .sort()
    if (
      prior.runId !== run.id ||
      prior.repositoryId !== change.repositoryId ||
      prior.headRevision !== change.headRevision ||
      prior.baseRevision !== (change.baseRevision ?? null) ||
      JSON.stringify(recorded) !== JSON.stringify(supplied)
    )
      return {
        data: null,
        error: getError('projects/software-reconciliation-conflict'),
      }
  }

  const resolvedEntities = [] as Array<{
    id: string
    docPageId: string | null
    docs: 'updated' | 'no-impact' | 'pending'
    reason?: string
    relation: string
    rereadPaths: string[]
  }>
  const documentationEvidence: RunDocumentationEvidence[] = []
  for (const item of input.entities) {
    const entity = await repository.resolveEntityReference(
      tenant.id,
      project.id,
      item.entityRef
    )
    if (!entity)
      return {
        data: null,
        error: getError('projects/software-entity-not-found'),
      }
    try {
      resolvedEntities.push({
        ...entity,
        docs: item.docs,
        reason: item.reason,
        relation: item.relation,
        rereadPaths: item.rereadPaths.map(normalizeRepositoryPath),
      })
    } catch {
      return {
        data: null,
        error: getError('projects/software-binding-invalid'),
      }
    }
  }

  const now = toDbUnixSeconds(nowUnixSeconds())
  const warnings: string[] = []
  try {
    await repository.withTransaction(async (tx) => {
      // Serialize with completion and other reconciliations to preserve evidence.
      const lockedRun = await repository.lockReconcileRun(tx, tenant.id, run.id)
      if (!lockedRun)
        throw new ReconciliationAssertionError('The Run no longer exists.')
      const priorDocumentationEvidence = Array.isArray(
        lockedRun.documentationEvidence
      )
        ? lockedRun.documentationEvidence.flatMap((item) => {
            const result = runDocumentationEvidenceSchema.safeParse(item)
            return result.success ? [result.data] : []
          })
        : []
      // Tracking v2 documentation truth: reject false documentation
      // claims before recording anything. An entity with canonical Wiki
      // documentation that claims docs=updated must show an authored Wiki
      // revision by the reconciling execution; docs=no-impact must carry
      // a reason. The caller corrects the record (usually docs=pending)
      // or leaves reconciliation pending. Run termination is unaffected.
      for (const evidence of input.documentationEvidence ?? []) {
        if (
          evidence.entityId &&
          !resolvedEntities.some(
            (entity) =>
              entity.id === evidence.entityId &&
              entity.docPageId === evidence.wikiPageId
          )
        ) {
          throw new ReconciliationAssertionError(
            'Documentation evidence must match a reconciled entity and its canonical Wiki page.'
          )
        }
        const revision =
          input.executionId &&
          (await repository.findAuthoredWikiRevision(tx, {
            tenantId: tenant.id,
            projectId: project.id,
            pageId: evidence.wikiPageId,
            revisionId: evidence.revisionId,
            executionId: input.executionId,
            since: run.startedAt ?? run.createdAt,
          }))
        if (!revision) {
          throw new ReconciliationAssertionError(
            'Documentation evidence requires the specified Wiki revision in this Project, authored by this execution during the Run.'
          )
        }
        documentationEvidence.push(evidence)
      }
      for (const item of resolvedEntities) {
        if (item.docs === 'no-impact' && !item.reason?.trim()) {
          throw new ReconciliationAssertionError(
            `Entity ${item.id}: docs=no-impact requires a reason; record docs=pending or supply one.`
          )
        }
        if (item.docs === 'updated' && item.docPageId) {
          if (!input.executionId) {
            throw new ReconciliationAssertionError(
              `Entity ${item.id}: docs=updated needs an execution ID with an authored Wiki revision; record docs=pending or supply execution evidence.`
            )
          }
          const authored = await repository.findAuthoredWikiRevision(tx, {
            tenantId: tenant.id,
            projectId: project.id,
            pageId: item.docPageId,
            executionId: input.executionId,
            since: run.startedAt ?? run.createdAt,
          })
          if (!authored) {
            throw new ReconciliationAssertionError(
              `Entity ${item.id}: docs=updated needs an authored Wiki revision by this execution; record docs=pending instead.`
            )
          }
          documentationEvidence.push({
            wikiPageId: item.docPageId,
            revisionId: authored.id,
            entityId: item.id,
          })
        } else if (item.docs === 'updated') {
          throw new ReconciliationAssertionError(
            `Entity ${item.id}: docs=updated needs a canonical Wiki page and authored revision; record docs=pending or docs=no-impact with a reason.`
          )
        }
      }
      if (
        input.docsStatus === 'updated' &&
        documentationEvidence.length === 0 &&
        priorDocumentationEvidence.length === 0
      ) {
        throw new ReconciliationAssertionError(
          'Run docsStatus=updated needs at least one authored Wiki revision in durable documentation evidence; record pending or not-needed instead.'
        )
      }
      const mergedDocumentationEvidence = [
        ...priorDocumentationEvidence,
        ...documentationEvidence,
      ].filter(
        (item, index, all) =>
          all.findIndex(
            (candidate) => candidate.revisionId === item.revisionId
          ) === index
      )
      if (mergedDocumentationEvidence.length > 100)
        throw new ReconciliationAssertionError(
          'A Run supports at most 100 documentation evidence references.'
        )
      const verifiedLinkIds = new Set<string>()
      for (const item of resolvedEntities) {
        await repository.upsertRunEntityLink(tx, {
          linkId: generateId('softwareEntityLink'),
          tenantId: tenant.id,
          entityId: item.id,
          runId: run.id,
          relation: item.relation,
          docsStatus: item.docs,
          docsReason: item.reason ?? null,
          executionId: input.executionId ?? null,
          createdAt: now,
        })
        if (item.docs === 'pending' || item.rereadPaths.length === 0) continue
        if (!input.executionId) {
          warnings.push(
            `Entity ${item.id}: an execution ID is required to verify references.`
          )
          continue
        }
        for (const path of item.rereadPaths) {
          const matches = await repository.findBindingLinksByLocator(tx, {
            tenantId: tenant.id,
            projectId: project.id,
            ownerId: item.id,
            locator: path,
          })
          for (const link of matches) {
            const head = normalizedChanges.find(
              (change) => change.repositoryId === link.binding.repositoryId
            )?.headRevision
            if (!head) {
              warnings.push(
                `Reference ${link.id}: no observed commit was supplied; freshness remains unchanged.`
              )
              continue
            }
            await repository.markBindingLinkVerified(tx, link.id, {
              observedRevision: head,
              verifiedAt: now,
              verifiedByKind:
                item.docs === 'updated' ? 'agent-revised' : 'agent-attested',
              executionId: input.executionId ?? null,
              updatedAt: now,
            })
            verifiedLinkIds.add(link.id)
          }
        }
      }

      for (const change of normalizedChanges) {
        const sourceRef = `${input.sourceRef}:${change.repositoryId}`
        const prior = await repository.findTransactionRepositoryChange(
          tx,
          tenant.id,
          sourceRef
        )
        if (prior) continue
        await repository.createRepositoryChangeWithPaths(
          tx,
          {
            id: generateId('repositoryChange'),
            tenantId: tenant.id,
            repositoryId: change.repositoryId,
            source: 'run',
            runId: run.id,
            baseRevision: change.baseRevision ?? null,
            headRevision: change.headRevision,
            sourceRef,
            observedAt: now,
          },
          change.paths.map((changedPath) => ({
            id: generateId('repositoryChangedPath'),
            tenantId: tenant.id,
            repositoryId: change.repositoryId,
            path: changedPath.path,
            oldPath: changedPath.oldPath ?? null,
            status: changedPath.status,
            observedAt: now,
          }))
        )
        for (const changedPath of change.paths) {
          const locator = changedPath.oldPath ?? changedPath.path
          const links = await repository.findBindingLinksForChangedPath(tx, {
            tenantId: tenant.id,
            projectId: project.id,
            repositoryId: change.repositoryId,
            locator,
          })
          for (const link of links) {
            if (verifiedLinkIds.has(link.id) || link.verifiedAt === null)
              continue
            await repository.markBindingLinkStale(tx, link.id, {
              freshness:
                changedPath.status === 'deleted' ||
                changedPath.status === 'renamed'
                  ? 'needs-review'
                  : 'possibly-stale',
              reason:
                changedPath.status === 'renamed'
                  ? 'renamed'
                  : changedPath.status === 'deleted'
                    ? 'deleted'
                    : 'path-changed',
              runId: run.id,
              suggestedLocator:
                changedPath.status === 'renamed' ? changedPath.path : null,
              updatedAt: now,
            })
          }
        }
        await repository.touchRepositoryObserved(
          tx,
          change.repositoryId,
          change.headRevision,
          now
        )
      }
      await repository.updateRunDocs(tx, run.id, {
        docsStatus: input.docsStatus,
        docsNote: input.docsNote ?? null,
        publicContractChanged: input.publicContractChanged,
        headRevision:
          normalizedChanges.at(-1)?.headRevision ?? lockedRun.headRevision,
        reconciledAt: now,
        reconciledByExecutionId: input.executionId ?? null,
        reconciliationSourceRef: input.sourceRef,
        documentationEvidence: mergedDocumentationEvidence,
        updatedAt: now,
      })
    })
  } catch (error) {
    if (error instanceof ReconciliationAssertionError) {
      return {
        data: null,
        error: getError('projects/invalid-request', {
          description: error.message,
        }),
      }
    }
    throw error
  }
  const staleBindings = await repository.countStaleBindingsForEntities(
    tenant.id,
    project.id,
    resolvedEntities.map((entity) => entity.id)
  )
  return {
    data: {
      object: 'projects.software-reconciliation' as const,
      runId: run.id,
      docsStatus: input.docsStatus,
      linkedEntities: resolvedEntities.length,
      staleBindings,
      warnings,
    },
    error: null,
  }
}
