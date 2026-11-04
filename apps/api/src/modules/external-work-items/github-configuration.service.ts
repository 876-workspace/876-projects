import type {
  GitHubConfigInput,
  GitHubRepositoryInput,
} from '@876/projects/external-work-items'
import { getError, isProjectsError } from '../../http/errors.js'
import {
  createGitHubIssueProvider,
  inspectGitHubInstallation,
} from '../../providers/github/github-issues.js'
import * as tenants from '../tenants/index.js'
import * as projects from '../projects/index.js'
import * as delivery from '../delivery/index.js'
import * as repository from './external-work-items.repository.js'
import { serializeConfig } from './external-work-items.serializers.js'
import { result, associations } from './external-work-items.context.js'
export function getConfig(organizationId: string, projectId: string) {
  return result(async () => {
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return getError('projects/tenant-not-found')
    const project = await projects.resolveProject(tenant.id, projectId)
    if (!project) return getError('projects/project-not-found')
    return serializeConfig(
      project.id,
      await repository.getConfig(tenant.id, project.id)
    )
  })
}
export function saveConfig(
  organizationId: string,
  projectId: string,
  input: GitHubConfigInput,
  actorUserId?: string
) {
  return result(async () => {
    const resolved = await getConfig(organizationId, projectId)
    if (resolved.error) return resolved.error
    const projectRepositories = await associations(organizationId, projectId)
    if (isProjectsError(projectRepositories)) return projectRepositories
    if (
      input.primaryRepositoryId &&
      !projectRepositories.some(
        (link) => link.repositoryId === input.primaryRepositoryId
      )
    )
      return getError('projects/github-repository-unauthorized')
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return getError('projects/tenant-not-found')
    if (input.syncPolicies) {
      for (const [repoId, entry] of Object.entries(input.syncPolicies)) {
        const policy = typeof entry === 'string' ? entry : entry.policy
        const acknowledged =
          typeof entry === 'object' && entry !== null
            ? Boolean(entry.acknowledgedPublicTwoWay)
            : false
        if (policy === 'two-way') {
          const connection = await repository.getConnection(tenant.id, repoId)
          if (connection?.isPrivate !== true && !acknowledged) {
            return getError(
              'projects/github-public-repo-acknowledgement-required'
            )
          }
        }
      }
    }
    return serializeConfig(
      resolved.data.projectId,
      await repository.saveConfig(
        tenant.id,
        resolved.data.projectId,
        input,
        actorUserId ?? input.actorUserId
      )
    )
  })
}
export function registerInstallation(
  organizationId: string,
  installationId: string
) {
  return result(async () => {
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return getError('projects/tenant-not-found')
    const account = await inspectGitHubInstallation(installationId)
    const row = await repository.registerInstallation(
      tenant.id,
      installationId,
      account
    )
    if (isProjectsError(row)) return row
    return {
      object: 'github-workspace-installation' as const,
      installationId: row.installationId,
      accountLogin: row.accountLogin,
    }
  })
}
export function connectRepository(
  organizationId: string,
  repositoryId: string,
  input: GitHubRepositoryInput
) {
  return result(async () => {
    const tenant = await tenants.resolveTenant(organizationId)
    if (!tenant) return getError('projects/tenant-not-found')
    const record = await delivery.retrieveRepository(
      organizationId,
      repositoryId
    )
    if (record.error) return record.error
    if (!(await repository.getInstallation(tenant.id, input.installationId)))
      return getError('projects/github-installation-missing')
    const provider = await createGitHubIssueProvider(input)
    const connection = await repository.saveConnection(
      tenant.id,
      repositoryId,
      input.installationId,
      provider.repository.id,
      provider.repository.name
    )
    if (isProjectsError(connection)) return connection
    return {
      object: 'github-repository-connection' as const,
      repositoryId,
      installationId: connection.installationId,
      githubRepositoryId: connection.githubRepositoryId,
      fullName: connection.fullName,
    }
  })
}
