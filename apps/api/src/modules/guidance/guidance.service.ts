import {
  resolveGuidance,
  systemGuidanceSeed,
  guidanceResolveInputSchema,
  applyCardFeatures,
  selectDeliverableCards,
  type GuidanceDeliverInput,
  type GuidanceArtifactInput,
  type GuidanceResolveInput,
  type GuidanceRevisionInput,
} from '@876/projects/guidance'
import {
  guidanceBodyDigest,
  guidanceRevisionFingerprint,
} from '@876/projects/guidance/digest'
import {
  retrieveExecution,
  resolveEnabledTenant,
  getCompactRunContext,
  listReportsByExecution,
} from '../delivery/index.js'
import { retrieveSession } from '../harness-sessions/index.js'
import { getError } from '../../http/errors.js'
import * as repository from './guidance.repository.js'

export const list = repository.list
export async function retrieve(
  slug: string,
  revisionNumber?: number,
  channel: 'stable' | 'canary' = 'stable'
) {
  const artifact = await repository.retrieve(slug)
  if (!artifact) return getError('projects/guidance-not-found')
  const id =
    channel === 'canary'
      ? (artifact.canaryRevisionId ?? artifact.stableRevisionId)
      : artifact.stableRevisionId
  if (revisionNumber === undefined && !id)
    return getError('projects/guidance-not-found')
  const revision = await repository.retrieveRevision(
    artifact.id,
    revisionNumber === undefined ? { id: id! } : { revision: revisionNumber }
  )
  // Runtime reads never expose unpublished drafts, including reads by revision number.
  if (!revision || !(await repository.wasPublished(artifact.id, revision.id)))
    return getError('projects/guidance-not-found')
  if (guidanceBodyDigest(revision.bodyMarkdown) !== revision.checksum)
    throw new Error('Guidance integrity violation')
  return { artifact, revision }
}
export async function resolve(
  organizationId: string,
  input: GuidanceResolveInput
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant.error
  const execution = input.executionId
    ? await retrieveExecution(organizationId, input.executionId)
    : null
  if (execution?.error) return execution.error
  if (execution) {
    input = {
      ...input,
      harnessKey: execution.data.harnessKey ?? undefined,
      role: execution.data.parentExecutionId
        ? 'worker'
        : (execution.data.role ?? input.role),
      runId: execution.data.runId,
    }
  }
  const context = input.runId
    ? await getCompactRunContext(organizationId, input.runId)
    : null
  if (context?.error) return context.error
  if (context)
    input = {
      ...input,
      executionPattern: guidanceResolveInputSchema.shape.executionPattern.parse(
        context.data.run.executionPattern ?? 'direct'
      ),
    }
  const result = resolveGuidance(
    await repository.published(input.channel),
    input,
    {
      organizationId,
      projectId:
        input.projectId ??
        (input.runId
          ? await repository.runProjectId(tenant.data.id, input.runId)
          : undefined),
    }
  )
  if (context) {
    result.compliance.tasks =
      context.data.taskCounts.total > 0 ? 'present' : 'missing'
    result.compliance.evidence = context.data.trackingHealth.requirements.every(
      (r) => r.state === 'satisfied' || r.state === 'not-required'
    )
      ? 'ready'
      : 'pending'
    if (result.compliance.tasks === 'missing')
      result.warnings.push({
        code: 'TASKS_MISSING',
        message:
          'Sync actionable Tasks and verify readback before substantive implementation.',
      })
    if (
      input.executionId &&
      !context.data.executions.some((e) => e.id === input.executionId)
    )
      return getError('projects/execution-not-found')
  }
  if (execution && input.executionId) {
    await repository.recordExposure(
      input.executionId,
      [...result.required, ...result.recommended, ...result.optional].map(
        (g) => g.revisionId
      ),
      input.boundary,
      input.harnessKey
    )
  }
  return result
}
/**
 * Pick the card a tool result should carry. Each card is claimed atomically per
 * session and digest, so concurrent or repeated triggers deliver it once.
 */
