import {
  resolveGuidance,
  systemGuidanceSeed,
  guidanceResolveInputSchema,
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
} from '../delivery/index.js'
import { LIVE_EXECUTION_TTL_SECONDS } from '@876/projects/contracts'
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
      role: execution.data.parentExecutionId ? 'worker' : execution.data.role,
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
    input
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
    const session = execution.data.harnessSessionId
      ? await retrieveSession(organizationId, execution.data.harnessSessionId)
      : null
    if (session?.error) return session.error
    const metadata = session?.data.metadata
    const observed = metadata?.leaseObservedAt
    result.compliance.live =
      execution.data.status === 'running' &&
      session?.data.status === 'active' &&
      metadata?.leaseExecutionId === execution.data.id &&
      typeof observed === 'number' &&
      Math.floor(Date.now() / 1000) - observed <= LIVE_EXECUTION_TTL_SECONDS
        ? 'observed'
        : 'missing'
    if (result.compliance.live === 'missing')
      result.warnings.push({
        code: 'LIVE_LEASE_MISSING',
        message:
          'Verify this exact Execution’s observed lease; registration is insufficient.',
      })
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
    if (!changed) {
      results.push({ slug: artifact.slug, state: 'current' })
      continue
    }
    const result = await repository.draft(
      artifact.id,
      entry.revision,
      'system-seed',
      'seed'
    )
    results.push({
      slug: artifact.slug,
      state: result.drift ? 'console-drift' : 'drafted',
    })
  }
  return results
}
