import type { SoftwareReconcileInput } from '@876/projects/contracts'
import { normalizeRepositoryPath } from '@876/projects/contracts'

import { getError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './software.repository.js'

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
  await repository.withTransaction(async (tx) => {
    const verifiedLinkIds = new Set<string>()
    for (const item of resolvedEntities) {
      await repository.upsertRunEntityLink(tx, {
        linkId: generateId('softwareEntityLink'),
        tenantId: tenant.id,
        entityId: item.id,
        runId: run.id,
        relation: item.relation,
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
      const authored =
        item.docPageId &&
        input.executionId &&
        (await repository.findAuthoredWikiRevision(tx, {
          tenantId: tenant.id,
          pageId: item.docPageId,
          executionId: input.executionId,
          since: run.startedAt ?? run.createdAt,
        }))
      if (item.docs === 'updated' && !authored) {
        warnings.push(
          `Entity ${item.id}: no Wiki revision by this execution in the Run; references remain unverified.`
        )
        continue
      }
      if (item.docs === 'no-impact' && !item.reason) {
        warnings.push(
          `Entity ${item.id}: no-impact needs a reason; references remain unverified.`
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
          if (verifiedLinkIds.has(link.id) || link.verifiedAt === null) continue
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
      headRevision: normalizedChanges.at(-1)?.headRevision ?? run.headRevision,
      updatedAt: now,
    })
  })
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
