import {
  DEFAULT_RULE_SIZE_WARNING_LINES,
  ORGANIZATION_REQUIRED_GUIDES,
  ORGANIZATION_SHARED_RULES,
  resolveGuidance,
  selectGuidanceWinner,
  systemGuidanceSeed,
  guidanceApplicabilitySchema,
  guidanceArtifactInputSchema,
  guidanceResolveInputSchema,
  guidanceRevisionInputSchema,
  guidanceForRepositoryResultSchema,
  guidanceProposeUpstreamResultSchema,
  standardsCheckResultSchema,
  type StandardsCheckInput,
  type GuidanceProposeUpstreamInput,
  applyCardFeatures,
  selectDeliverableCards,
  sortModelGuides,
  targetGuidance,
  type GuidanceModelIdentity,
  type GuidanceApplicability,
  type GuidanceArtifact,
  type GuidanceDeliverInput,
  type GuidanceArtifactInput,
  type GuidancePatchApplicabilityInput,
  type GuidanceResolveInput,
  type GuidanceRevisionInput,
  type GuidanceScopes,
  type GuidanceResolveResult,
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
import { DOCS_MESSAGES } from '@876/projects/contracts'
import { retrieveSession } from '../harness-sessions/index.js'
import { getError } from '../../http/errors.js'
import { getLogger } from '../../platform/logger.js'
import { providers } from '../../providers/index.js'
import { resolveCatalogModel } from '../ai-catalog/index.js'
import * as repository from './guidance.repository.js'
import * as preferences from '../preferences/index.js'
import { releaseStateLine } from '../releases/index.js'
import { sourcedGuidance } from './guidance.sources.js'

const log = getLogger('guidance')

function optionalRepoFn<K extends keyof typeof repository>(
  key: K
): (typeof repository)[K] | undefined {
  try {
    const fn = repository[key]
    return typeof fn === 'function' ? fn : undefined
  } catch {
    return undefined
  }
}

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

/** Model guidance is a Cloud capability; a provider error counts as off. */
export async function modelGuidanceEnabled(organizationId: string) {
  try {
    return (await providers.runtimeFeatures.getCapabilities(organizationId))
      .modelGuidance
  } catch {
    return false
  }
}

async function modelIdentity(
  tenantId: string,
  source: {
    modelKey?: string | null
    rawModelIdentifier?: string | null
    harnessKey?: string | null
  },
  modelGuidance: boolean
): Promise<GuidanceModelIdentity> {
  if (!modelGuidance || !(source.rawModelIdentifier || source.modelKey))
    return {
      modelKey: null,
      modelFamily: null,
      modelDeveloper: null,
      modelGuidance,
    }
  const resolved = await resolveCatalogModel({
    tenantId,
    modelKey: source.modelKey ?? null,
    rawModelIdentifier: source.rawModelIdentifier ?? null,
    harnessKey: source.harnessKey ?? null,
    recordObservation: false,
  })
  return {
    modelKey: resolved.canonicalModelKey,
    modelFamily: resolved.modelFamily,
    modelDeveloper: resolved.modelDeveloperOrgKey,
    modelGuidance,
  }
}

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

async function resolveTenantProjectId(
  tenantId: string,
  projectRef: string | undefined
): Promise<string | undefined> {
  if (!projectRef) return undefined
  return (await repository.resolveProjectId(tenantId, projectRef)) ?? undefined
}

export async function scopesFor(
  tenantId: string,
  organizationId: string,
  input: {
    projectId?: string
    issueId?: string
    teamIds?: string[]
    repository?: string
  }
): Promise<GuidanceScopes> {
  // Another tenant's project ID or key must never match, so it is dropped, not rejected.
  const projectId = await resolveTenantProjectId(tenantId, input.projectId)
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
  const resolveRepoId = optionalRepoFn('resolveRepositoryId')
  const repositoryId =
    input.repository && resolveRepoId
      ? ((await resolveRepoId(tenantId, input.repository)) ?? undefined)
      : undefined
  return {
    organizationId,
    projectId,
    teamIds,
    ...(repositoryId ? { repositoryId } : {}),
  }
}

export async function retrieve(
  organizationId: string,
  slug: string,
  options: {
    revision?: number
    revisionId?: string
    channel?: 'stable' | 'canary'
    projectId?: string
  } = {}
) {
  const {
    revision: revisionNumber,
    revisionId,
    channel = 'stable',
    projectId,
  } = options
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant.error
  if (revisionId) {
    const entry = await repository.retrieveRevisionById(
      organizationId,
      revisionId
    )
    if (!entry || entry.artifact.slug !== slug)
      return getError('projects/guidance-not-found')
    if (!(await repository.wasPublished(entry.artifact.id, entry.revision.id)))
      return getError('projects/guidance-not-found')
    if (
      guidanceBodyDigest(entry.revision.bodyMarkdown) !==
      entry.revision.checksum
    )
      throw new Error('Guidance integrity violation')
    return entry
  }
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

export async function retrieveRevision(
  organizationId: string,
  revisionId: string,
  slug?: string
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant.error
  const entry = await repository.retrieveRevisionById(
    organizationId,
    revisionId
  )
  if (!entry) return getError('projects/guidance-not-found')
  if (slug && entry.artifact.slug !== slug)
    return getError('projects/guidance-not-found')
  if (!(await repository.wasPublished(entry.artifact.id, entry.revision.id)))
    return getError('projects/guidance-not-found')
  if (
    guidanceBodyDigest(entry.revision.bodyMarkdown) !== entry.revision.checksum
  )
    throw new Error('Guidance integrity violation')
  return entry
}
async function ruleSizeWarningThreshold(
  organizationId: string,
  projectId: string | undefined
): Promise<number> {
  const resolved = await preferences.resolveForProject(
    organizationId,
    projectId,
    ['guidance.ruleSizeWarning']
  )
  const value = resolved.data?.[0]?.value
  return typeof value === 'number' && Number.isInteger(value) && value >= 1
    ? value
    : DEFAULT_RULE_SIZE_WARNING_LINES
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
  const rawProjectId =
    input.projectId ??
    (input.runId
      ? await repository.runProjectId(tenant.data.id, input.runId)
      : undefined)
  const projectId = await resolveTenantProjectId(tenant.data.id, rawProjectId)
  const modelGuidance = await modelGuidanceEnabled(organizationId)
  const callerIdentity = execution
    ? await modelIdentity(tenant.data.id, execution.data, modelGuidance)
    : input.model
      ? await modelIdentity(
          tenant.data.id,
          { rawModelIdentifier: input.model, harnessKey: input.harnessKey },
          modelGuidance
        )
      : undefined
  const entries = [
    ...(await repository.published(input.channel, organizationId)),
    ...(await sourcedGuidance({ organizationId, channel: input.channel })),
  ]
  const briefSnapshotFn = optionalRepoFn('briefSnapshotForExecution')
  const briefSnapshot =
    input.mode !== 'catalog' && input.executionId && briefSnapshotFn
      ? await briefSnapshotFn(tenant.data.id, input.executionId)
      : null
  let effectiveEntries = entries
  if (briefSnapshot !== null) {
    const entriesByIds = optionalRepoFn('entriesForRevisionIds')
    const pinnedSlugs = new Set(briefSnapshot.guidance.map((g) => g.slug))
    const pinnedEntries =
      entriesByIds && briefSnapshot.guidance.length > 0
        ? await entriesByIds(
            organizationId,
            briefSnapshot.guidance.map((g) => g.revisionId)
          )
        : []
    effectiveEntries = [
      ...pinnedEntries,
      ...entries.filter(
        (entry) =>
          !pinnedSlugs.has(entry.artifact.slug) &&
          (entry.artifact.scopeType === 'system' ||
            entry.artifact.kind === 'model-guide' ||
            (entry.revision.applicability.tools?.length ?? 0) > 0 ||
            (entry.revision.applicability.errorCodes?.length ?? 0) > 0)
      ),
    ]
  }
  const scopes = await scopesFor(tenant.data.id, organizationId, {
    projectId,
    issueId: input.issueId,
    teamIds: input.teamIds,
    repository: input.repository,
  })
  const warningLines = await ruleSizeWarningThreshold(organizationId, projectId)
  const result = resolveGuidance(
    effectiveEntries,
    input,
    scopes,
    callerIdentity,
    { ruleSizeWarningLines: warningLines }
  )
  const requestedModel =
    input.model ??
    execution?.data.rawModelIdentifier ??
    execution?.data.modelKey ??
    null
  const callerResolved = Boolean(
    callerIdentity &&
    (callerIdentity.modelKey !== null ||
      callerIdentity.modelFamily !== null ||
      callerIdentity.modelDeveloper !== null)
  )
  const callerUnresolved =
    Boolean(requestedModel) && modelGuidance && !callerResolved
  if (callerUnresolved) {
    result.warnings.push({
      code: 'MODEL_UNRESOLVED',
      message: `Model ${requestedModel} is not in the AI catalog, so no model guidance applies to it. Check the model id with eight76 catalog models.`,
    })
  }
  if (requestedModel) {
    result.model = {
      requested: requestedModel,
      modelKey: callerIdentity?.modelKey ?? null,
      modelFamily: callerIdentity?.modelFamily ?? null,
      modelDeveloper: callerIdentity?.modelDeveloper ?? null,
      resolved: callerResolved,
    }
  } else {
    result.model = null
  }
  if (input.targets?.length) {
    for (const target of input.targets) {
      const identity = await modelIdentity(
        tenant.data.id,
        { rawModelIdentifier: target.model, harnessKey: target.harness },
        modelGuidance
      )
      const unresolved =
        Boolean(target.model) &&
        modelGuidance &&
        identity.modelKey === null &&
        identity.modelFamily === null &&
        identity.modelDeveloper === null
      if (unresolved)
        result.warnings.push({
          code: 'MODEL_UNRESOLVED',
          message: `Model ${target.model} is not in the AI catalog, so no model guidance applies to it. Check the model id with eight76 catalog models.`,
        })
      result.targets.push({
        input: target,
        resolved: unresolved
          ? null
          : {
              harnessKey: target.harness ?? null,
              modelKey: identity.modelKey,
              modelFamily: identity.modelFamily,
            },
        guidance: targetGuidance(
          resolveGuidance(
            entries,
            {
              ...input,
              harnessKey: target.harness,
              role: 'worker',
              mode: 'resolve',
              targets: undefined,
            },
            scopes,
            identity,
            { ruleSizeWarningLines: warningLines }
          )
        ),
      })
    }
  }
  result.version = await repository.publishedVersion(organizationId)
  const settings = await preferences.agentPreferences(organizationId, projectId)
  if (settings.error !== null)
    result.warnings.push({
      code: settings.error.code,
      message: settings.error.message,
    })
  else result.preferences = settings.data
  if (context) {
    result.compliance.tasks =
      context.data.taskCounts.total > 0 ? 'present' : 'missing'
    result.compliance.evidence = context.data.trackingHealth.requirements.every(
      (r) => r.state === 'satisfied' || r.state === 'not-required'
    )
      ? 'ready'
      : 'pending'
    const docsRequirement = context.data.trackingHealth.requirements.find(
      (r) => r.kind === 'documentation'
    )
    result.compliance.docs =
      docsRequirement?.state === 'missing' ||
      docsRequirement?.state === 'pending'
        ? 'open'
        : docsRequirement?.state === 'satisfied'
          ? 'ready'
          : 'not-required'
    if (result.compliance.docs === 'open' && input.boundary === 'completion')
      result.warnings.push({
        code: 'DOCS_OPEN',
        message: DOCS_MESSAGES.openWarning,
      })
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
  if (projectId) {
    const line = await releaseStateLine(
      organizationId,
      tenant.data.id,
      projectId
    )
    if (line) result.releaseState = line
  }
  return result
}
export type ModelGuidanceDeliveryStatus =
  'delivered' | 'none' | 'unresolved' | 'disabled' | 'failed'

export async function readModelGuidanceBody(
  guidanceId: string,
  revisionId: string
) {
  const revision = await repository.retrieveRevision(guidanceId, {
    id: revisionId,
  })
  return revision?.bodyMarkdown
}

export function recordBriefGuidanceExposure(
  executionId: string,
  revisionIds: string[],
  harnessKey?: string
) {
  return repository.recordExposure(
    executionId,
    revisionIds,
    'brief_context',
    harnessKey
  )
}

/**
 * Model guides for the model running an Execution, for `projects_context`.
 * Never throws; returns status `failed` on error, `disabled` when capability is off,
 * `unresolved` when model is unknown, `none` when resolved with no guides,
 * or `delivered` when guides apply.
 */
export async function modelGuidanceForExecution(
  organizationId: string,
  input: {
    executionId: string
    projectId: string
    workIntent: GuidanceResolveInput['workIntent']
  }
): Promise<{
  model: string | null
  guidance: GuidanceResolveResult['required']
  status: ModelGuidanceDeliveryStatus
}> {
  try {
    const tenant = await resolveEnabledTenant(organizationId)
    if (tenant.error) {
      log.error(
        {
          organizationId,
          executionId: input.executionId,
          error: tenant.error,
        },
        'Failed to resolve tenant for model guidance'
      )
      return { model: null, guidance: [], status: 'failed' }
    }
    if (!(await modelGuidanceEnabled(organizationId))) {
      return { model: null, guidance: [], status: 'disabled' }
    }
    const execution = await retrieveExecution(organizationId, input.executionId)
    if (execution.error) {
      log.error(
        {
          organizationId,
          executionId: input.executionId,
          error: execution.error,
        },
        'Failed to retrieve execution for model guidance'
      )
      return { model: null, guidance: [], status: 'failed' }
    }
    const identity = await modelIdentity(tenant.data.id, execution.data, true)
    if (
      identity.modelKey === null &&
      identity.modelFamily === null &&
      identity.modelDeveloper === null
    ) {
      return {
        model:
          execution.data.modelKey ?? execution.data.rawModelIdentifier ?? null,
        guidance: [],
        status: 'unresolved',
      }
    }
    // D1: Brief Context delivers stable channel only. Canary is observable through preview
    // and explicit projects_context. Canary must not silently change production agent behavior.
    // D2: Delivery role is worker for Brief Context executions; Brief Context does not guess other roles.
    const resolveInput = guidanceResolveInputSchema.parse({
      workIntent: input.workIntent,
      role: 'worker',
      harnessKey: execution.data.harnessKey ?? undefined,
      projectId: input.projectId,
      channel: 'stable',
    })
    const result = resolveGuidance(
      [
        ...(await repository.published(resolveInput.channel, organizationId)),
        ...(await sourcedGuidance({
          organizationId,
          channel: resolveInput.channel,
        })),
      ],
      resolveInput,
      await scopesFor(tenant.data.id, organizationId, {
        projectId: input.projectId,
      }),
      identity
    )
    const allGuides = [
      ...result.required,
      ...result.recommended,
      ...result.optional,
    ].filter((item) => item.kind === 'model-guide')

    // Confirm each model-guide appears once (artifact dedupe) and order
    // developer -> family -> model -> slug.
    const seen = new Set<string>()
    const uniqueGuides: typeof allGuides = []
    for (const item of allGuides) {
      if (!seen.has(item.slug)) {
        seen.add(item.slug)
        uniqueGuides.push(item)
      }
    }
    const sortedGuides = sortModelGuides(uniqueGuides)
    const model =
      identity.modelKey ?? identity.modelFamily ?? identity.modelDeveloper

    return {
      model,
      guidance: sortedGuides,
      status: sortedGuides.length > 0 ? 'delivered' : 'none',
    }
  } catch (error) {
    log.error(
      { error, organizationId, executionId: input.executionId },
      'Failed to resolve model guidance for execution'
    )
    return { model: null, guidance: [], status: 'failed' }
  }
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

const modelGuidanceUnavailable = () =>
  getError('projects/capability-unavailable', {
    params: { capability: 'Model guidance' },
  })
const scopeInvalid = (reason: string) =>
  getError('projects/guidance-scope-invalid', { details: { reason } })

export async function create(
  organizationId: string,
  input: GuidanceArtifactInput,
  actor: GuidanceActor
) {
  if (
    input.kind === 'model-guide' &&
    !(await modelGuidanceEnabled(organizationId))
  )
    return modelGuidanceUnavailable()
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

async function validateRevisionForArtifact(
  organizationId: string,
  artifact: GuidanceArtifact,
  applicability: GuidanceApplicability | undefined,
  enforcement: GuidanceRevisionInput['enforcement']
) {
  if (artifact.kind === 'model-guide') {
    if (!(await modelGuidanceEnabled(organizationId)))
      return modelGuidanceUnavailable()
    if (
      !applicability ||
      (applicability.modelDevelopers.length === 0 &&
        applicability.modelFamilies.length === 0 &&
        applicability.models.length === 0)
    )
      return getError('projects/model-guide-applicability-required')
  }
  if (
    artifact.protected &&
    (enforcement !== 'mandatory' ||
      Object.values(applicability ?? {}).some((v) =>
        Array.isArray(v) ? v.length > 0 : v
      ))
  )
    return getError('projects/guidance-core-protected')
  if (
    artifact.scopeType === 'system' &&
    ((applicability?.projects?.length ?? 0) > 0 ||
      (applicability?.repositories?.length ?? 0) > 0)
  )
    return scopeInvalid(
      'Project and repository applicability lists are not allowed on system scope artifacts'
    )
  return null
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
  const validationError = await validateRevisionForArtifact(
    organizationId,
    artifact,
    input.applicability,
    input.enforcement
  )
  if (validationError) return validationError
  return repository.draft(artifact.id, input, actor, 'console')
}

export async function promote(
  organizationId: string,
  guidanceId: string,
  actor: GuidanceActor
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant.error
  const source = await repository.retrieveById(organizationId, guidanceId)
  if (!source || source.organizationId !== organizationId)
    return getError('projects/guidance-not-found')
  if (source.sourceMode !== 'mirrored')
    return getError('projects/guidance-release-invalid', {
      details: { reason: 'not-mirrored' },
    })
  if (source.scopeType !== 'project' || !source.scopeId)
    return scopeInvalid('Mirrored artifact has no project scope')

  const slug = source.slug.startsWith('mirror/')
    ? source.slug.slice('mirror/'.length)
    : source.slug
  const parsedSlug = guidanceArtifactInputSchema.safeParse({
    slug,
    name: source.name,
    description: source.description,
    kind: source.kind,
    ownerType: 'organization',
    ownerId: organizationId,
    scopeType: 'organization',
    scopeId: organizationId,
    organizationId,
    locked: false,
    sourceMode: 'projects',
    protected: false,
  })
  if (!parsedSlug.success)
    return scopeInvalid('Mirrored slug is invalid for a shared rule')

  const revisions = await repository.revisions(source.id)
  const latest = revisions[0]
  if (!latest) return getError('projects/guidance-not-found')

  const existing = await repository.retrieveExact(
    organizationId,
    slug,
    'organization',
    organizationId
  )
  if (existing)
    return getError('projects/guidance-slug-taken', { params: { slug } })

  const revisionInput = guidanceRevisionInputSchema.parse({
    bodyMarkdown: latest.bodyMarkdown,
    card: { summary: latest.card.summary, rules: latest.card.rules },
    applicability: {
      ...latest.applicability,
      projects: [source.scopeId],
    },
    enforcement: latest.enforcement,
    changeSummary: `Promoted from ${source.slug}`,
  })

  try {
    return await repository.promote({
      targetArtifact: parsedSlug.data,
      revision: revisionInput,
      actor,
    })
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002')
      return getError('projects/guidance-slug-taken', { params: { slug } })
    throw error
  }
}

export async function patchApplicability(
  organizationId: string,
  guidanceId: string,
  input: GuidancePatchApplicabilityInput,
  actor: GuidanceActor
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant.error
  const artifact = await repository.retrieveById(organizationId, guidanceId)
  if (!artifact) return getError('projects/guidance-not-found')
  const revisions = await repository.revisions(artifact.id)
  const latest = revisions[0]
  if (!latest) return getError('projects/guidance-not-found')

  const nextApplicability = guidanceApplicabilitySchema.parse({
    ...latest.applicability,
    ...(input.applicability ?? {}),
    ...(input.projects !== undefined ? { projects: input.projects } : {}),
    ...(input.repositories !== undefined
      ? { repositories: input.repositories }
      : {}),
  })

  const validationError = await validateRevisionForArtifact(
    organizationId,
    artifact,
    nextApplicability,
    latest.enforcement
  )
  if (validationError) return validationError

  return repository.draft(
    artifact.id,
    guidanceRevisionInputSchema.parse({
      bodyMarkdown: latest.bodyMarkdown,
      card: { summary: latest.card.summary, rules: latest.card.rules },
      applicability: nextApplicability,
      enforcement: latest.enforcement,
      changeSummary: input.changeSummary ?? latest.changeSummary,
    }),
    actor,
    'console'
  )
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
  if (artifact.sourceMode === 'mirrored') {
    return getError('projects/guidance-mirrored-not-publishable')
  }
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
const AUTO_PUBLISHED_SEED_SLUGS = new Set([
  'projects-core',
  ...ORGANIZATION_REQUIRED_GUIDES,
  ...ORGANIZATION_SHARED_RULES,
])

function isAutoPublishedSeed(slug: string): boolean {
  return (
    slug.startsWith('projects/cards/') || AUTO_PUBLISHED_SEED_SLUGS.has(slug)
  )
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
    const autoPublish = isAutoPublishedSeed(artifact.slug)
    if (!changed && !autoPublish) {
      results.push({ slug: artifact.slug, state: 'current' })
      continue
    }
    const result = await repository.draft(
      artifact.id,
      entry.revision,
      repository.serviceActor('system-seed'),
      'seed'
    )
    if (!result.drift && result.revision && autoPublish) {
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
    if (
      ORGANIZATION_REQUIRED_GUIDES.has(entry.artifact.slug) &&
      entry.artifact.scopeType === 'organization'
    ) {
      const legacySystem = await repository.retrievePlatform(
        entry.artifact.slug,
        'system',
        null
      )
      if (
        legacySystem &&
        legacySystem.status !== 'retired' &&
        !legacySystem.protected
      ) {
        const retired = await repository.release(
          legacySystem.id,
          null,
          'retire',
          repository.serviceActor('system-seed'),
          legacySystem.stableRevisionId
        )
        if (retired.error)
          throw new Error(`Guidance seed retire failed: ${retired.error}`)
      }
    }
    results.push({
      slug: artifact.slug,
      state: result.drift ? 'console-drift' : 'drafted',
    })
  }
  return results
}

/** Announces a guidance change (for example a preference write) to the organization's agents. */
export async function bumpGuidanceVersion(
  organizationId: string
): Promise<void> {
  await repository.bumpGuidanceVersion(organizationId)
}

function targetPathForSharedArtifact(
  kind: 'rule' | 'skill',
  slug: string
): string {
  return kind === 'rule'
    ? `.agents/rules/${slug}.md`
    : `.agents/skills/${slug}/SKILL.md`
}

function matchesRepositoryApplicability(
  applicability: GuidanceApplicability,
  repositoryId: string | null,
  projectIds: readonly string[]
): boolean {
  if (
    applicability.repositories.length > 0 &&
    (!repositoryId || !applicability.repositories.includes(repositoryId))
  ) {
    return false
  }
  if (
    applicability.projects.length > 0 &&
    !applicability.projects.some((projectId) => projectIds.includes(projectId))
  ) {
    return false
  }
  return true
}

export async function forRepository(
  organizationId: string,
  repositoryRef: string,
  channel: 'stable' | 'canary' = 'stable'
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant.error

  const ctx = await repository.resolveRepositoryGuidanceContext(
    organizationId,
    repositoryRef
  )
  const published = await repository.published(channel, organizationId)

  const candidatesBySlug = new Map<string, typeof published>()
  for (const entry of published) {
    if (entry.artifact.sourceMode === 'mirrored') {
      continue
    }
    const isOrganizationSharedArtifact =
      entry.artifact.organizationId === organizationId &&
      (entry.artifact.scopeType === 'organization' ||
        entry.artifact.scopeType === 'team') &&
      (entry.artifact.kind === 'rule' || entry.artifact.kind === 'skill')
    const isPlatformOrganizationRule =
      entry.artifact.organizationId === null &&
      entry.artifact.scopeType === 'organization' &&
      entry.artifact.scopeId === null &&
      entry.artifact.kind === 'rule'
    if (!isOrganizationSharedArtifact && !isPlatformOrganizationRule) {
      continue
    }
    const list = candidatesBySlug.get(entry.artifact.slug) ?? []
    list.push(entry)
    candidatesBySlug.set(entry.artifact.slug, list)
  }

  const scopes: GuidanceScopes = {
    organizationId,
    teamIds: ctx.teamIds,
  }

  const files = []
  for (const slug of [...candidatesBySlug.keys()].sort()) {
    const group = candidatesBySlug.get(slug) ?? []
    const winningArtifact = selectGuidanceWinner(
      group.map((entry) => entry.artifact),
      scopes
    )
    const winner = winningArtifact
      ? group.find((entry) => entry.artifact.id === winningArtifact.id)
      : undefined
    if (!winner) continue
    if (
      !matchesRepositoryApplicability(
        winner.revision.applicability,
        ctx.repositoryId,
        ctx.projectIds
      )
    ) {
      continue
    }
    const itemChannel =
      channel === 'canary' &&
      winner.artifact.canaryRevisionId === winner.revision.id &&
      winner.artifact.canaryRevisionId !== winner.artifact.stableRevisionId
        ? ('canary' as const)
        : ('stable' as const)
    const sha256 = guidanceBodyDigest(winner.revision.bodyMarkdown).replace(
      /^sha256:/,
      ''
    )
    files.push({
      guidanceId: winner.artifact.id,
      slug: winner.artifact.slug,
      kind: winner.artifact.kind as 'rule' | 'skill',
      scopeType: winner.artifact.scopeType as 'organization' | 'team',
      scopeId: winner.artifact.scopeId,
      channel: itemChannel,
      revisionId: winner.revision.id,
      revision: winner.revision.revision,
      targetPath: targetPathForSharedArtifact(
        winner.artifact.kind as 'rule' | 'skill',
        winner.artifact.slug
      ),
      body: winner.revision.bodyMarkdown,
      sha256,
      applicability: winner.revision.applicability,
    })
  }

  files.sort((a, b) => a.targetPath.localeCompare(b.targetPath))
  return guidanceForRepositoryResultSchema.parse({
    organizationId,
    repositoryId: ctx.repositoryId,
    channel,
    files,
  })
}

export async function proposeUpstream(
  organizationId: string,
  guidanceId: string,
  input: GuidanceProposeUpstreamInput,
  actor: GuidanceActor
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant.error

  const artifact = await repository.retrieveById(organizationId, guidanceId)
  if (
    !artifact ||
    artifact.organizationId !== organizationId ||
    artifact.scopeType === 'system'
  ) {
    return getError('projects/guidance-not-found')
  }
  if (artifact.sourceMode === 'mirrored') {
    return getError('projects/guidance-mirrored-not-publishable')
  }
  const revisions = await repository.revisions(artifact.id)
  const latest = revisions[0]
  if (!latest) return getError('projects/guidance-not-found')

  const repoMeta = input.repository
    ? await repository.findRepositoryMeta(organizationId, input.repository)
    : null
  const repositoryLabel =
    repoMeta?.fullName ||
    repoMeta?.name ||
    repoMeta?.url ||
    input.repository ||
    'local repository'
  const actorLabel =
    actor.operatorName?.trim() || actor.operatorId?.trim() || actor.actorId
  const changeSummary =
    `Proposed from ${repositoryLabel} by ${actorLabel}`.slice(0, 1000)

  const drafted = await repository.draft(
    artifact.id,
    guidanceRevisionInputSchema.parse({
      bodyMarkdown: input.body,
      card: { summary: latest.card.summary, rules: latest.card.rules },
      applicability: latest.applicability,
      enforcement: latest.enforcement,
      changeSummary,
    }),
    actor,
    'api'
  )
  if (!drafted.revision) {
    return getError('projects/guidance-not-found')
  }

  return guidanceProposeUpstreamResultSchema.parse({
    artifact,
    revision: drafted.revision,
  })
}

export async function recordStandardsCheck(
  organizationId: string,
  repositoryId: string,
  input: StandardsCheckInput
) {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error) return tenant.error

  const repo = await repository.findRepositoryMeta(organizationId, repositoryId)
  if (!repo || repo.id !== repositoryId) {
    return getError('projects/repository-not-found')
  }

  const status =
    input.result === 'clean' ? ('passed' as const) : ('failed' as const)
  const summary =
    input.summary ??
    (input.result === 'clean'
      ? 'Shared rules match 876 Projects.'
      : `Standards check found ${input.findings.length} issue(s).`)

  const created = await repository.recordStandardsCheckVerification({
    tenantId: organizationId,
    repositoryId,
    status,
    summary,
    failureCount: input.findings.length,
    metadata: {
      result: input.result,
      findings: input.findings,
      lock: input.lock ?? null,
    },
  })

  return standardsCheckResultSchema.parse({
    id: created.id,
    repositoryId: created.repositoryId,
    result: input.result,
    status,
    findingCount: input.findings.length,
    verifiedAt: created.verifiedAt,
  })
}
