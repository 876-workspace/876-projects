import type { HarnessId } from './harness.js'
import type { LaunchRequest } from './launch.js'
import { buildDelegatedHarnessCommand } from './harnesses/command.js'

export type DelegationSpec = {
  taskId: string
  briefId: string
  harness: HarnessId
  model?: string
  effort?: string
  role?: string
  capabilities?: string[]
  cwd?: string
  timeoutMs?: number
  access: 'standard' | 'trusted'
}

export function buildWorkerAssignmentPrompt({
  task,
  brief,
  issue,
}: {
  task: string
  brief: string
  issue: string
}): string {
  return `Work on task ${task}. Read brief ${brief} with brief_context and issue ${issue} with issue_get (including comments).`
}

/** Convert a validated assignment into the same launch request used by agent run. */
export function buildDelegatedLaunchRequest(
  spec: DelegationSpec,
  assignment: { runId: string; parentExecutionId: string; issueId: string }
): LaunchRequest {
  const prompt = buildWorkerAssignmentPrompt({
    task: spec.taskId,
    brief: spec.briefId,
    issue: assignment.issueId,
  })
  return {
    harnessId: spec.harness,
    command: buildDelegatedHarnessCommand(spec, prompt),
    cwd: spec.cwd,
    timeoutMs: spec.timeoutMs,
    delegation: spec,
    tracked: {
      ...assignment,
      taskId: spec.taskId,
      briefId: spec.briefId,
      role: spec.role,
      capabilities: spec.capabilities,
    },
  }
}
