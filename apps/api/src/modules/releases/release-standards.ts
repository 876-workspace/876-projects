import { retrieveLatestStandardsCheck } from './release-intelligence.repository.js'

/**
 * Latest shared-rules (standards) check recorded for a unit's repository.
 */
export async function latestStandardsCheck(
  tenantId: string,
  repositoryId: string | null
): Promise<{ clean: boolean } | null> {
  if (!repositoryId) return null
  const row = await retrieveLatestStandardsCheck(tenantId, repositoryId)
  if (!row) return null
  return { clean: row.status === 'passed' }
}
