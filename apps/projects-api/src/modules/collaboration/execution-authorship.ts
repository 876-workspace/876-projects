import { getError, type ProjectsError } from '../../http/errors.js'

export async function validateExecutionAuthor(
  organizationId: string,
  projectId: string,
  runId: string | null | undefined,
  executionId: string | undefined
): Promise<ProjectsError | null> {
  if (!executionId) return null
  // Delivery also consumes collaboration helpers; resolve its public boundary
  // only when an execution is supplied, avoiding an eager module cycle.
  const delivery = await import('../delivery/index.js')
  const execution = await delivery.retrieveExecution(
    organizationId,
    executionId
  )
  if (execution.error) return execution.error
  if (runId && execution.data.runId !== runId)
    return getError('projects/agent-execution-not-found')
  const run = await delivery.retrieveRun(organizationId, execution.data.runId)
  if (run.error) return run.error
  return run.data.projectId === projectId
    ? null
    : getError('projects/agent-execution-not-found')
}
