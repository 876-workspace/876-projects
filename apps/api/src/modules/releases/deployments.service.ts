import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import * as projects from '../projects/index.js'
import type { ProjectActor } from '../projects/project-activity.js'
import * as tenants from '../tenants/index.js'
import * as repository from './deployments.repository.js'
import * as units from './release-units.repository.js'
import * as releases from './releases.repository.js'
import type { RecordDeploymentInput } from './releases.schemas.js'
import {
  serializeDeployment,
  type SerializedDeployment,
} from './releases.serializers.js'

export async function record(
  organizationId: string,
  projectId: string,
  input: RecordDeploymentInput,
  actor: ProjectActor
): Promise<ServiceResult<SerializedDeployment>> {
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

  const now = toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.createDeployment(
    tenant.id,
    release,
    input,
    now,
    input.startedAt !== undefined ? toDbUnixSeconds(input.startedAt) : now,
    input.finishedAt != null ? toDbUnixSeconds(input.finishedAt) : null,
    actor,
    actor.type === 'agent' ? actor.id : null
  )
  return { data: serializeDeployment(row), error: null }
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
