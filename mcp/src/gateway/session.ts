import { buildFleetContext, formatFleetContext } from '@876/agent-runtime'
import type {
  CallToolResult,
  McpServer,
  ServerContext,
} from '@modelcontextprotocol/server'
import {
  AGENT_SESSION_OUTCOMES,
  AGENT_SESSION_STAGES,
} from '@876/projects/contracts'
import { z } from 'zod'

import { getRequestSession } from '../agent-session-tools.js'
import { onNativeSessionReading } from '../work-session.js'
import { FIELD_NOT_VALID_FOR_ACTION, sessionFirstLine } from './messages.js'
import { withFirstLine } from './projection.js'
import { gatewayError } from './resolve.js'
import { registerGatewayTool, type GatewayDeps } from './tool-definition.js'

const taskSchema = z.strictObject({
  title: z.string(),
  status: z.enum(['pending', 'in_progress', 'done', 'skipped']),
  issueId: z.string().optional(),
  workerExecutionIds: z
    .array(z.string())
    .describe('Child executions doing this task.')
    .optional(),
})

export const sessionInputSchema = z.strictObject({
  action: z.enum(['start', 'update', 'end']),
  session: z
    .string()
    .describe(
      'On update or end: session id; defaults to current. A sub-agent sends its own.'
    )
    .optional(),
  title: z
    .string()
    .describe('Short description of the work, without issue keys.')
    .optional(),
  role: z.enum(['agent', 'orchestrator']).describe('On start.').optional(),
  view: z
    .enum(['short', 'detail'])
    .describe('detail also returns the accounts and machines.')
    .optional(),
  issue: z.string().describe('On start: the Issue you work on.').optional(),
  project: z.string().describe('Project key or id.').optional(),
  parent: z
    .string()
    .describe(
      "On start: session id of the agent that launched you."
    )
    .optional(),
  stage: z.enum(AGENT_SESSION_STAGES).optional(),
  tasks: z
    .array(taskSchema)
    .max(50)
    .describe('Your whole plan with current statuses; keep one in_progress.')
    .optional(),
  note: z
    .string()
    .describe('Work state only; never quota or provider notices.')
    .optional(),
  outcome: z
    .enum(AGENT_SESSION_OUTCOMES)
    .describe('On end.')
    .optional(),
  summary: z.string().describe('On end.').optional(),
  changedPaths: z.array(z.string()).describe('On end.').optional(),
  acknowledgements: z
    .array(z.strictObject({ childId: z.string(), reason: z.string() }))
    .describe('On end: why each unfinished child is acceptable.')
    .optional(),
})

export const SESSION_TOOL = {
  name: 'projects_session',
  title: 'Track session',
  description:
    'Start, update or end your work session. Launchers and hooks usually start and end it for you. Update at meaningful progress, not as a heartbeat; end with outcome, summary and changed paths. A sub-agent sharing this connection sends its own `session` on every update and end.',
  annotations: {
    title: 'Track session',
    readOnlyHint: false,
    destructiveHint: false,
    idempotentHint: false,
    openWorldHint: false,
  },
  inputSchema: sessionInputSchema,
  alsoNamed: { name: 'content', field: 'title', in: 'tasks' },
} as const

export type SessionArgs = z.infer<typeof sessionInputSchema>
type Action = SessionArgs['action']

/** Fields each action accepts; everything else sent with it is refused. */
const FIELDS: Record<Action, readonly (keyof SessionArgs)[]> = {
  start: ['title', 'role', 'issue', 'project', 'parent', 'stage', 'tasks', 'view'],
  update: ['session', 'title', 'role', 'issue', 'project', 'stage', 'tasks', 'note', 'view'],
  end: ['session', 'outcome', 'summary', 'changedPaths', 'acknowledgements', 'tasks'],
}

/** The role this process last reported through projects_session. */
let reportedRole: string | undefined
export const getReportedSessionRole = () => reportedRole
export const resetReportedSessionRole = () => {
  reportedRole = undefined
}

onNativeSessionReading(({ changed }) => {
  if (changed) reportedRole = undefined
})

