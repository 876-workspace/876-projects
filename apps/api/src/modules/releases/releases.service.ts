import { Prisma } from '../../db/generated/prisma/client.js'
import { getError, type ProjectsError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import { emitReleasePublishedEvents } from './release-events.js'
import {
  serializeDevelopmentLink,
  type DevelopmentLinkRow,
} from '../development-links/index.js'
import { getLogger } from '../../platform/logger.js'
import { updateDecisionReferences } from '../delivery/index.js'
import { resolveForProject } from '../preferences/index.js'
import * as projects from '../projects/index.js'
import type { ProjectActor } from '../projects/project-activity.js'
import * as tenants from '../tenants/index.js'
import * as changeEntries from './change-entries.repository.js'
import * as deployments from './deployments.repository.js'
import { onReleased } from './release-adoption.js'
import * as intelligence from './release-intelligence.repository.js'
import {
  blockingLabels,
  readiness,
  type Readiness,
} from './release-readiness.js'
import { latestStandardsCheck } from './release-standards.js'
import * as units from './release-units.repository.js'
import {
  canTransitionRelease,
  channelOfVersion,
  isValidReleaseVersion,
  proposeReleaseVersion,
  type ReleaseStatus,
} from './release-versions.js'
import type { ReleaseWrite } from './releases.repository.js'
import * as repository from './releases.repository.js'
import type { ReleaseEvent } from './releases.activity.js'
import type {
  CreateReleaseInput,
  ListReleasesQuery,
  PrepareReleaseInput,
  UpdateReleaseInput,
} from './releases.schemas.js'
import {
  serializeChangeEntry,
  serializeDeployment,
  serializeRelease,
  type ReleaseRow,
  type ReleaseUnitRow,
  type SerializedRelease,
} from './releases.serializers.js'

const log = getLogger('releases')

export const REQUIRE_STANDARDS_CHECK_KEY = 'releases.requireStandardsCheck'

type Scope = {
  tenant: { id: string }
  project: { id: string; name: string; slug: string }
}

export async function resolveReleaseById(tenantId: string, releaseId: string) {
  return repository.retrieveReleaseById(tenantId, releaseId)
}

async function resolveScope(
  organizationId: string,
  projectId: string
): Promise<ServiceResult<Scope>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return { data: { tenant, project }, error: null }
}

async function resolveUnit(
  scope: Scope,
  ref: string
): Promise<ServiceResult<ReleaseUnitRow>> {
  const unit = await units.retrieveUnit(scope.tenant.id, scope.project.id, ref)
  if (!unit)
    return {
      data: null,
      error: getError('projects/release-unit-not-found', {
        params: { unit: ref },
      }),
    }
  return { data: unit, error: null }
}

function versionError(unit: ReleaseUnitRow, version: string): ProjectsError {
  return getError('projects/release-version-invalid', {
    params: { unit: unit.tagPrefix, version },
  })
}

function takenError(unit: ReleaseUnitRow, version: string): ProjectsError {
  return getError('projects/release-version-taken', {
    params: { unit: unit.tagPrefix, version },
  })
}

function immutableError(unit: ReleaseUnitRow, release: ReleaseRow) {
  return getError('projects/release-immutable', {
    params: { unit: unit.tagPrefix, version: release.version },
  })
}

export async function create(
  organizationId: string,
  projectId: string,
  input: CreateReleaseInput,
  actor: ProjectActor
): Promise<ServiceResult<SerializedRelease>> {
  const scope = await resolveScope(organizationId, projectId)
  if (scope.error) return scope
  const unit = await resolveUnit(scope.data, input.unit)
  if (unit.error) return unit

  if (!isValidReleaseVersion(input.version))
    return { data: null, error: versionError(unit.data, input.version) }
  if (await repository.retrieveReleaseByVersion(unit.data.id, input.version))
    return { data: null, error: takenError(unit.data, input.version) }

  const now = toDbUnixSeconds(nowUnixSeconds())
  const name =
    input.name ??
    `${(await units.entityName(scope.data.tenant.id, unit.data.softwareEntityId)) ?? unit.data.tagPrefix} ${input.version}`
  const row = await repository.createRelease(
    scope.data.tenant.id,
    scope.data.project.id,
    {
      releaseUnitId: unit.data.id,
      version: input.version,
      channel: channelOfVersion(input.version),
      name,
      description: input.description ?? null,
      startDate:
        input.startDate != null ? toDbUnixSeconds(input.startDate) : null,
      releaseDate:
        input.releaseDate != null ? toDbUnixSeconds(input.releaseDate) : null,
    },
    now,
    actor,
    { type: 'created', to: name }
  )
  return { data: serializeRelease(row), error: null }
}

