import {
  docsContractsResultSchema,
  type DocsContractsInput,
  type DocsContractsResult,
} from '@876/projects/contracts'
import { getError, type ProjectsError } from '../../http/errors.js'
import * as delivery from '../delivery/index.js'
import * as projects from '../projects/index.js'
import * as software from '../software/index.js'
import * as tenants from '../tenants/index.js'

type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

/**
 * Stores one discovery run (D05, D06): the contracts adapters found in a
 * linked repository at a commit. A run over some containers only removes
 * contracts from those containers.
 */
export async function upsertContracts(
  organizationId: string,
  projectRef: string,
  input: DocsContractsInput
): Promise<ServiceResult<DocsContractsResult>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  if (!(await software.softwareModuleEnabled(tenant.id)))
    return { data: null, error: getError('projects/software-disabled') }
  const linked = await delivery.listProjectRepositories(
    organizationId,
    project.id
  )
  if (linked.error) return { data: null, error: linked.error }
  const repositoryIds = [
    ...new Set(linked.data.map((item) => item.repositoryId)),
  ]
  const repositoryId =
    input.repositoryId ??
    (repositoryIds.length === 1 ? repositoryIds[0] : undefined)
  if (!repositoryId)
    return {
      data: null,
      error: getError('projects/project-repository-not-found', {
        message:
          repositoryIds.length === 0
            ? 'Link a repository to this project before storing discovered contracts.'
            : 'This project links more than one repository; pass repositoryId.',
      }),
    }
  if (!repositoryIds.includes(repositoryId))
    return {
      data: null,
      error: getError('projects/project-repository-not-found'),
    }
  const outcome = await software.upsertContractEntities(
    tenant.id,
    project.id,
    repositoryId,
    input.commit,
    input.entities,
    input.containers ? { scopeContainers: input.containers } : {}
  )
  return {
    data: docsContractsResultSchema.parse({
      object: 'projects.docs-contracts',
      repositoryId,
      ...outcome,
    }),
    error: null,
  }
}
