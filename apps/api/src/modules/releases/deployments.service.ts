import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { getLogger } from '../../platform/logger.js'
import {
  fromDbUnixSeconds,
  nowUnixSeconds,
  toDbUnixSeconds,
} from '../../platform/timestamps.js'
import * as projects from '../projects/index.js'
import type { ProjectActor } from '../projects/project-activity.js'
import * as tenants from '../tenants/index.js'
import * as repository from './deployments.repository.js'
import { moveIssuesOnProduction } from './release-adoption.js'
import { emitDeploymentStatusEvent } from './release-events.js'
import {
  activeFreeze,
  freezeErrorParams,
  freezeWarning,
} from './release-freeze.js'
import * as units from './release-units.repository.js'
import * as releases from './releases.repository.js'
import { visibleProjectIds } from '../initiatives/index.js'
import { canTransitionRelease } from './release-versions.js'
import type {
  RecordDeploymentInput,
  RollbackInput,
  UpdateDeploymentInput,
} from './releases.schemas.js'
import {
  serializeDeployment,
  type SerializedDeployment,
} from './releases.serializers.js'

export type RecordedDeployment = SerializedDeployment & {
  /** Set when a `warn` freeze covers this production deployment. */
  warning?: string
}

const log = getLogger('deployments')

export async function record(
  organizationId: string,
  projectId: string,
  input: RecordDeploymentInput,
  actor: ProjectActor,
  canPromote = true
): Promise<ServiceResult<RecordedDeployment>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const release = await releases.retrieveRelease(
    tenant.id,
    project.id,
    input.releaseId
  )
  if (!release)
    return { data: null, error: getError('projects/release-not-found') }

  if (input.environment === 'production' && release.status !== 'released') {
    const unit = await units.retrieveUnitById(tenant.id, release.releaseUnitId)
    return {
      data: null,
      error: getError('projects/deployment-not-released', {
        params: {
          unit: unit?.tagPrefix ?? release.releaseUnitId,
          version: release.version,
          status: release.status,
        },
      }),
    }
  }

  let warning: string | undefined
  let overridden = false
  if (input.environment === 'production') {
    const active = await activeFreeze(organizationId, project.id)
    if (active.error !== null) return active
    const freeze = active.data
    if (freeze?.mode === 'warn') warning = freezeWarning(freeze, project.name)
    if (freeze?.mode === 'block') {
      if (!input.overrideReason || !canPromote)
        return {
          data: null,
          error: getError('projects/deploy-freeze', {
            params: freezeErrorParams(freeze, project.name),
          }),
        }
      overridden = true
    }
  }

  const now = toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.createDeployment(
    tenant.id,
    release,
    input,
    now,
    input.startedAt !== undefined ? toDbUnixSeconds(input.startedAt) : now,
    input.finishedAt != null ? toDbUnixSeconds(input.finishedAt) : null,
    actor,
    actor.type === 'agent' ? actor.id : null,
    overridden ? input.overrideReason : undefined
  )
  if (input.environment === 'production' && input.status === 'succeeded')
    await moveIssuesOnProduction(organizationId, release, actor).catch(() => [])
  return {
    data: { ...serializeDeployment(row), ...(warning ? { warning } : {}) },
    error: null,
  }
}

export type CurrentVersion = {
  version: string
  releaseId: string
  deployment: SerializedDeployment
}

/** The version running in an environment: the latest succeeded Deployment of the unit. */
export async function currentVersion(
  organizationId: string,
  projectId: string,
  unitRef: string,
  environment: string,
  edition?: string
): Promise<ServiceResult<CurrentVersion | null>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const unit = await units.retrieveUnit(tenant.id, project.id, unitRef)
  if (!unit)
    return {
      data: null,
      error: getError('projects/release-unit-not-found', {
        params: { unit: unitRef },
      }),
    }
  const row = await repository.latestSucceeded(
    tenant.id,
    unit.id,
    environment,
    edition
  )
  if (!row) return { data: null, error: null }
  const { release, ...deployment } = row
  return {
    data: {
      version: release.version,
      releaseId: release.id,
      deployment: serializeDeployment(deployment as never),
    },
    error: null,
  }
}

export async function update(
  organizationId: string,
  projectId: string,
  deploymentId: string,
  input: UpdateDeploymentInput,
  actor: ProjectActor,
  canPromote: boolean
): Promise<ServiceResult<SerializedDeployment>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const existing = await repository.retrieveDeployment(tenant.id, deploymentId)
  if (!existing || existing.release.projectId !== project.id)
    return { data: null, error: getError('projects/deployment-not-found') }
  if (existing.environment === 'production' && !canPromote)
    return { data: null, error: getError('projects/forbidden') }

  const { finishedAt, ...rest } = input
  const now = toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.updateDeployment(
    tenant.id,
    existing,
    existing.release,
    {
      ...rest,
      ...(finishedAt !== undefined
        ? {
            finishedAt:
              finishedAt === null ? null : toDbUnixSeconds(finishedAt),
          }
        : {}),
    },
    now,
    actor
  )
  if (row.environment === 'production' && row.status === 'succeeded') {
    const release = await releases.retrieveReleaseById(tenant.id, row.releaseId)
    if (release)
      await moveIssuesOnProduction(organizationId, release, actor).catch(
        () => []
      )
  }
  const unit = await units.retrieveUnitById(
    tenant.id,
    existing.release.releaseUnitId
  )
  await emitDeploymentStatusEvent({
    organizationId,
    tenantId: tenant.id,
    projectId: project.id,
    deployment: row,
    release: existing.release,
    unit,
    previousStatus: existing.status,
    time: fromDbUnixSeconds(now),
  }).catch((error: unknown) =>
    log.warn({ error, deploymentId: row.id }, 'deployment.webhook_emit_failed')
  )
  return { data: serializeDeployment(row), error: null }
}