/**
 * Proposes the next version from the unit's unreleased change entries, creates
 * the draft and links those entries to it.
 */
export async function prepare(
  organizationId: string,
  projectId: string,
  input: PrepareReleaseInput,
  actor: ProjectActor
): Promise<ServiceResult<SerializedRelease>> {
  const scope = await resolveScope(organizationId, projectId)
  if (scope.error) return scope
  const unit = await resolveUnit(scope.data, input.unit)
  if (unit.error) return unit

  const [history, entries] = await Promise.all([
    repository.listReleasesOfUnit(unit.data.id),
    changeEntries.listUnreleased(scope.data.tenant.id, unit.data.id),
  ])
  const version = proposeReleaseVersion({
    releasedVersions: history
      .filter((release) => release.status === 'released')
      .map((release) => release.version),
    existingVersions: history.map((release) => release.version),
    entries,
    pre: input.pre,
  })
  if (history.some((release) => release.version === version))
    return { data: null, error: takenError(unit.data, version) }

  const now = toDbUnixSeconds(nowUnixSeconds())
  const displayName =
    (await units.entityName(
      scope.data.tenant.id,
      unit.data.softwareEntityId
    )) ?? unit.data.tagPrefix
  const row = await repository.createRelease(
    scope.data.tenant.id,
    scope.data.project.id,
    {
      releaseUnitId: unit.data.id,
      version,
      channel: channelOfVersion(version),
      name: `${displayName} ${version}`,
    },
    now,
    actor,
    {
      type: 'prepared',
      to: version,
      metadata: { entries: entries.length },
    },
    entries.map((entry) => entry.id)
  )
  return { data: serializeRelease(row), error: null }
}

export type ReleaseDetail = SerializedRelease & {
  readiness: Readiness
  changeEntries: ReturnType<typeof serializeChangeEntry>[]
  deployments: ReturnType<typeof serializeDeployment>[]
}

export async function retrieve(
  organizationId: string,
  projectId: string,
  releaseId: string
): Promise<ServiceResult<ReleaseDetail>> {
  const scope = await resolveScope(organizationId, projectId)
  if (scope.error) return scope
  const row = await repository.retrieveRelease(
    scope.data.tenant.id,
    scope.data.project.id,
    releaseId
  )
  if (!row) return { data: null, error: getError('projects/release-not-found') }
  const unit = await units.retrieveUnitById(
    scope.data.tenant.id,
    row.releaseUnitId
  )
  if (!unit)
    return { data: null, error: getError('projects/release-not-found') }
  const [entries, deploymentRows, readinessResult] = await Promise.all([
    changeEntries.listForRelease(scope.data.tenant.id, row.id),
    deployments.listForRelease(scope.data.tenant.id, row.id),
    readiness(organizationId, row, unit),
  ])
  if (readinessResult.error !== null) return readinessResult
  return {
    data: {
      ...serializeRelease(row),
      readiness: readinessResult.data,
      changeEntries: entries.map(serializeChangeEntry),
      deployments: deploymentRows.map(serializeDeployment),
    },
    error: null,
  }
}

export async function list(
  organizationId: string,
  projectId: string,
  query: ListReleasesQuery
): Promise<
  ServiceResult<{
    items: SerializedRelease[]
    totalCount: number
    hasMore: boolean
  }>
> {
  const scope = await resolveScope(organizationId, projectId)
  if (scope.error) return scope
  let releaseUnitId: string | undefined
  if (query.unit) {
    const unit = await resolveUnit(scope.data, query.unit)
    if (unit.error) return unit
    releaseUnitId = unit.data.id
  }
  const result = await repository.listReleases(
    scope.data.tenant.id,
    scope.data.project.id,
    { ...query, releaseUnitId }
  )
  return {
    data: {
      items: result.items.map(serializeRelease),
      totalCount: result.totalCount,
      hasMore: result.hasMore,
    },
    error: null,
  }
}

async function standardsCheckBlocks(
  organizationId: string,
  tenantId: string,
  projectId: string,
  unit: ReleaseUnitRow
): Promise<ServiceResult<boolean>> {
  const settings = await resolveForProject(organizationId, projectId, [
    REQUIRE_STANDARDS_CHECK_KEY,
  ])
  if (settings.error !== null) return settings
  if (settings.data[0]?.value !== true) return { data: false, error: null }
  const check = await latestStandardsCheck(tenantId, unit.repositoryId)
  return { data: !check?.clean, error: null }
}

