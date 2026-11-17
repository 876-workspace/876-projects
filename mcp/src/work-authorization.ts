import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config.js'
import {
  checkAuthorizationGate,
  type GateRequirement,
} from './work-structure-gates.js'
import { resolveWorkSession } from './work-session.js'
import { toolError, type ToolResult } from './format.js'
import { validateSemanticTasks } from '@876/projects/contracts'
import { runTasksCreateSchema } from './schemas.js'

const REQUIREMENTS: Record<string, GateRequirement> = {
  'verification.create': { verify: true },
  'verification.update': { verify: true },
  github_merge: { merge: true },
}

/** Every production tool invocation resolves durable permission before writes. */
export async function authorizeWorkMutation(
  client: ProjectsOperatorClient,
  config: Config,
  tool: string,
  input: unknown
): Promise<ToolResult | null> {
  if (tool === 'run_task.create' && input && typeof input === 'object') {
    const taskInput = runTasksCreateSchema.safeParse(input)
    const taskList = taskInput.success ? [taskInput.data] : []
    if (taskList.length) {
      const violations = validateSemanticTasks(taskList)
      if (violations.length)
        return toolError({
          code: 'projects/task-structural-wrapper',
          message: violations.map((lint) => lint.message).join('\n'),
        })
    }
  }
  let requirement = REQUIREMENTS[tool]
  if (
    (tool === 'run_step.create' || tool === 'run_step.update') &&
    input &&
    typeof input === 'object'
  ) {
    const args = input as Record<string, unknown>
    if (args.kind === 'verify') requirement = { verify: true }
    if (args.kind === 'integrate') requirement = { action: 'integrate' }
  }
  if (!requirement) return null
  if (!input || typeof input !== 'object')
    return toolError({
      code: 'projects/authorization-context-unavailable',
      message: 'Work mutation requires an assignment.',
    })
  const args = input as Record<string, unknown>
  let issueRef = args.issue ?? args.ref
  let runId = args.run
  if (!runId && typeof args.check === 'string') {
    const verification = await client.delivery.verifications.retrieve(
      config.organizationId,
      args.check
    )
    if (verification.error) return toolError(verification.error)
    runId = verification.data.runId
  }
  if (!runId && typeof args.step === 'string') {
    const step = await client.delivery.steps.retrieve(
      config.organizationId,
      args.step
    )
    if (step.error) return toolError(step.error)
    runId = step.data.runId
  }
  if (typeof runId === 'string') {
    const run = await client.delivery.runs.retrieve(
      config.organizationId,
      runId
    )
    if (run.error)
      return toolError({
        code: 'projects/authorization-context-unavailable',
        message:
          'Cannot resolve the Run and its assignment; no write was performed.',
      })
    issueRef = run.data.issueId
  }
  if (typeof issueRef !== 'string')
    return toolError({
      code: 'projects/authorization-context-unavailable',
      message:
        'Bind an Issue authorization before this mutation. Use projects_write resource issue_plan action update for Issue Plans; other plan mutations require explicit documentation authorization.',
    })
  const issue = await client.issues.retrieve(config.organizationId, issueRef)
  if (issue.error) return toolError(issue.error)
  if (!issue.data.projectId)
    return toolError({
      code: 'projects/issue-project-required',
      message:
        'Select a project for this issue before authorizing execution work.',
    })
  const session = await resolveWorkSession(client, config, issue.data.projectId)
  if (session.error) return toolError(session.error)
  const authorization = await client.delivery.sessions.currentAuthorization(
    config.organizationId,
    session.data.id,
    issue.data.id
  )
  if (authorization.error) return toolError(authorization.error)
  const verdict = checkAuthorizationGate(
    authorization.data.permission,
    requirement,
    tool
  )
  return verdict.allowed ? null : toolError(verdict)
}
