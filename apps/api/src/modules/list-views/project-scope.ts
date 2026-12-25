import { getError } from '../../http/errors.js'
import type { ServiceResult } from '../../http/result.js'
import { getRequestProjectAccessScope } from '../software/project-access.js'
import { scopeIdSchema, type ListRequest } from './resource-list.js'

/** The scope of a list that one Project can hold. */
export type ProjectScopeQuery = { project?: string }
export const PROJECT_SCOPE = { project: scopeIdSchema }

/** The Projects the caller may read, or null when they may read every one. */
export function readableProjects({ res }: ListRequest): string[] | null {
  const access = getRequestProjectAccessScope(res)
  return access && !access.unrestricted ? [...access.readableIds] : null
}

type ProjectMatch = { projectId?: string | { in: string[] } }

/**
 * The `projectId` condition of a list: the named Project, or else every
 * Project the caller may read. With `required`, a list that belongs to one
 * Project refuses a request that names none.
 */
export async function projectMatch(
  request: ListRequest,
  { project: ref }: ProjectScopeQuery,
  { required = false } = {}
): Promise<ServiceResult<ProjectMatch>> {
  const limited = readableProjects(request)
  if (!ref && !required)
    return {
      data: limited ? { projectId: { in: limited } } : {},
      error: null,
    }
  // Read when a request asks for it: Projects reach back into the lists.
  const { resolveProject } = await import('../projects/index.js')
  const project = ref ? await resolveProject(request.tenantId, ref) : null
  return project && (!limited || limited.includes(project.id))
    ? { data: { projectId: project.id }, error: null }
    : { data: null, error: getError('projects/project-not-found') }
}