export async function deliver(
  organizationId: string,
  input: GuidanceDeliverInput
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant.error
  let several = false
  if (input.trigger === 'issue-created' && input.issueId)
    several =
      (await repository.recordSessionIssue(input.sessionId, input.issueId)) >= 2
  if (input.trigger === 'session-ended') {
    const reports = await listReportsByExecution(
      organizationId,
      input.sessionId,
      { limit: 1 }
    )
    if (!reports.error && reports.data.items.length > 0) return { card: null }
  }
  const resolved = resolveGuidance(
    await repository.published(input.channel),
    guidanceResolveInputSchema.parse({
      channel: input.channel,
      role: input.role,
      harnessKey: input.harnessKey,
    })
  )
  for (const candidate of selectDeliverableCards(resolved, input.trigger)) {
    if (candidate.slug === 'projects/cards/planning' && !several) continue
    const card = applyCardFeatures(
      candidate.slug,
      candidate.card,
      input.features
    )
    if (!card) continue
    if (!(await repository.claimDelivery(input.sessionId, candidate.digest)))
      continue
    return {
      card: {
        slug: candidate.slug,
        revisionId: candidate.revisionId,
        digest: candidate.digest,
        ...card,
      },
    }
  }
  return { card: null }
}
export async function detail(slug: string) {
  const artifact = await repository.retrieve(slug)
  if (!artifact) return getError('projects/guidance-not-found')
  return {
    artifact,
    revisions: await repository.revisions(artifact.id),
    audit: await repository.audit(artifact.id),
  }
}
export async function create(input: GuidanceArtifactInput, actorId: string) {
  if (input.kind !== 'preference' && input.scopeType !== 'system')
    return getError('projects/guidance-release-invalid', {
      details: {
        reason: 'Only preferences may be organization or project scoped',
      },
    })
  if (
    input.slug === 'projects-core' &&
    (!input.protected || input.kind !== 'core')
  )
    return getError('projects/guidance-core-protected')
  return repository.create(input, actorId)
}
export async function draft(
  slug: string,
  input: GuidanceRevisionInput,
  actorId: string
) {
  const artifact = await repository.retrieve(slug)
  if (!artifact) return getError('projects/guidance-not-found')
  if (
    artifact.protected &&
    (input.enforcement !== 'mandatory' ||
      Object.values(input.applicability).some((v) =>
        Array.isArray(v) ? v.length > 0 : v
      ))
  )
    return getError('projects/guidance-core-protected')
  return repository.draft(artifact.id, input, actorId, 'console')
}
export async function release(
  slug: string,
  input: {
    action: 'publish-canary' | 'promote-stable' | 'rollback' | 'retire'
    revisionId: string | null
    expectedRevisionId: string | null
  },
  actorId: string
) {
  const artifact = await repository.retrieve(slug)
  if (!artifact) return getError('projects/guidance-not-found')
  const result = await repository.release(
    artifact.id,
    input.revisionId,
    input.action,
    actorId,
    input.expectedRevisionId
  )
  return result.error
    ? getError('projects/guidance-release-invalid', {
        details: { reason: result.error },
      })
    : result.artifact
}
export async function syncSeed() {
  const results = []
  for (const entry of systemGuidanceSeed) {
    const artifact =
      (await repository.retrieve(entry.artifact.slug)) ??
      (await repository.create(entry.artifact, 'system-seed'))
    const existing = await repository.revisions(artifact.id)
    const changed =
      !existing[0] ||
      guidanceRevisionFingerprint(existing[0]) !==
        guidanceRevisionFingerprint(entry.revision)
    if (!changed && !artifact.slug.startsWith('projects/cards/')) {
      results.push({ slug: artifact.slug, state: 'current' })
      continue
    }
    const result = await repository.draft(
      artifact.id,
      entry.revision,
      'system-seed',
      'seed'
    )
    if (
      !result.drift &&
      result.revision &&
      artifact.slug.startsWith('projects/cards/')
    ) {
      if (artifact.canaryRevisionId !== result.revision.id) {
        const canary = await repository.release(
          artifact.id,
          result.revision.id,
          'publish-canary',
          'system-seed',
          artifact.canaryRevisionId
        )
        if (canary.error)
          throw new Error(`Guidance seed release failed: ${canary.error}`)
      }
      if (artifact.stableRevisionId !== result.revision.id) {
        const stable = await repository.release(
          artifact.id,
          result.revision.id,
          'promote-stable',
          'system-seed',
          artifact.stableRevisionId
        )
        if (stable.error)
          throw new Error(`Guidance seed release failed: ${stable.error}`)
      }
    }
    results.push({
      slug: artifact.slug,
      state: result.drift ? 'console-drift' : 'drafted',
    })
  }
  return results
}
