import type {
  DocsHealth,
  DocsMergeInput,
  DocsMergeResult,
} from '@876/projects/contracts'
import { getError, type ProjectsError } from '../../http/errors.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import { collectIntegrationOperationsSnapshot } from '../integration/integration.snapshot.js'
import * as projects from '../projects/index.js'
import * as software from '../software/index.js'
import * as tenants from '../tenants/index.js'
import * as contextRepository from './docs.context.repository.js'
import * as mergeRepository from './docs.merge.repository.js'
import { evaluateRunDocs } from './docs.reconcile.js'
import { refreshGeneratedSections } from './docs.generators.js'
import * as revisions from './docs.revisions.repository.js'
import * as resolverRepository from './docs.resolver.repository.js'
import { outdatedDrafts } from './docs.requirements.entities.js'

/**
 * M18 post-merge reconciliation. Runs without an active AI when code
 * merges: resolves impact over the recorded change set, verifies run
 * drafts against live section versions, promotes valid drafts, refreshes
 * generated reference, moves stored fingerprints to merge-observed
 * values, and records computed health. Squashed and manual merges work
 * because verification is version-based, never SHA-chained.
 */
export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export type ObservedMergeFile = {
  path: string
  status:
    'added' | 'modified' | 'removed' | 'deleted' | 'renamed' | 'renamed-edited'
  previousPath?: string
  oldPath?: string
}

