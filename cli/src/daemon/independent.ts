/**
 * `--independent`: the launch is a top-level orchestrator. The session that
 * launched it is recorded for information and is never its parent.
 */
export function independentLaunchError(launch: {
  parent?: string
  role?: string
  brief?: string
  issue?: string
}): string | null {
  // TODO(guidance): refusals for options that cannot go with --independent.
  if (launch.parent) return '--independent cannot be combined with --parent.'
  if (launch.role && launch.role !== 'orchestrator')
    return '--independent launches an orchestrator; remove --role or pass --role orchestrator.'
  // Its own work gives it its own Run, so finalizing the launcher's cannot touch it.
  if (!launch.brief && !launch.issue)
    return '--independent needs --brief <id> or --issue <key>.'
  return null
}

/**
 * Who reads a delegation's own record: its parent, else whoever launched it,
 * else, for an independent launch no session asked for, the launch itself.
 */
export function delegationReader(
  execution: {
    parentExecutionId: string | null
    launchedByExecutionId?: string | null
    sourceRef?: string | null
  },
  executionId: string
): string | null {
  return (
    execution.parentExecutionId ??
    execution.launchedByExecutionId ??
    (execution.sourceRef?.startsWith('delegation:independent:')
      ? executionId
      : null)
  )
}

/** Said once when an orchestrator is launched under the calling session. */
export function nestedOrchestratorNotice(parentExecutionId: string): string {
  // TODO(guidance): notice that an orchestrator launch stays nested.
  return `This orchestrator is nested under ${parentExecutionId}. Pass --independent to launch it at the top level.`
}
