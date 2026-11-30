import { withErrorField, type ServiceResult } from '../../http/result.js'
import { resolveEnabledTenant } from '../delivery/index.js'
import { listProjectClaims, type ClaimLine } from './issue-claim.reads.js'

/**
 * Live claims as one line each, for the Phase 4 context digest. A caller sees
 * only claims on Projects it can read; a Project it cannot read yields none.
 */
export async function listClaims(
  organizationId: string,
  query: { projectId?: string; limit?: number },
  readableProjectIds?: ReadonlySet<string>
): Promise<ServiceResult<{ claims: ClaimLine[] }>> {
  const tenant = await resolveEnabledTenant(organizationId)
  if (tenant.error)
    return {
      data: null,
      error: withErrorField(tenant.error, 'organizationId'),
    }
  let projectIds: string[] | undefined
  if (query.projectId) {
    projectIds =
      !readableProjectIds || readableProjectIds.has(query.projectId)
        ? [query.projectId]
        : []
  } else if (readableProjectIds) projectIds = [...readableProjectIds]
  const claims = await listProjectClaims(
    tenant.data.id,
    projectIds,
    BigInt(Math.floor(Date.now() / 1000)),
    query.limit
  )
  return { data: { claims }, error: null }
}
