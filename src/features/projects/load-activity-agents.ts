import { projects } from '@/lib/clients/projects'
import {
  executionToActivityAgent,
  type ActivityAgentIdentity,
} from './activity-agent.js'

/**
 * Resolves agent execution attribution (display label and brand icon key) for
 * any `agex_` execution IDs referenced by activity history items.
 */
export async function loadActivityAgentMap(
  orgId: string,
  candidateIds: readonly (string | null | undefined)[]
): Promise<Record<string, ActivityAgentIdentity>> {
  const executionIds = [
    ...new Set(
      candidateIds.filter((id): id is string =>
        Boolean(id?.startsWith('agex_'))
      )
    ),
  ]
  if (executionIds.length === 0) return {}
  const retrieve = projects.delivery?.executions?.retrieve
  if (!retrieve) return {}

  const results = await Promise.all(
    executionIds.map((id) =>
      retrieve(orgId, id).catch(() => ({ data: null, error: null }))
    )
  )

  const map: Record<string, ActivityAgentIdentity> = {}
  for (let index = 0; index < executionIds.length; index += 1) {
    const result = results[index]
    if (!result?.data || result.error) continue
    map[executionIds[index]!] = executionToActivityAgent(result.data)
  }
  return map
}