export async function update(
  organizationId: string,
  projectId: string,
  releaseId: string,
  input: UpdateReleaseInput,
  actor: ProjectActor
): Promise<ServiceResult<SerializedRelease>> {
  const scope = await resolveScope(organizationId, projectId)
  if (scope.error) return scope
  const tenantId = scope.data.tenant.id
  const existing = await repository.retrieveRelease(
    tenantId,
    scope.data.project.id,
    releaseId
  )
  if (!existing)
    return { data: null, error: getError('projects/release-not-found') }
  const unit = await units.retrieveUnitById(tenantId, existing.releaseUnitId)
  if (!unit)
    return { data: null, error: getError('projects/release-not-found') }

  if (input.expectedRevision !== existing.revision)
    return { data: null, error: getError('projects/release-revision-conflict') }

  const { expectedRevision, decisionId, waiverNote, ...fields } = input
  if ((decisionId || waiverNote) && fields.status !== 'released')
    return { data: null, error: getError('projects/invalid-request') }
  const changedKeys = Object.entries(fields)
    .filter(([, value]) => value !== undefined)
    .map(([key]) => key)

  // A released Release only ever changes by being withdrawn.
  if (existing.status === 'released') {
    const withdrawOnly =
      changedKeys.length === 1 && fields.status === 'withdrawn'
    if (!withdrawOnly)
      return { data: null, error: immutableError(unit, existing) }
  }

  const from = existing.status as ReleaseStatus
  const to = fields.status
  const transitioning = to !== undefined && to !== from
  if (transitioning && !canTransitionRelease(from, to)) {
    return {
      data: null,
      error:
        to === 'released'
          ? getError('projects/release-not-candidate', {
              params: {
                unit: unit.tagPrefix,
                version: existing.version,
                status: existing.status,
              },
            })
          : getError('projects/release-transition-invalid', {
              params: {
                unit: unit.tagPrefix,
                version: existing.version,
                status: existing.status,
                to,
              },
            }),
    }
  }

  const data: ReleaseWrite = {}
  const events: ReleaseEvent[] = []

  if (fields.version !== undefined && fields.version !== existing.version) {
    if (!isValidReleaseVersion(fields.version))
      return { data: null, error: versionError(unit, fields.version) }
    const taken = await repository.retrieveReleaseByVersion(
      unit.id,
      fields.version
    )
    if (taken && taken.id !== existing.id)
      return { data: null, error: takenError(unit, fields.version) }
    data.version = fields.version
    data.channel = channelOfVersion(fields.version)
    events.push({ type: 'updated', from: existing.version, to: fields.version })
  }
  if (fields.name !== undefined && fields.name !== existing.name) {
    data.name = fields.name
    events.push({ type: 'updated', from: existing.name, to: fields.name })
  }
  if (fields.description !== undefined) data.description = fields.description
  if (fields.startDate !== undefined)
    data.startDate =
      fields.startDate === null ? null : toDbUnixSeconds(fields.startDate)
  if (fields.releaseDate !== undefined)
    data.releaseDate =
      fields.releaseDate === null ? null : toDbUnixSeconds(fields.releaseDate)
  if (fields.commitSha !== undefined) data.commitSha = fields.commitSha
  if (fields.tag !== undefined) data.tag = fields.tag
  if (fields.buildNumber !== undefined) data.buildNumber = fields.buildNumber
  for (const key of [
    'artifact',
    'billOfMaterials',
    'standardsSnapshot',
    'notes',
  ] as const) {
    const value = fields[key]
    if (value !== undefined)
      data[key] = (value === null ? Prisma.DbNull : value) as never
  }

  const now = toDbUnixSeconds(nowUnixSeconds())
  if (transitioning) {
    if (to === 'released') {
      const commitSha = fields.commitSha ?? existing.commitSha
      const tag = fields.tag ?? existing.tag
      const missing = [!commitSha && 'commitSha', !tag && 'tag'].filter(Boolean)
      if (missing.length > 0)
        return {
          data: null,
          error: getError('projects/release-publish-incomplete', {
            params: {
              unit: unit.tagPrefix,
              version: existing.version,
              missing: missing.join(' and '),
            },
          }),
        }
      const standards = await standardsCheckBlocks(
        organizationId,
        tenantId,
        scope.data.project.id,
        unit
      )
      if (standards.error !== null) return standards
      if (standards.data)
        return {
          data: null,
          error: getError('projects/release-standards-check-required', {
            params: { repository: unit.repositoryId ?? unit.tagPrefix },
          }),
        }
      const current = await readiness(organizationId, existing, unit)
      if (current.error !== null) return current
      const blocked = blockingLabels(current.data)
      if (blocked.length > 0)
        return {
          data: null,
          error: getError('projects/release-not-ready', {
            params: { n: String(blocked.length), labels: blocked.join(', ') },
          }),
        }
      if (decisionId) {
        const found = await intelligence.decisionExists(tenantId, decisionId)
        if (!found)
          return { data: null, error: getError('projects/decision-not-found') }
      }
      data.publishedAt = now
      data.releasedAt = now
    }
    data.status = to
    events.push({
      type: 'status_changed',
      from,
      to,
      metadata: {
        ...(decisionId ? { decisionId } : {}),
        ...(waiverNote ? { waiverNote: waiverNote.slice(0, 2000) } : {}),
      },
    })
  }

  const row = await repository.updateRelease(
    tenantId,
    scope.data.project.id,
    releaseId,
    expectedRevision,
    data,
    now,
    actor,
    events
  )
  if (!row)
    return { data: null, error: getError('projects/release-revision-conflict') }
  if (transitioning && to === 'released') {
    if (decisionId)
      await updateDecisionReferences(
        organizationId,
        decisionId,
        {
          add: [
            { targetType: 'release', targetId: row.id, relation: 'governs' },
          ],
        },
        {
          userId: actor.type === 'user' ? actor.id : null,
          executionId: actor.type === 'agent' ? actor.id : null,
        }
      ).catch((error: unknown) =>
        log.warn(
          { error, releaseId: row.id },
          'release.decision_reference_failed'
        )
      )
    // Opening or updating adoption Issues must never fail the release itself.
    await onReleased(organizationId, row, unit, actor).catch((error: unknown) =>
      log.warn({ error, releaseId: row.id }, 'release.adoption_failed')
    )
    try {
      const releaseEntries =
        (await changeEntries.listForRelease(tenantId, row.id)) ?? []
      await emitReleasePublishedEvents({
        organizationId,
        tenantId,
        projectId: row.projectId,
        release: row,
        unit,
        hasBreakingChanges: releaseEntries.some((entry) => entry.breaking),
        time: fromDbUnixSeconds(row.releasedAt ?? now),
      })
    } catch (error: unknown) {
      log.warn({ error, releaseId: row.id }, 'release.webhook_emit_failed')
    }
  }
  return { data: serializeRelease(row), error: null }
}

