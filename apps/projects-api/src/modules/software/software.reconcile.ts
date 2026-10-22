import type {
  DocsHealth,
  SoftwareReconcileInput,
  SoftwareReconcileResult,
} from '@876/projects/contracts'
import { normalizeRepositoryPath } from '@876/projects/contracts'

import { getError } from '../../http/errors.js'
import type { ProjectsError } from '../../http/errors.js'
import { generateId } from '../../platform/ids.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { evaluateRunDocs } from '../docs/docs.reconcile.js'
import { resolveDocsImpact } from '../docs/docs.resolver.js'
import * as projects from '../projects/index.js'
import * as tenants from '../tenants/index.js'
import * as repository from './software.repository.js'

/**
 * M14 authoritative reconciliation. Server state verifies; agent
 * declarations only describe. Impact resolves over the server-known diff
 * (recorded ∪ declared paths, so an incomplete declaration cannot hide
 * Docs impact), obligations persist through the internal resolver, and
 * Docs health derives from obligation states — never from agent claims.
 * Free-form pending/skipped outcomes are gone: every obligation ends
 * open, satisfied, attested, blocked, or waived.
 */
export async function reconcile(
  organizationId: string,
  projectRef: string,
  input: SoftwareReconcileInput
): Promise<
  | { data: SoftwareReconcileResult; error: null }
  | { data: null; error: ProjectsError }
