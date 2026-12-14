import { getError, type ProjectsError } from '../../http/errors.js'
import * as tenants from '../tenants/index.js'
import * as repository from './goal-list.repository.js'
import {
  serializeGoal,
  type SerializedGoal,
} from './work-structure.serializers.js'

export type ServiceResult<T> =
  { data: T; error: null } | { data: null; error: ProjectsError }

export async function listOrganizationGoals(
  organizationId: string,
  status?: 'open' | 'completed' | 'canceled',
  ownership?: { teamId?: string; ownerUserId?: string }
): Promise<ServiceResult<SerializedGoal[]>> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { data: null, error: getError('projects/tenant-not-found') }

  const rows = await repository.listOrganizationGoals(tenant.id, status, ownership)
  return { data: rows.map(serializeGoal), error: null }
}
