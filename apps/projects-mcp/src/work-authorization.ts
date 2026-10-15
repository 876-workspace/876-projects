import type { ProjectsOperatorClient } from '@876/projects/operator'
import type { Config } from './config'
import {
  checkAuthorizationGate,
  type GateRequirement,
} from './work-structure-gates'
import { resolveWorkSession } from './work-session'
import { toolError, type ToolResult } from './format'
import { validateSemanticTasks } from '@876/projects/contracts'
import { runTasksCreateSchema, runTasksSyncSchema } from './schemas'

const IMPLEMENT: GateRequirement = { anyOf: ['implement', 'fix'] }
const REQUIREMENTS: Record<string, GateRequirement> = {
  runs_create: IMPLEMENT,
  runs_update: IMPLEMENT,
  run_tasks_create: IMPLEMENT,
  run_tasks_sync: IMPLEMENT,
  run_tasks_update: IMPLEMENT,
  run_steps_create: IMPLEMENT,
  run_steps_update: IMPLEMENT,
  execution_create: IMPLEMENT,
  verification_create: { verify: true },
  verification_update: { verify: true },
  wiki_page_create: { action: 'document' },
  wiki_page_update: { action: 'document' },
  github_merge: { merge: true },
}

/** Every production tool invocation resolves durable permission before writes. */
export async function authorizeWorkMutation(
  client: ProjectsOperatorClient,
  config: Config,
  tool: string,
  input: unknown
): Promise<ToolResult | null> {
  let requirement = REQUIREMENTS[tool]
  if (!requirement) return null
  if (!input || typeof input !== 'object')
    return toolError({
      code: 'projects/authorization-context-unavailable',
      message: 'Work mutation requires an assignment.',
    })
  const args = input as Record<string, unknown>
  const taskInput =
    tool === 'run_tasks_create'
      ? runTasksCreateSchema.safeParse(input)
      : tool === 'run_tasks_sync'
        ? runTasksSyncSchema.safeParse(input)
        : null
  if (taskInput?.success) {
    const violations = validateSemanticTasks(
      'tasks' in taskInput.data ? taskInput.data.tasks : [taskInput.data]
    )
    if (violations.length)
      return toolError({
        code: 'projects/task-structural-wrapper',
        message: violations.map((lint) => lint.message).join('\n'),
      })
  }
  if (tool === 'execution_create') {
    if (args.role === 'planner')
      requirement = { anyOf: ['plan', 'implement', 'fix'] }
    if (args.role === 'researcher')
      requirement = { anyOf: ['investigate', 'implement', 'fix'] }
    if (args.role === 'reviewer')
      requirement = { anyOf: ['review', 'implement', 'fix'] }
    if (args.role === 'verifier') requirement = { verify: true }
  }
  if (tool === 'run_steps_create' || tool === 'run_steps_update') {
    if (args.kind === 'verify') requirement = { verify: true }
    if (args.kind === 'integrate') requirement = { action: 'integrate' }
  }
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
  if (
    !issueRef &&
    typeof args.projectId === 'string' &&
    tool.startsWith('wiki_page_')
  ) {
    const session = await resolveWorkSession(client, config, args.projectId)
    if (session.error) return toolError(session.error)
    issueRef = session.data.metadata?.authorizationIssueId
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
        'Bind an Issue authorization before this mutation. Use issue_plan_upsert for Issue Plans; generic Wiki requires explicit documentation authorization.',
    })
  const issue = await client.issues.retrieve(config.organizationId, issueRef)
  if (issue.error) return toolError(issue.error)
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
