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

  const read = async (ids: readonly string[]) => {
    const results = await Promise.all(
      ids.map((id) =>
        retrieve(orgId, id).catch(() => ({ data: null, error: null }))
      )
    )
    return results.flatMap((result) =>
      result.data && !result.error ? [result.data] : []
    )
  }

  const executions = await read(executionIds)
  const map: Record<string, ActivityAgentIdentity> = {}
  for (const execution of executions)
    map[execution.id] = executionToActivityAgent(execution)

  // A delegated agent was launched by its parent.
  const parentIds = [
    ...new Set(
      executions.flatMap((execution) =>
        execution.parentExecutionId ? [execution.parentExecutionId] : []
      )
    ),
  ]
  const parents = await read(parentIds.filter((id) => !map[id]))
  const labels = new Map(
    parents.map((parent) => [parent.id, executionToActivityAgent(parent).label])
  )
  for (const execution of executions) {
    const parentId = execution.parentExecutionId
    if (!parentId) continue
    const label = map[parentId]?.label ?? labels.get(parentId)
    if (label) map[execution.id] = { ...map[execution.id]!, launchedBy: label }
  }
  return map
}
