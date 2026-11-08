import {
  resolveGuidance,
  selectGuidanceWinner,
  systemGuidanceSeed,
  guidanceArtifactInputSchema,
  guidanceResolveInputSchema,
  applyCardFeatures,
  selectDeliverableCards,
  type GuidanceArtifact,
  type GuidanceDeliverInput,
  type GuidanceArtifactInput,
  type GuidanceResolveInput,
  type GuidanceRevisionInput,
  type GuidanceScopes,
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
import { sourcedGuidance } from './guidance.sources.js'

type GuidanceActor = repository.GuidanceActor

type GuidanceScope = {
  scopeType: GuidanceArtifact['scopeType']
  scopeId: string | null
}
const systemScope: GuidanceScope = { scopeType: 'system', scopeId: null }
const selectedRevisionId = (
  artifact: GuidanceArtifact,
  channel: 'stable' | 'canary'
) =>
  channel === 'canary'
    ? (artifact.canaryRevisionId ?? artifact.stableRevisionId)
    : artifact.stableRevisionId

export const list = repository.list

/** Published-version signal for the guidance visible to an organization. */
export async function version(
  organizationId: string,
  channel: 'stable' | 'canary' = 'stable'
) {
  return {
    object: 'guidance-version' as const,
    channel,
    version: await repository.publishedVersion(organizationId),
  }
}

export async function scopesFor(
  tenantId: string,
  organizationId: string,
  input: { projectId?: string; issueId?: string; teamIds?: string[] }
): Promise<GuidanceScopes> {
  // Another tenant's project ID must never match, so it is dropped, not rejected.
  const projectId =
    input.projectId &&
    (await repository.projectBelongsToTenant(tenantId, input.projectId))
      ? input.projectId
      : undefined
  const lead = projectId
    ? await repository.leadTeamId(tenantId, projectId)
    : null
  const issueTeam = input.issueId
    ? await repository.issueTeamId(tenantId, input.issueId)
    : null
  const teamIds = [
    ...new Set([
      ...(lead ? [lead] : []),
      ...(issueTeam ? [issueTeam] : []),
      ...(input.teamIds ?? []),
    ]),
  ]
  return { organizationId, projectId, teamIds }
}

export async function retrieve(
  organizationId: string,
  slug: string,
  options: {
    revision?: number
    channel?: 'stable' | 'canary'
    projectId?: string
  } = {}
) {
  const { revision: revisionNumber, channel = 'stable', projectId } = options
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant.error
  const scopes = await scopesFor(tenant.data.id, organizationId, { projectId })
  const rows = (await repository.candidates(organizationId, slug)).filter(
    (row) =>
      row.status === 'published' &&
      (revisionNumber !== undefined || selectedRevisionId(row, channel))
  )
  const artifact = selectGuidanceWinner(rows, scopes)
  if (!artifact) return getError('projects/guidance-not-found')
  const id = selectedRevisionId(artifact, channel)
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
  const projectId =
    input.projectId ??
    (input.runId
      ? await repository.runProjectId(tenant.data.id, input.runId)
      : undefined)
  const result = resolveGuidance(
    [
      ...(await repository.published(input.channel, organizationId)),
      ...(await sourcedGuidance({ organizationId, channel: input.channel })),
    ],
    input,
    await scopesFor(tenant.data.id, organizationId, {
      projectId,
      issueId: input.issueId,
      teamIds: input.teamIds,
    })
  )
  result.version = await repository.publishedVersion(organizationId)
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
    await repository.published(input.channel, organizationId),
    guidanceResolveInputSchema.parse({
      channel: input.channel,
      role: input.role,
      harnessKey: input.harnessKey,
    }),
    { organizationId }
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
export async function detail(
  organizationId: string,
  slug: string,
  scope: GuidanceScope = systemScope
) {
  const artifact = await repository.retrieveExact(
    organizationId,
    slug,
    scope.scopeType,
    scope.scopeId
  )
  if (!artifact) return getError('projects/guidance-not-found')
  return {
    artifact,
    revisions: await repository.revisions(artifact.id),
    audit: await repository.audit(artifact.id),
  }
}

const scopeInvalid = (reason: string) =>
  getError('projects/guidance-scope-invalid', { details: { reason } })

export async function create(
  organizationId: string,
  input: GuidanceArtifactInput,
  actor: GuidanceActor
) {
  if (
    input.slug === 'projects-core' &&
    (!input.protected || input.kind !== 'core')
  )
    return getError('projects/guidance-core-protected')
  const platform =
    input.scopeType === 'system' ||
    (input.scopeType === 'organization' && input.scopeId === null)
  if (platform) {
    if (input.organizationId !== null || input.ownerType !== 'system')
      return scopeInvalid('Platform guidance has no organization owner')
    return createUnique(input, actor)
  }
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant.error
  const scopeId = input.scopeId!
  if (input.scopeType === 'organization' && scopeId !== organizationId)
    return scopeInvalid('Organization scope must be this organization')
  if (
    input.scopeType === 'team' &&
    !(await repository.teamBelongsToTenant(tenant.data.id, scopeId))
  )
    return scopeInvalid('Team does not belong to this organization')
  if (
    input.scopeType === 'project' &&
    !(await repository.projectBelongsToTenant(tenant.data.id, scopeId))
  )
    return scopeInvalid('Project does not belong to this organization')
  // Ownership comes from the route, never from the request body.
  return createUnique(
    guidanceArtifactInputSchema.parse({
      ...input,
      organizationId,
      ownerType: 'organization',
      ownerId: organizationId,
    }),
    actor
  )
}

async function createUnique(
  input: GuidanceArtifactInput,
  actor: GuidanceActor
) {
  try {
    return await repository.create(input, actor)
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002')
      return getError('projects/guidance-release-invalid', {
        details: { reason: 'exists' },
      })
    throw error
  }
}

export async function draft(
  organizationId: string,
  slug: string,
  scope: GuidanceScope,
  input: GuidanceRevisionInput,
  actor: GuidanceActor
) {
  const artifact = await repository.retrieveExact(
    organizationId,
    slug,
    scope.scopeType,
    scope.scopeId
  )
  if (!artifact) return getError('projects/guidance-not-found')
  if (
    artifact.protected &&
    (input.enforcement !== 'mandatory' ||
      Object.values(input.applicability).some((v) =>
        Array.isArray(v) ? v.length > 0 : v
      ))
  )
    return getError('projects/guidance-core-protected')
  return repository.draft(artifact.id, input, actor, 'console')
}
export async function release(
  organizationId: string,
  slug: string,
  scope: GuidanceScope,
  input: {
    action: 'publish-canary' | 'promote-stable' | 'rollback' | 'retire'
    revisionId: string | null
    expectedRevisionId: string | null
  },
  actor: GuidanceActor
) {
  const artifact = await repository.retrieveExact(
    organizationId,
    slug,
    scope.scopeType,
    scope.scopeId
  )
  if (!artifact) return getError('projects/guidance-not-found')
  const result = await repository.release(
    artifact.id,
    input.revisionId,
    input.action,
    actor,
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
      (await repository.retrievePlatform(
        entry.artifact.slug,
        entry.artifact.scopeType,
        entry.artifact.scopeId
      )) ??
      (await repository.create(
        entry.artifact,
        repository.serviceActor('system-seed')
      ))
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
      repository.serviceActor('system-seed'),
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
          repository.serviceActor('system-seed'),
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
          repository.serviceActor('system-seed'),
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