export type RollbackResult = {
  deployment: SerializedDeployment
  fromVersion: string
  toVersion: string
  rolledBackDeploymentId: string
  withdrawn: boolean
}

/**
 * Starts a Deployment of an earlier released version and marks the current one
 * rolled back. The CLI completes the new Deployment; nothing is rebuilt.
 */
export async function rollback(
  organizationId: string,
  projectId: string,
  unitRef: string,
  input: RollbackInput,
  actor: ProjectActor
): Promise<ServiceResult<RollbackResult>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  const unit = await units.retrieveUnit(tenant.id, project.id, unitRef)
  if (!unit)
    return {
      data: null,
      error: getError('projects/release-unit-not-found', {
        params: { unit: unitRef },
      }),
    }
  const missing = {
    data: null,
    error: getError('projects/rollback-target-missing', {
      params: { unit: unit.tagPrefix, environment: input.environment },
    }),
  }

  const current = await repository.latestSucceeded(
    tenant.id,
    unit.id,
    input.environment
  )
  if (!current) return missing
  const currentRelease = await releases.retrieveReleaseById(
    tenant.id,
    current.releaseId
  )
  if (!currentRelease) return missing

  let target = null
  if (input.toVersion) {
    const candidate = await releases.retrieveReleaseByVersion(
      unit.id,
      input.toVersion
    )
    if (
      candidate &&
      candidate.status === 'released' &&
      candidate.id !== currentRelease.id
    )
      target = candidate
  } else {
    const history = await repository.listSucceededForUnit(
      tenant.id,
      unit.id,
      input.environment,
      current.edition
    )
    const previous = history.find(
      (row) =>
        row.releaseId !== currentRelease.id && row.release.status === 'released'
    )
    if (previous)
      target = await releases.retrieveReleaseById(tenant.id, previous.releaseId)
  }
  if (!target) return missing

  const now = toDbUnixSeconds(nowUnixSeconds())
  const started = await repository.createDeployment(
    tenant.id,
    target,
    {
      releaseId: target.id,
      environment: input.environment,
      edition: current.edition as RecordDeploymentInput['edition'],
      provider: current.provider as RecordDeploymentInput['provider'],
      status: 'started',
      replacesDeploymentId: current.id,
    },
    now,
    now,
    null,
    actor,
    actor.type === 'agent' ? actor.id : null
  )
  const rolledBack = await repository.updateDeployment(
    tenant.id,
    { ...current, replacesDeploymentId: null },
    currentRelease,
    { status: 'rolled-back', finishedAt: now },
    now,
    actor,
    input.reason
  )
  await emitDeploymentStatusEvent({
    organizationId,
    tenantId: tenant.id,
    projectId: project.id,
    deployment: rolledBack,
    release: currentRelease,
    unit,
    previousStatus: current.status,
    time: fromDbUnixSeconds(now),
  }).catch((error: unknown) =>
    log.warn(
      { error, deploymentId: rolledBack.id },
      'deployment.webhook_emit_failed'
    )
  )

  let withdrawn = false
  if (
    input.withdraw &&
    canTransitionRelease(currentRelease.status as never, 'withdrawn')
  ) {
    withdrawn =
      (await releases.updateRelease(
        tenant.id,
        project.id,
        currentRelease.id,
        currentRelease.revision,
        { status: 'withdrawn' },
        now,
        actor,
        [
          {
            type: 'status_changed',
            from: currentRelease.status,
            to: 'withdrawn',
            metadata: { reason: input.reason.slice(0, 500) },
          },
        ]
      )) !== null
  }
  return {
    data: {
      deployment: serializeDeployment(started),
      fromVersion: currentRelease.version,
      toVersion: target.version,
      rolledBackDeploymentId: current.id,
      withdrawn,
    },
    error: null,
  }
}

/** The organization's "What's deployed": latest succeeded deployment per unit, environment and edition. */
export async function currentForOrganization(
  organizationId: string,
  filter: { environment?: string; edition?: string },
  scope?: import('../software/project-access.js').AccessibleProjectScope | null
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const rows = await repository.listCurrentForTenant(tenant.id, filter)
  const visible = new Set(
    await visibleProjectIds(
      tenant.id,
      [...new Set(rows.map((row) => row.release.projectId))],
      scope
    )
  )
  return {
    data: {
      items: rows
        .filter((row) => visible.has(row.release.projectId))
        .map((row) => ({
          projectId: row.release.projectId,
          releaseUnitId: row.release.releaseUnitId,
          unit: row.release.releaseUnit.tagPrefix,
          packageName: row.release.releaseUnit.packageName,
          version: row.release.version,
          releaseId: row.release.id,
          deployment: serializeDeployment(row),
        })),
    },
    error: null,
  }
}