> {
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
      error: getError('projects/run-not-found'),
    }
  if (
    input.executionId &&
    !(await repository.findReconcileExecution(
      tenant.id,
      run.id,
      input.executionId
    ))
  )
    return { data: null, error: getError('projects/execution-not-found') }

  const normalizedChanges: Array<{
    repositoryId: string
    headRevision: string
    baseRevision?: string
    paths: Array<{
      path: string
      oldPath?: string
      status: 'added' | 'modified' | 'deleted' | 'renamed' | 'renamed-edited'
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
  const verifiedLinkIds = new Set<string>()

  // Phase 1: record the declared change set and mark binding freshness.
  await repository.withTransaction(async (tx) => {
    const lockedRun = await repository.lockReconcileRun(tx, tenant.id, run.id)
    if (!lockedRun) throw new Error('The Run no longer exists.')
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
          if (
            (changedPath.status === 'renamed' ||
              changedPath.status === 'renamed-edited') &&
            changedPath.oldPath
          ) {
            // Caller declarations are useful impact hints, but cannot prove
            // a VCS rename. Keep the old binding actionable until the signed
            // provider observation confirms the move.
            if (link.verifiedAt !== null)
              await repository.markBindingLinkStale(tx, link.id, {
                freshness: 'needs-review',
                reason: 'rename-unverified',
                runId: run.id,
                suggestedLocator: changedPath.path,
                updatedAt: now,
              })
            continue
          }
          if (verifiedLinkIds.has(link.id) || link.verifiedAt === null) continue
          await repository.markBindingLinkStale(tx, link.id, {
            freshness:
              changedPath.status === 'deleted' ||
              changedPath.status === 'renamed' ||
              changedPath.status === 'renamed-edited'
                ? 'needs-review'
                : 'possibly-stale',
            reason:
              changedPath.status === 'renamed' ||
              changedPath.status === 'renamed-edited'
                ? 'renamed'
                : changedPath.status === 'deleted'
                  ? 'deleted'
                  : 'path-changed',
            runId: run.id,
            suggestedLocator:
              changedPath.status === 'renamed' ||
              changedPath.status === 'renamed-edited'
                ? changedPath.path
                : null,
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
    // Signed provider observations own their file statuses. Apply their
    // rename/edit evidence even when the agent omitted `changes` from this
    // reconciliation request.
    const observations =
      await repository.listRunRepositoryChangesForTransaction(
        tx,
        tenant.id,
        run.id
      )
    const latestByRepository = new Map<string, (typeof observations)[number]>()
    for (const change of observations) {
      if (change.source !== 'github-pr' || change.invalidatedAt !== null)
        continue
      const prior = latestByRepository.get(change.repositoryId)
      if (!prior || change.observedAt > prior.observedAt)
        latestByRepository.set(change.repositoryId, change)
    }
    for (const change of latestByRepository.values()) {
      for (const changedPath of change.changedPaths) {
        const locator = changedPath.oldPath ?? changedPath.path
        const links = await repository.findBindingLinksForChangedPath(tx, {
          tenantId: tenant.id,
          projectId: project.id,
          repositoryId: change.repositoryId,
          locator,
        })
        for (const link of links) {
          if (
            (changedPath.status === 'renamed' ||
              changedPath.status === 'renamed-edited') &&
            changedPath.oldPath &&
            link.binding.kind === 'path'
          ) {
            const moved = await repository.movePathBinding(
              tx,
              link.binding.id,
              link.id,
              changedPath.oldPath,
              changedPath.path,
              now
            )
            if (!moved) {
              await repository.markBindingLinkStale(tx, link.id, {
                freshness: 'needs-review',
                reason: 'rename-collision',
                runId: run.id,
                suggestedLocator: changedPath.path,
                updatedAt: now,
              })
            } else if (changedPath.status === 'renamed-edited') {
              await repository.markBindingLinkStale(tx, link.id, {
                freshness: 'possibly-stale',
                reason: 'path-changed',
                runId: run.id,
                suggestedLocator: null,
                updatedAt: now,
              })
            }
            continue
          }
          if (link.verifiedAt === null) continue
          await repository.markBindingLinkStale(tx, link.id, {
            freshness:
              changedPath.status === 'deleted'
                ? 'needs-review'
                : 'possibly-stale',
            reason:
              changedPath.status === 'deleted' ? 'deleted' : 'path-changed',
            runId: run.id,
            suggestedLocator: null,
            updatedAt: now,
          })
        }
      }
      if (change.headRevision)
        await repository.touchRepositoryObserved(
          tx,
          change.repositoryId,
          change.headRevision,
          now
        )
    }
  })

  // Phase 2: resolve impact over the server-known diff (recorded ∪
  // declared), grouped per repository so stub bindings attach correctly.
  // Contracts and hints ride every call; dedupe keeps one obligation per
  // entity, tier, and kind per run.
  const recorded = await repository.listRunRepositoryChanges(tenant.id, run.id)
  const pathsByRepository = new Map<string, string[]>()
  const deletedByRepository = new Map<string, string[]>()
  const latestTrusted = new Map<string, (typeof recorded)[number]>()
  for (const change of recorded)
    if (change.source === 'github-pr' && change.invalidatedAt === null)
      latestTrusted.set(change.repositoryId, change)
  for (const change of recorded) {
    const list = pathsByRepository.get(change.repositoryId) ?? []
    const deletions = deletedByRepository.get(change.repositoryId) ?? []
    for (const item of change.changedPaths) {
      list.push(item.path)
      if (item.oldPath) list.push(item.oldPath)
      if (
        latestTrusted.get(change.repositoryId) === change &&
        item.status === 'deleted'
      )
        deletions.push(item.path)
    }
    pathsByRepository.set(change.repositoryId, list)
    if (deletions.length > 0)
      deletedByRepository.set(change.repositoryId, deletions)
  }
  const declaredByRepository = new Map(
    normalizedChanges.map((change) => [change.repositoryId, change])
  )
  // Every repository with known paths resolves separately; contracts and
  // hints still resolve once with no repository scope when no paths are
  // known at all.
  const calls: Array<{ repositoryId: string | null; paths: string[] }> =
    pathsByRepository.size > 0
      ? [...pathsByRepository.entries()].map(([repositoryId, paths]) => ({
          repositoryId,
          paths: [...new Set(paths)],
        }))
      : declaredByRepository.size > 0
        ? [...declaredByRepository.keys()].map((repositoryId) => ({
            repositoryId,
            paths: [],
          }))
        : input.contracts.length + input.behavioralHints.length > 0
          ? [{ repositoryId: null, paths: [] }]
          : []
  let obligated = 0
  for (const call of calls) {
    const declared =
      call.repositoryId === null
        ? undefined
        : declaredByRepository.get(call.repositoryId)
    const impact = await resolveDocsImpact(organizationId, projectRef, {
      runId: run.id,
      issueId: run.issueId,
      repositoryId: call.repositoryId,
      baseRevision: declared?.baseRevision ?? run.baseRevision,
      headRevision: declared?.headRevision ?? run.headRevision,
      changedPaths: call.paths,
      deletedPaths:
        call.repositoryId === null
          ? []
          : (deletedByRepository.get(call.repositoryId) ?? []),
      contracts: input.contracts,
      behavioralHints: input.behavioralHints,
    })
    if (!impact.data) return { data: null, error: impact.error }
    obligated += impact.data.obligations.length
  }

  // Phase 3: evaluate persisted Docs state into health. Flags with no
  // resolved impact stay failing: silence is not a resolution.
  const evaluation = await evaluateRunDocs(tenant.id, project.id, run.id)
  const unresolvedFlags: Array<'new-feature' | 'behavior-change'> =
    obligated === 0 &&
    (input.newFeature === true || input.behaviorChange === true)
      ? [
          ...(input.newFeature === true ? (['new-feature'] as const) : []),
          ...(input.behaviorChange === true
            ? (['behavior-change'] as const)
            : []),
        ]
      : []
  const health: DocsHealth =
    unresolvedFlags.length > 0 ? 'failing' : evaluation.health

  // Phase 4: link declared entities with computed Docs states, verify
  // reread references, and record the computed outcome on the Run.
  await repository.withTransaction(async (tx) => {
    const lockedRun = await repository.lockReconcileRun(tx, tenant.id, run.id)
    if (!lockedRun) throw new Error('The Run no longer exists.')
    for (const item of resolvedEntities) {
      await repository.upsertRunEntityLink(tx, {
        linkId: generateId('softwareEntityLink'),
        tenantId: tenant.id,
        entityId: item.id,
        runId: run.id,
        relation: item.relation,
        docsStatus: evaluation.entityState.get(item.id) ?? 'no-impact',
        docsReason: null,
        executionId: input.executionId ?? null,
        createdAt: now,
      })
      if (item.rereadPaths.length === 0) continue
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
          const head =
            link.binding.repositoryId === null
              ? null
              : (declaredByRepository.get(link.binding.repositoryId)
                  ?.headRevision ?? null)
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
              evaluation.entityState.get(item.id) === 'resolved'
                ? 'agent-revised'
                : 'agent-attested',
            executionId: input.executionId ?? null,
            updatedAt: now,
          })
          verifiedLinkIds.add(link.id)
        }
      }
    }
    const counts = evaluation.counts
    await repository.updateRunDocs(tx, run.id, {
      docsStatus: health,
      docsNote:
        `open ${counts.open} · satisfied ${counts.satisfied} · ` +
        `attested ${counts.attested} · blocked ${counts.blocked} · ` +
        `waived ${counts.waived}`,
      publicContractChanged: input.contracts.length > 0,
      headRevision:
        normalizedChanges.at(-1)?.headRevision ?? lockedRun.headRevision,
      reconciledAt: now,
      reconciledByExecutionId: input.executionId ?? null,
      reconciliationSourceRef: input.sourceRef,
      documentationEvidence: evaluation.evidence,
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
      docsStatus: health,
      docsHealth: health,
      obligations: evaluation.counts,
      unresolvedFlags,
      staleGeneratedSections: evaluation.staleGeneratedSections,
      possiblyStaleSections: evaluation.possiblyStaleSections,
      linkedEntities: resolvedEntities.length,
      staleBindings,
      warnings,
    },
    error: null,
  }
}
