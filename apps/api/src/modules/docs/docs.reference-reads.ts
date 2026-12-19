import type {
  DocsEntityReference,
  DocsErrorReferenceDetail,
  DocsErrorReferenceList,
} from '@876/projects/contracts'
import { getError, type ProjectsError } from '../../http/errors.js'
import * as projects from '../projects/index.js'
import type { KnowledgeActor } from '../software/project-access.js'
import * as tenants from '../tenants/index.js'
import { errorReference, loadContractItems } from './docs.contract-coverage.js'
import { retrieveDetail } from './docs.reads.js'
import type { DocsReadScope } from './docs.reads.tiers.js'

type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

/** Who reads, passed through to the page read so its tiers and visibility apply. */
export type ReferenceReadOptions = {
  actor?: KnowledgeActor
  verifiedUserId?: string | null
  scope?: DocsReadScope | (() => Promise<DocsReadScope>)
}

async function resolveProjectScope(organizationId: string, projectRef: string) {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }
  const project = await projects.resolveProject(tenant.id, projectRef)
  if (!project)
    return { data: null, error: getError('projects/project-not-found') }
  return { data: { tenantId: tenant.id, projectId: project.id }, error: null }
}

/**
 * One contract by entity key (Phase 13): its coverage entry, the page bound
 * to it when the reader can see that page, and for an error code its
 * reference entry. Nothing else of the reference is loaded into the answer.
 */
export async function retrieveEntityReference(
  organizationId: string,
  projectRef: string,
  entityKey: string,
  options: ReferenceReadOptions = {}
): Promise<ServiceResult<DocsEntityReference>> {
  const scope = await resolveProjectScope(organizationId, projectRef)
  if (!scope.data) return scope
  const items = await loadContractItems(
    scope.data.tenantId,
    scope.data.projectId
  )
  const item = items.find((candidate) => candidate.entityKey === entityKey)
  if (!item)
    return { data: null, error: getError('projects/software-entity-not-found') }
  const page = item.pageKey
    ? await retrieveDetail(organizationId, projectRef, item.pageKey, options)
    : null
  const error =
    item.kind === 'error'
      ? ((
          await errorReference(scope.data.tenantId, scope.data.projectId, items)
        ).find((entry) => entry.code === item.name) ?? null)
      : null
  return {
    data: {
      object: 'projects.docs-entity-reference',
      entityKey: item.entityKey,
      name: item.name,
      kind: item.kind,
      publication: item.publication,
      resource: item.resource,
      state: item.state,
      pageKey: page?.data ? item.pageKey : null,
      page: page?.data ?? null,
      error,
    },
    error: null,
  }
}

/** Every error code of a project with its links (D11). */
export async function listErrorReference(
  organizationId: string,
  projectRef: string
): Promise<ServiceResult<DocsErrorReferenceList>> {
  const scope = await resolveProjectScope(organizationId, projectRef)
  if (!scope.data) return scope
  return {
    data: {
      object: 'list',
      data: await errorReference(scope.data.tenantId, scope.data.projectId),
    },
    error: null,
  }
}

/** One error code with the endpoints and SDK methods that raise it. */
export async function retrieveErrorReference(
  organizationId: string,
  projectRef: string,
  code: string
): Promise<ServiceResult<DocsErrorReferenceDetail>> {
  const scope = await resolveProjectScope(organizationId, projectRef)
  if (!scope.data) return scope
  const entry = (
    await errorReference(scope.data.tenantId, scope.data.projectId)
  ).find((candidate) => candidate.code === code)
  if (!entry)
    return { data: null, error: getError('projects/software-entity-not-found') }
  return {
    data: { object: 'projects.docs-error-reference', ...entry },
    error: null,
  }
}