export async function remove(
  organizationId: string,
  projectId: string,
  releaseId: string,
  expectedRevision: number,
  actor: ProjectActor
): Promise<{ error: ProjectsError | null }> {
  const scope = await resolveScope(organizationId, projectId)
  if (scope.error) return { error: scope.error }
  const existing = await repository.retrieveRelease(
    scope.data.tenant.id,
    scope.data.project.id,
    releaseId
  )
  if (!existing) return { error: getError('projects/release-not-found') }
  if (existing.status === 'released') {
    const unit = await units.retrieveUnitById(
      scope.data.tenant.id,
      existing.releaseUnitId
    )
    return {
      error: getError('projects/release-immutable', {
        params: {
          unit: unit?.tagPrefix ?? existing.releaseUnitId,
          version: existing.version,
        },
      }),
    }
  }
  if (expectedRevision !== existing.revision)
    return { error: getError('projects/release-revision-conflict') }

  const now = toDbUnixSeconds(nowUnixSeconds())
  const removed = await repository.removeRelease(
    scope.data.tenant.id,
    scope.data.project.id,
    releaseId,
    expectedRevision,
    existing.name,
    now,
    actor
  )
  if (!removed) return { error: getError('projects/release-revision-conflict') }
  return { error: null }
}

export async function getReleasePage(
  organizationId: string,
  projectId: string,
  releaseId: string
) {
  const scope = await resolveScope(organizationId, projectId)
  if (scope.error) return scope
  const tenantId = scope.data.tenant.id
  const release = await repository.retrieveRelease(
    tenantId,
    scope.data.project.id,
    releaseId
  )
  if (!release)
    return { data: null, error: getError('projects/release-not-found') }

  const [pageData, entries, deploymentRows] = await Promise.all([
    repository.getReleasePageData(tenantId, scope.data.project.id, releaseId),
    changeEntries.listForRelease(tenantId, releaseId),
    deployments.listForRelease(tenantId, releaseId),
  ])

  return {
    data: {
      release: serializeRelease(release),
      changeEntries: entries.map(serializeChangeEntry),
      deploymentRecords: deploymentRows.map(serializeDeployment),
      issues: pageData.issues,
      regressions: pageData.regressions,
      pullRequests: (
        pageData.pullRequestRows as unknown as DevelopmentLinkRow[]
      ).map(serializeDevelopmentLink),
      deployments: (
        pageData.deploymentRows as unknown as DevelopmentLinkRow[]
      ).map(serializeDevelopmentLink),
    },
    error: null,
  }
}

export async function listOpenRegressionsForUnit(
  tenantId: string,
  releaseUnitId: string,
  limit?: number
) {
  return repository.listOpenRegressionsForUnit(tenantId, releaseUnitId, limit)
}
