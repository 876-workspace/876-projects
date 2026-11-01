import { getError, type ProjectsError } from '../../http/errors.js'
import * as tenants from '../tenants/index.js'

export async function tenantFor(
  organizationId: string
): Promise<
  { tenantId: string; error: null } | { tenantId: null; error: ProjectsError }
> {
  const tenant = await tenants.resolveTenant(organizationId)
  if (!tenant)
    return { tenantId: null, error: getError('projects/tenant-not-found') }
  return { tenantId: tenant.id, error: null }
}