/** The operation input for one action, with the legacy field names. */
export function sessionInput(args: SessionArgs): Record<string, unknown> {
  const { action, tasks, ...rest } = args
  const input: Record<string, unknown> = {}
  for (const field of FIELDS[action]) {
    if (field === 'tasks' || field === 'view') continue
    if (rest[field as keyof typeof rest] !== undefined)
      input[field] = rest[field as keyof typeof rest]
  }
  if (tasks !== undefined) {
    if (action === 'start')
      input.tasks = tasks.map(({ title, status }) => ({ title, status }))
    else input.tasks = tasks
  }
  return input
}

const sessionTitleOf = (result: CallToolResult, args: SessionArgs): string => {
  if (args.title) return args.title
  const structured = result.structuredContent as
    | { title?: unknown; session?: { title?: unknown }; sessionId?: unknown }
    | undefined
  const title = structured?.title ?? structured?.session?.title
  if (typeof title === 'string' && title) return title
  return typeof structured?.sessionId === 'string' ? structured.sessionId : ''
}

/** What a start or update answers with unless `view: "detail"` asks for more. */
const SHORT_SESSION_FIELDS = [
  'sessionId',
  'id',
  'key',
  'issueKey',
  'runId',
  'stage',
  'url',
  'link',
  'guidance',
] as const

function shortSession(result: CallToolResult): CallToolResult {
  const structured = (result.structuredContent ?? {}) as Record<string, unknown>
  const session = (structured.session ?? {}) as Record<string, unknown>
  const picked = Object.fromEntries(
    SHORT_SESSION_FIELDS.flatMap((field) => {
      const value = structured[field] ?? session[field]
      return value === undefined ? [] : [[field, value]]
    })
  )
  // Said once, by the call that caused it, so the short answer keeps it.
  if (Array.isArray(structured.notices) && structured.notices.length)
    picked.notices = structured.notices
  return { ...result, structuredContent: picked }
}

/** The `projects_session` handler. */
export async function handleSession(
  deps: GatewayDeps,
  args: SessionArgs,
  extra: ServerContext
): Promise<CallToolResult> {
  const first = (title: string) => sessionFirstLine(args.action, title)
  const wrong = (Object.keys(args) as (keyof SessionArgs)[]).filter(
    (field) =>
      field !== 'action' &&
      args[field] !== undefined &&
      !FIELDS[args.action].includes(field)
  )
  if (wrong.length)
    return withFirstLine(
      gatewayError(
        'validation/invalid-arguments',
        `${FIELD_NOT_VALID_FOR_ACTION} (${wrong.join(', ')})`
      ),
      first(args.title ?? '')
    )
  const currentBefore = getRequestSession()
  const result = await deps.registry.dispatch(
    `session.${args.action}`,
    sessionInput(args),
    extra
  )
  const affectsBoundSession =
    args.action === 'start'
      ? !args.parent
      : !args.session || !currentBefore || args.session === currentBefore
  const ended =
    (result.structuredContent as { state?: unknown } | undefined)?.state ===
    'ended'
  if (!result.isError && affectsBoundSession && args.role && !ended)
    reportedRole = args.role
  if (!result.isError && affectsBoundSession && args.action === 'end')
    reportedRole = undefined
  if (!result.isError && args.action !== 'end' && args.view !== 'detail')
    return withFirstLine(shortSession(result), first(sessionTitleOf(result, args)))
  if (!result.isError && args.action !== 'update') {
    const fleetContext = await deps.readFleetContext?.().catch(() => buildFleetContext(null)) ?? buildFleetContext(null)
    result.structuredContent = { ...(result.structuredContent as Record<string, unknown> | undefined), fleetContext }
    result.content = [...(result.content ?? []), { type: 'text', text: formatFleetContext(fleetContext) }]
  }
  return withFirstLine(result, first(sessionTitleOf(result, args)))
}

export function registerSessionTool(server: McpServer, deps: GatewayDeps) {
  return registerGatewayTool(server, SESSION_TOOL, (args, extra) =>
    handleSession(deps, args, extra)
  )
}
