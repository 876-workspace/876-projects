import { getError, type ProjectsError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { nowUnixSeconds, toDbUnixSeconds } from '../../platform/timestamps.js'
import {
  serializeDevelopmentLink,
  type DevelopmentLinkRow,
} from '../development-links/index.js'
import * as projects from '../projects/index.js'
import type { ProjectActor } from '../projects/project-activity.js'
import * as tenants from '../tenants/index.js'
import * as repository from './releases.repository.js'
import type {
  CreateReleaseInput,
  ListReleasesQuery,
  UpdateReleaseInput,
} from './releases.schemas.js'
import {
  serializeRelease,
  type SerializedRelease,
} from './releases.serializers.js'

export async function resolveReleaseById(tenantId: string, releaseId: string) {
  return repository.retrieveReleaseById(tenantId, releaseId)
}

export async function create(
  organizationId: string,
  projectId: string,
  input: CreateReleaseInput,
  actor: ProjectActor
): Promise<ServiceResult<SerializedRelease>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }

  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  const existingName = await repository.retrieveReleaseByName(
    tenant.id,
    project.id,
    input.name
  )
  if (existingName)
    return { data: null, error: getError('projects/release-name-taken') }

  const now = toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.createRelease(
    tenant.id,
    project.id,
    input,
    now,
    actor
  )

  return { data: serializeRelease(row), error: null }
}

export async function retrieve(
  organizationId: string,
  projectId: string,
  releaseId: string
): Promise<ServiceResult<SerializedRelease>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }

  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  const row = await repository.retrieveRelease(tenant.id, project.id, releaseId)
  if (!row) return { data: null, error: getError('projects/release-not-found') }

  return { data: serializeRelease(row), error: null }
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
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }

  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  const result = await repository.listReleases(tenant.id, project.id, query)
  return {
    data: {
      items: result.items.map(serializeRelease),
      totalCount: result.totalCount,
      hasMore: result.hasMore,
    },
    error: null,
  }
}

export async function update(
  organizationId: string,
  projectId: string,
  releaseId: string,
  input: UpdateReleaseInput,
  actor: ProjectActor
): Promise<ServiceResult<SerializedRelease>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }

  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  const existing = await repository.retrieveRelease(
    tenant.id,
    project.id,
    releaseId
  )
  if (!existing)
    return { data: null, error: getError('projects/release-not-found') }

  if (input.name && input.name !== existing.name) {
    const existingName = await repository.retrieveReleaseByName(
      tenant.id,
      project.id,
      input.name
    )
    if (existingName)
      return { data: null, error: getError('projects/release-name-taken') }
  }

  const now = toDbUnixSeconds(nowUnixSeconds())
  const row = await repository.updateRelease(
    tenant.id,
    project.id,
    releaseId,
    input,
    existing,
    now,
    actor
  )

  return { data: serializeRelease(row), error: null }
}

export async function remove(
  organizationId: string,
  projectId: string,
  releaseId: string,
  actor: ProjectActor
): Promise<{ error: ProjectsError | null }> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return { error: getError('projects/tenant-not-found') }

  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project) return { error: getError('projects/project-not-found') }

  const existing = await repository.retrieveRelease(
    tenant.id,
    project.id,
    releaseId
  )
  if (!existing) return { error: getError('projects/release-not-found') }

  const now = toDbUnixSeconds(nowUnixSeconds())
  await repository.removeRelease(
    tenant.id,
    project.id,
    releaseId,
    existing.name,
    now,
    actor
  )

  return { error: null }
}

export async function getReleasePage(
  organizationId: string,
  projectId: string,
  releaseId: string
) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }

  const project = await projects.resolveProject(tenant.id, projectId)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }

  const release = await repository.retrieveRelease(
    tenant.id,
    project.id,
    releaseId
  )
  if (!release)
    return { data: null, error: getError('projects/release-not-found') }

  const pageData = await repository.getReleasePageData(
    tenant.id,
    project.id,
    releaseId
  )

  return {
    data: {
      release: serializeRelease(release),
      issues: pageData.issues,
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