export async function reconcilePostMerge(
  organizationId: string,
  projectRef: string,
  input: DocsMergeInput,
  observed?: {
    repositoryId: string
    changedPaths: Array<string | ObservedMergeFile>
    defaultBranch?: boolean
    headRevision?: string
    mergeRevision?: string
  }
): Promise<ServiceResult<DocsMergeResult>> {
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
  if (!observed)
    return {
      data: null,
      error: getError('projects/invalid-request', {
        description:
          'Provider merge publication requires server-observed provider evidence.',
      }),
    }

  const warnings: string[] = []

  // Actual merged change set: every recorded change for the Run, plus
  // server-observed paths when the caller resolved them from a trusted
  // source (such as GitHub PR files). Recorded paths are agent-declared
  // but server-stored; the union keeps an incomplete declaration from
  // hiding Docs impact, and unknown observed paths resolve the same way
  // recorded ones do.
  const recorded = await software.listRunChanges(tenant.id, run.id)
  const pathsByRepository = new Map<string, string[]>()
  const deletedByRepository = new Map<string, string[]>()
  const latestProviderChange = new Map<string, (typeof recorded)[number]>()
  const latestTrusted = new Map<string, (typeof recorded)[number]>()
  let recordedRevisionMismatch = false
  for (const change of recorded) {
    const changeRevision =
      (change as { mergeRevision?: string | null }).mergeRevision ??
      change.headRevision ??
      null
    const revisionMatches =
      Boolean(changeRevision) &&
      (changeRevision === input.mergeRevision ||
        (observed.headRevision !== undefined &&
          changeRevision === observed.headRevision))
    if (change.source === 'github-pr' && change.invalidatedAt === null) {
      latestProviderChange.set(change.repositoryId, change)
      if (revisionMatches) {
        latestTrusted.set(change.repositoryId, change)
      } else {
        latestTrusted.delete(change.repositoryId)
      }
    } else if (
      change.repositoryId === observed.repositoryId &&
      changeRevision !== null &&
      !revisionMatches
    ) {
      recordedRevisionMismatch = true
    }
  }
  for (const change of recorded) {
    const list = pathsByRepository.get(change.repositoryId) ?? []
    const deletions = deletedByRepository.get(change.repositoryId) ?? []
    const trusted = latestTrusted.get(change.repositoryId) === change
    for (const item of change.changedPaths) {
      list.push(item.path)
      const previousPath =
        (item as { previousPath?: string | null }).previousPath ??
        item.oldPath ??
        null
      if (previousPath) list.push(previousPath)
      if (trusted && (item.status === 'deleted' || item.status === 'removed'))
        deletions.push(item.path)
      if (
        trusted &&
        (item.status === 'renamed' || item.status === 'renamed-edited') &&
        previousPath
      )
        deletions.push(previousPath)
    }
    pathsByRepository.set(change.repositoryId, list)
    if (deletions.length > 0)
      deletedByRepository.set(change.repositoryId, deletions)
  }
  if (observed && observed.changedPaths.length > 0) {
    const list = pathsByRepository.get(observed.repositoryId) ?? []
    const deletions = deletedByRepository.get(observed.repositoryId) ?? []
    for (const item of observed.changedPaths) {
      if (typeof item === 'string') {
        list.push(item)
        continue
      }
      list.push(item.path)
      const previousPath = item.previousPath ?? item.oldPath
      if (previousPath) list.push(previousPath)
      if (item.status === 'removed' || item.status === 'deleted')
        deletions.push(item.path)
      if (
        (item.status === 'renamed' || item.status === 'renamed-edited') &&
        previousPath
      )
        deletions.push(previousPath)
    }
    pathsByRepository.set(observed.repositoryId, list)
    if (deletions.length > 0)
      deletedByRepository.set(observed.repositoryId, deletions)
  }
  const storedRevisionMismatch =
    recordedRevisionMismatch ||
    (latestProviderChange.has(observed.repositoryId) &&
      !latestTrusted.has(observed.repositoryId))
  const observedRevisionMismatch =
    observed.mergeRevision !== undefined &&
    observed.mergeRevision !== input.mergeRevision
  const revisionMismatch = storedRevisionMismatch || observedRevisionMismatch
  // Draft verification: snapshots must still sit exactly one version
  // ahead of live; new-section keys must not collide with live keys.
  const drafts = await mergeRepository.listDraftsForRun(
    tenant.id,
    project.id,
    run.id
  )
  const promotedRevisions: string[] = []
  const skippedDrafts: string[] = []
  // D05: a draft written against a contract that changed before the merge
  // is not promoted; its page is marked possibly stale for a rewrite.
  const outdated = await outdatedDrafts(tenant.id, project.id, drafts)
  const outdatedDraftIds: string[] = []
  for (const draft of drafts) {
    if (draft.awaitingApproval) continue
    if (outdated.has(draft.id)) {
      warnings.push(
        `Draft ${draft.id} is outdated: its contract changed after it was written.`
      )
      outdatedDraftIds.push(draft.id)
      await mergeRepository.markPageSectionsStale(tenant.id, draft.pageId)
      continue
    }
    // The repository validates and merges under the page lock. An earlier
    // version check here would reject mergeable drafts using stale state.
    const promoted = await revisions.publishRevision(
      tenant.id,
      project.id,
      draft.pageId,
      draft.id,
      { mergeRevision: input.mergeRevision, now: BigInt(nowUnixSeconds()) }
    )
    if (!promoted) {
      warnings.push(`Draft ${draft.id} is no longer promotable; skipped.`)
      skippedDrafts.push(draft.id)
      continue
    }
    promotedRevisions.push(promoted.revision.id)
  }

  const entityIds = await mergeRepository.listRunEntityIds(tenant.id, run.id)
  if (revisionMismatch) {
    warnings.push(
      'Skipped unit verification: change evidence revision does not match the merge revision.'
    )
  } else if (
    observed.changedPaths.length > 0 ||
    latestTrusted.has(observed.repositoryId)
  ) {
    await mergeRepository.reconcileUnitPages(
      tenant.id,
      project.id,
      entityIds,
      [...new Set(pathsByRepository.get(observed.repositoryId) ?? [])],
      [...new Set(deletedByRepository.get(observed.repositoryId) ?? [])],
      input.mergeRevision,
      nowUnixSeconds()
    )
  }
  const refreshedSections: string[] = []
  const pendingGeneratedSections: string[] = []
  if (entityIds.length > 0) {
    const pages = await contextRepository.listPagesByEntityIds(
      tenant.id,
      project.id,
      entityIds
    )
    const items: Array<{
      sectionId: string
      generator: 'mcp-tool-registry' | 'openapi'
      snapshot: unknown
    }> = []
    const deployedSha =
      process.env.COMMIT_REF ??
      process.env.VERCEL_GIT_COMMIT_SHA ??
      process.env.GITHUB_SHA
    const canGenerate =
      observed?.defaultBranch === true && deployedSha === input.mergeRevision
    // Source availability is explicit per generator: the OpenAPI generator
    // reads only a fresh snapshot collected from this runtime (never a
    // stored snapshot relabeled with the merge SHA); the MCP generator
    // needs the caller's snapshot. Without their source at the verified
    // SHA the section stays pending on the durable retry path.
    let openapiSnapshot: unknown = null
    if (canGenerate) {
      try {
        openapiSnapshot = collectIntegrationOperationsSnapshot()
      } catch {
        openapiSnapshot = null
      }
      if (!openapiSnapshot)
        warnings.push(
          'The integration operations snapshot is unavailable at merge time.'
        )
    }
    for (const page of pages) {
      for (const section of page.sections) {
        if (section.owner === 'generated-tool-registry') {
          if (input.mcpSnapshot === null || input.mcpSnapshot === undefined) {
            pendingGeneratedSections.push(section.id)
            warnings.push(
              `Section ${section.id} needs an MCP snapshot; skipped.`
            )
            continue
          }
          if (!canGenerate) {
            pendingGeneratedSections.push(section.id)
            warnings.push(
              `Section ${section.id} awaits a generator running at the verified default-branch merge SHA.`
            )
            continue
          }
          items.push({
            sectionId: section.id,
            generator: 'mcp-tool-registry',
            snapshot: input.mcpSnapshot,
          })
        } else if (section.owner === 'generated-openapi') {
          if (page.key === 'api/reference') {
            pendingGeneratedSections.push(section.id)
            warnings.push(
              `Section ${section.id} uses a locally collected canonical contract; the hosted integration registry cannot replace it.`
            )
            continue
          }
          if (!openapiSnapshot) {
            pendingGeneratedSections.push(section.id)
            warnings.push(
              `Section ${section.id} awaits a generator running at the verified default-branch merge SHA.`
            )
            continue
          }
          items.push({
            sectionId: section.id,
            generator: 'openapi',
            snapshot: openapiSnapshot,
          })
        }
      }
    }
    if (items.length > 0) {
      const refreshed = await refreshGeneratedSections(
        organizationId,
        projectRef,
        { sections: items, verifiedSha: input.mergeRevision }
      )
      if (refreshed.error) return { data: null, error: refreshed.error }
      refreshedSections.push(
        ...refreshed.data.refreshed.map((entry) => entry.sectionId)
      )
      warnings.push(...refreshed.data.warnings)
      pendingGeneratedSections.push(...refreshed.data.failed)
    }
  }

  // Fingerprint verification: stored fingerprints move to merge-observed
  // values so the next change compares against merged truth.
  const updatedBindings: string[] = []
  if (input.contracts.length > 0) {
    const bindings = await resolverRepository.listEntityBindings(
      tenant.id,
      project.id,
      input.repositoryId ?? null
    )
    for (const contract of input.contracts) {
      const identityMatch =
        contract.identity && contract.identity.length > 0
          ? bindings.find(
              (binding) =>
                ((binding.kind !== 'path' &&
                  binding.locator === contract.identity) ||
                  binding.symbolName === contract.identity) &&
                (binding.fingerprintType === null ||
                  binding.fingerprintType === contract.type)
            )
          : undefined
      const match =
        identityMatch ??
        bindings.find(
          (binding) =>
            binding.kind === 'path' &&
            (contract.path === binding.locator ||
              contract.path.startsWith(`${binding.locator}/`)) &&
            (binding.fingerprintType === null ||
              binding.fingerprintType === contract.type)
        )
      if (!match) continue
      if (match.contractFingerprint === contract.fingerprint) continue
      await mergeRepository.updateBindingFingerprint(match.bindingId, {
        contractFingerprint: contract.fingerprint,
        fingerprintType: contract.type,
        fingerprintSource: contract.source ?? match.fingerprintSource,
      })
      updatedBindings.push(match.bindingId)
    }
  }

  const evaluation = await evaluateRunDocs(tenant.id, project.id, run.id, {
    publishedOnly: true,
  })
  const health: DocsHealth = evaluation.health
  const now = toDbUnixSeconds(nowUnixSeconds())
  await software.runInTransaction(async (tx) => {
    const locked = await software.lockRunForReconcile(tx, tenant.id, run.id)
    if (!locked) throw new Error('The Run no longer exists.')
    await software.recordRunDocsOutcome(tx, run.id, {
      docsStatus: health,
      docsNote: `post-merge ${input.mergeRevision.slice(0, 7)}: ${evaluation.units.covered} covered; ${evaluation.units.missing.length} missing; ${evaluation.units.stale.length} stale`,
      publicContractChanged: input.contracts.length > 0,
      headRevision: input.mergeRevision,
      reconciledAt: now,
      reconciledByExecutionId: null,
      reconciliationSourceRef: `merge:${input.mergeRevision}`,
      documentationEvidence: evaluation.evidence,
      updatedAt: now,
    })
  })

  return {
    data: {
      object: 'projects.docs-merge',
      runId: run.id,
      promotedRevisions,
      outdatedDrafts: outdatedDraftIds,
      skippedDrafts,
      refreshedSections,
      pendingGeneratedSections: [...new Set(pendingGeneratedSections)],
      updatedBindings,
      docsHealth: health,
      units: evaluation.units,
      warnings,
    },
    error: null,
  }
}
