import { createHash } from 'node:crypto'
import {
  getError,
  isProjectsError,
  type ProjectsError,
} from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import {
  createGitHubIssueProvider,
  GitHubProviderError,
} from '../../providers/github/github-issues.js'
import { isConnectionActive } from '../../providers/github/connection-state.js'
import * as tenants from '../tenants/index.js'
import * as issues from '../issues/index.js'
import * as delivery from '../delivery/index.js'
import * as repository from './external-work-items.repository.js'
export const hashBody = (body: string) =>
  createHash('sha256').update(body).digest('hex')

export async function result<T>(
  operation: () => Promise<T | ProjectsError>
): Promise<ServiceResult<T>> {
  try {
    const value = await operation()
    return isProjectsError(value)
      ? { data: null, error: value }
      : { data: value, error: null }
  } catch (error) {
    if (error instanceof GitHubProviderError)
      return { data: null, error: getError(error.code) }
    throw error
  }
}
export async function resolve(organizationId: string, issueRef: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant) return getError('projects/tenant-not-found')
  const found = await issues.retrieve(organizationId, issueRef)
  if (found.error) return found.error
  if (!found.data.projectId) return getError('projects/issue-project-required')
  return {
    tenantId: tenant.id,
    issue: { ...found.data, projectId: found.data.projectId },
  }
}
export async function associations(organizationId: string, projectId: string) {
  const links = await delivery.listProjectRepositories(
    organizationId,
    projectId
  )
  if (links.error) return links.error
  return links.data
}
/** Writes need an active installation and repository; reads of retained history stay possible. */
export async function connectedProvider(
  tenantId: string,
  repositoryId: string,
  access: 'read' | 'write' = 'write'
) {
  const connection = await repository.getConnection(tenantId, repositoryId)
  if (!connection) return getError('projects/github-repository-not-connected')
  if (access === 'write' && !isConnectionActive(connection))
    return getError('projects/github-integration-removed')
  return createGitHubIssueProvider(connection)
}

export async function selectRepository(
  organizationId: string,
  projectId: string,
  primaryRepositoryId: string | null,
  selected?: string
) {
  const associated = await associations(organizationId, projectId)
  if (isProjectsError(associated)) return associated
  const repositoryId =
    selected ??
    primaryRepositoryId ??
    (associated.length === 1 ? associated[0].repositoryId : null)
  if (!repositoryId)
    return getError('projects/github-repository-selection-required')
  if (!associated.some((link) => link.repositoryId === repositoryId))
    return getError('projects/github-repository-unauthorized')
  return repositoryId
}
