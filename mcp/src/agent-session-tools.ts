import { AsyncLocalStorage } from 'node:async_hooks'
import {
  findHarnessPid,
  readPidEntry,
  type HarnessKey,
  type PidEntry,
  type ProcessIO,
} from '@876/projects/agent-lineage'
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { unfinishedChildren } from '@876/projects/contracts'
import { AGENT_END_REASONS } from '@876/projects/agent-end-reason'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { lenientSchema } from './lenient.js'
import { requireWriteCapability } from './authorization.js'
import { homedir } from 'node:os'
import {
  readState,
  writeState,
  withSessionStateLock,
} from '@876/projects/agent-session-state'
import { nativeWorkSessionKey } from './work-session.js'
import { instructionsForProfile } from './agent-instructions.js'
import type { ProjectsMcpProfile } from './tool-profile.js'
import type { AgentFeatures } from '@876/projects/agent-configuration'
import {
  DEFAULT_FEATURES,
  filterFeatureInstructions,
} from './feature-policy.js'

const requestSession = new AsyncLocalStorage<string>()
export const getRequestSession = () =>
  requestSession.getStore() ?? getCurrentSession()
export const withSessionActivity = <T>(id: string, fn: () => T): T =>
  requestSession.run(id, fn)
let currentSession: string | undefined
export const getCurrentSession = () => currentSession
export function setCurrentSession(id?: string) {
  currentSession = id
}
let currentPidEntry: PidEntry | null = null
let currentPidHomeDir = homedir()
export const getCurrentPidEntry = () => currentPidEntry
export const getCurrentPidHomeDir = () => currentPidHomeDir
export function setCurrentPidEntry(
  entry: PidEntry | null,
  homeDir = homedir()
) {
  currentPidEntry = entry
  currentPidHomeDir = homeDir
}
export async function adoptPidSession(
  clientName: string | undefined,
  env = process.env,
  homeDir = homedir(),
  io?: ProcessIO,
  startPid = process.pid
): Promise<void> {
  currentPidHomeDir = homeDir
  const mapped = clientName ? harnessKey(clientName) : undefined
  const key = mapped === 'antigravity' ? 'agy' : mapped
  if (
    !key ||
    !['claude-code', 'codex', 'cursor', 'opencode', 'agy', 'gemini'].includes(
      key
    )
  ) {
    currentPidEntry = null
    return
  }
  const pid = await findHarnessPid(key as HarnessKey, startPid, io)
  currentPidEntry = pid ? await readPidEntry(homeDir, pid, io) : null
  if (
    !getCurrentSession() &&
    !env.PROJECTS_EXECUTION_ID &&
    currentPidEntry?.executionId
  )
    setCurrentSession(currentPidEntry.executionId)
}
export function harnessKey(name: string): string {
  const key = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  for (const [pattern, harness] of [
    ['claude', 'claude-code'],
    ['codex', 'codex'],
    ['opencode', 'opencode'],
    ['cursor', 'cursor'],
    ['cline', 'cline'],
    ['kilo', 'kilo-code'],
    ['agy', 'antigravity'],
    ['antigravity', 'antigravity'],
    ['windsurf', 'windsurf'],
    ['zed', 'zed'],
    ['vscode', 'vscode'],
    ['muse', 'muse'],
  ])
    if (key.includes(pattern!)) return harness!
  return key
}
const text = z.string().min(1)
const stage = z.enum([
  'planning',
  'implementing',
  'verifying',
  'reviewing',
  'blocked',
  'waiting',
])
export const sessionSchemas = {
  session_start: z.object({
    title: text.max(200),
    plan: z.array(text.max(300)).max(50).optional(),
    stage: z.enum(['planning', 'implementing']).optional(),
    project: text.optional(),
    issue: text.optional(),
    goal: text.optional(),
    parent: text.optional(),
    model: text.optional(),
    reasoningEffort: text.optional(),
    role: text.optional(),
    harness: text.optional(),
  }),
  session_update: z.object({
    session: text.optional(),
    title: text.max(200).optional(),
    role: text.optional(),
    stage: stage.optional(),
    note: text.max(1000).optional(),
    tasks: z
      .array(
        z.object({
          title: text.max(300),
          issueId: text
            .optional()
            .describe('Issue doing this task, in the same project.'),
          workerExecutionIds: z
            .array(text)
            .max(50)
            .optional()
            .describe(
              'Direct child executions doing this task. Omit to preserve links; [] detaches. Worker todos stay on the worker.'
            ),
          status: z.enum(['pending', 'in_progress', 'done', 'skipped']),
        })
      )
      .max(50)
      .optional(),
  }),
  session_end: z.object({
    session: text.optional(),
    outcome: z.enum(['completed', 'failed', 'cancelled', 'handed_off']),
    summary: text.max(2000),
    endReason: z.enum(AGENT_END_REASONS).optional(),
    endDetail: text.max(500).optional(),
    changedPaths: z.array(text.max(500)).max(500).optional(),
    acknowledgements: z
      .array(z.object({ childId: text, reason: text.max(2000) }))
      .max(500)
      .optional(),
  }),
  sessions_list: z.object({
    root: text.optional(),
    project: text.optional(),
    state: z.enum(['live', 'ended', 'all']).optional(),
    limit: z.number().int().min(1).max(100).optional(),
    startingAfter: text.optional(),
  }),
  orchestration_status: z.object({}),
}
export function registerAgentSessionTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config,
  identity: () => { name: string; version: string } | undefined,
  onRole?: (role: string) => ProjectsMcpProfile,
  getFeatures: () => AgentFeatures = () => DEFAULT_FEATURES
) {
  const roleGuidance = (role?: string) => {
    if (!role) return ''
    const profile = onRole?.(role) ?? config.profile ?? 'agent'
    return `\n${filterFeatureInstructions(instructionsForProfile(profile), getFeatures())}`
  }
  const descriptions: Record<string, string> = {
    title: 'Work title.',
    plan: 'Implementation steps.',
    stage: 'Current work stage.',
    project: 'Project key or id.',
    issue: 'Existing issue named by the user.',
    goal: 'Goal id.',
    parent:
      "Session id of the agent that launched you. Records who delegated the work; your Run comes from your Brief, else the parent's Run.",
    model: 'Reported model.',
    reasoningEffort: 'Reported reasoning effort.',
    role: 'Reported agent role.',
    harness: 'Reported worker harness; roots use initialize identity.',
    session: 'Session id; defaults to current.',
    note: 'Progress note.',
    tasks: 'Complete plan with current statuses.',
    outcome: 'Final outcome.',
    summary: 'Result summary.',
    endReason: 'Why the work ended, when it did not complete.',
    endDetail: 'One short sentence; no logs.',
    changedPaths: 'Changed repository paths.',
    acknowledgements: 'Explicit reasons for unfinished child work.',
    root: 'Subtree session id.',
    state: 'Session state filter.',
    limit: 'Page size (default 25).',
    startingAfter: 'Session ID cursor; returns the sessions after it.',
  }
  let workerSession =
    config.principal?.grant.executionId ??
    process.env.PROJECTS_EXECUTION_ID ??
    process.env.PROJECTS_CALLER_EXECUTION_ID
  if (workerSession) setCurrentSession(workerSession)
  const org = config.organizationId
  for (const name of Object.keys(
    sessionSchemas
  ) as (keyof typeof sessionSchemas)[]) {
    server.registerTool(
      name,
      {
        description: {
          session_start:
            'Start tracked work when you have no session yet. Hooks, launchers and brief_context usually create it for you; use the session id you were given instead of starting another.',
          session_update: 'Update session stage, note or plan progress.',
          session_end:
            'Finish a session with outcome and changed paths. For delegated work, submit execution_report_submit first; this summary alone is not its written report.',
          sessions_list: 'List current session activity as a compact tree.',
          orchestration_status:
            'Show the current session’s direct children and attention signals.',
        }[name],
        inputSchema: lenientSchema(
          z.object(
            Object.fromEntries(
              Object.entries(sessionSchemas[name].shape).map(
                ([field, schema]) => [
                  field,
                  schema.describe(descriptions[field]!),
                ]
              )
            )
          )
        ),
        outputSchema: z.object({}).passthrough(),
        annotations: {
          readOnlyHint:
            name === 'sessions_list' || name === 'orchestration_status',
          destructiveHint: false,
          idempotentHint: name !== 'session_start',
          openWorldHint: false,
        },
      },
      withToolErrorBoundary(async (raw: unknown) => {
        // Registration combines heterogeneous schemas; each branch uses its own validated shape.
        const a = raw as z.infer<typeof sessionSchemas.session_start> &
          z.infer<typeof sessionSchemas.session_update> &
          z.infer<typeof sessionSchemas.session_end> &
          z.infer<typeof sessionSchemas.sessions_list>
        if (name === 'orchestration_status') {
          const id =
            config.principal?.grant.executionId ||
            process.env.PROJECTS_CALLER_EXECUTION_ID ||
            process.env.PROJECTS_EXECUTION_ID ||
            getCurrentSession()
          if (!id)
            return toolError(
              'projects/invalid-request',
              'No calling session is bound'
            )
          const result = await client.agentSessions.orchestrationStatus(org, id)
          if (result.error) return toolError(result.error)
          // The queue can be blocked before a child is created, so child
          // status alone cannot expose every item that needs attention.
          let dispatch:
            | {
                queued: number
                running: number
                blocked: {
                  itemId: string
                  issueId: string
                  summary: string | null
                }[]
              }
            | undefined
          try {
            const session = await client.agentSessions.retrieve(org, id)
            if (!session.error) {
              const queue = await client.delivery.dispatch.list(
                org,
                session.data.runId,
                id
              )
              if (!queue.error)
                dispatch = {
                  queued: queue.data.filter((item) => item.state === 'queued')
                    .length,
                  running: queue.data.filter((item) => item.state === 'running')
                    .length,
                  blocked: queue.data
                    .filter((item) => item.state === 'blocked')
                    .map((item) => ({
                      itemId: item.id,
                      issueId: item.issueId,
                      summary: item.previousSummary,
                    })),
                }
            }
          } catch {
            /* Child status remains usable if queue access is unavailable. */
          }
          return toolSuccess('Direct child status.', {
            children: result.data,
            ...(dispatch ? { dispatch } : { dispatchUnavailable: true }),
          })
        }
        if (name === 'session_start') {
          if (
            config.principal &&
            a.parent !== config.principal.grant.executionId
          )
            return toolError(
              'auth/forbidden-capability',
              'parent: use your bound session to create a child'
            )
          const observed = identity()
          const nativeId = !a.parent ? nativeWorkSessionKey() : null
          const start = async () => {
            const binding = nativeId
              ? await readState(homedir(), nativeId)
              : null
            const boundId =
              binding?.organizationId === org ? binding.sessionId : undefined
            const bound = boundId
              ? await client.agentSessions.retrieve(org, boundId)
              : null
            if (bound?.error) return toolError(bound.error)
            if (bound?.data && bound.data.state !== 'ended') {
              const updated = await withSessionActivity(bound.data.id, () =>
                client.agentSessions.update(org, bound.data.id, {
                  identity: {
                    model: a.model,
                    reasoningEffort: a.reasoningEffort,
                    role: a.role,
                    source: 'reported',
                  },
                })
              )
              if (updated.error) return toolError(updated.error)
              setCurrentSession(bound.data.id)
              const guidance = roleGuidance(
                a.role ?? bound.data.identity?.role ?? undefined
              )
              return toolSuccess(
                `session: ${bound.data.id}\nexecution: ${bound.data.id}\nrun: ${bound.data.runId}\nAlready tracked; keep using your own todo tool.${guidance}`,
                { session: updated.data, sessionId: bound.data.id }
              )
            }
            const project = a.project ?? process.env.PROJECTS_PROJECT_ID
            const result = await client.agentSessions.start(org, {
              title: a.title,
              plan: a.plan,
              stage: a.stage as 'planning' | 'implementing' | undefined,
              ...(project
                ? /^(?:prj_|proj_|[0-9a-f]{8}-)/i.test(project)
                  ? { projectId: project }
                  : { projectKey: project }
                : {}),
              issueKey: a.issue,
              goalId: a.goal,
              ...(a.parent ? { parent: { sessionId: a.parent } } : {}),
              identity: {
                harness:
                  a.parent && a.harness
                    ? a.harness
                    : observed
                      ? harnessKey(observed.name)
                      : a.harness,
                harnessVersion: a.parent ? undefined : observed?.version,
                model: a.model,
                reasoningEffort: a.reasoningEffort,
                role: a.role,
                source: 'reported',
              },
            })
            if (result.error) return toolError(result.error)
            const { session, url } = result.data
            if (!a.parent) setCurrentSession(session.id)
            if (nativeId)
              await writeState(homedir(), nativeId, {
                ...binding,
                harness: observed
                  ? harnessKey(observed.name)
                  : (a.harness ?? 'unknown'),
                organizationId: org,
                sessionId: session.id,
              })
            let identityWarning: string | undefined
            if (!a.parent && observed) {
              const reported = await withSessionActivity(session.id, () =>
                client.agentSessions.update(org, session.id, {
                  identity: {
                    harness: harnessKey(observed.name),
                    harnessVersion: observed.version,
                    source: 'observed',
                  },
                })
              )
              if (reported.error)
                identityWarning = `Identity: ${reported.error.message.replace(/\n/g, ' ')}`
            }
            const brief =
              (result.data as unknown as { workerBrief?: string })
                .workerBrief ?? ''
            const guidance = !a.parent ? roleGuidance(a.role) : ''
            return toolSuccess(
              [
                `session: ${session.id}`,
                `execution: ${session.id}`,
                `run: ${session.runId}`,
                `issue: ${session.issueKey ?? session.issueId}`,
                url,
                a.parent
                  ? brief
                  : 'To give another agent work, use delegate or launch it with the Brief id in its prompt.',
                ...(identityWarning ? [identityWarning] : []),
                `next: keep using your own todo tool; send plan progress with session_update${guidance}`,
              ].join('\n'),
              { ...result.data, sessionId: session.id }
            )
          }
          return nativeId
            ? withSessionStateLock(homedir(), nativeId, start)
            : start()
        }
        if (name === 'sessions_list') {
          const root =
            config.profile === 'worker' || config.principal
              ? (workerSession ?? a.root)
              : a.root
          if ((config.profile === 'worker' || config.principal) && !root)
            return toolError(
              'projects/invalid-request',
              'root: supply a bound worker session'
            )
          let projectId = a.project
          if (projectId && !/^(?:prj_|proj_|[0-9a-f]{8}-)/i.test(projectId)) {
            const project = await client.projects.retrieve(org, projectId)
            if (project.error) return toolError(project.error)
            projectId = project.data.id
          }
          const r = await client.agentSessions.list(org, {
            rootId: root,
            projectId,
            state: a.state,
          })
          if (r.error) return toolError(r.error)
          const flattened: typeof r.data.sessions = []
          const visit = (sessions: typeof r.data.sessions) => {
            for (const s of sessions) {
              flattened.push({
                ...s,
                children: [],
                tasks: [],
                changedPaths: [],
                summary: null,
                note: null,
              })
              visit(s.children ?? [])
            }
          }
          visit(r.data.sessions)
          const offset = a.startingAfter
            ? flattened.findIndex((s) => s.id === a.startingAfter) + 1
            : 0
          if (a.startingAfter && offset === 0)
            return toolError(
              'projects/invalid-request',
              'startingAfter: session not found in this result'
            )
          const page = flattened.slice(offset, offset + (a.limit ?? 25))
          const hasMore = offset + page.length < flattened.length
          const nextStartingAfter = hasMore ? (page.at(-1)?.id ?? null) : null
          return toolSuccess(
            page
              .map((s) => `${s.id} ${s.stage} ${s.state} ${s.title}`)
              .join('\n') || 'No sessions.',
            { sessions: page, hasMore, nextStartingAfter }
          )
        }
        const id = a.session ?? getCurrentSession()
        if (!id)
          return toolError(
            'projects/invalid-request',
            'session: supply a session id or call session_start'
          )
        if (config.principal || process.env.PROJECTS_CALLER_EXECUTION_ID) {
          const denial = requireWriteCapability(
            config,
            'execution.self.write',
            { executionId: id }
          )
          if (denial) return denial
        }
        if (config.profile === 'worker') {
          if (workerSession && id !== workerSession)
            return toolError(
              'auth/forbidden-capability',
              'session: use your bound worker session'
            )
          workerSession = id
        }
        const r =
          name === 'session_update'
            ? await withSessionActivity(id, () =>
                client.agentSessions.update(org, id, {
                  title: a.title,
                  stage: a.stage,
                  note: a.note,
                  tasks: a.tasks,
                  ...(a.role
                    ? {
                        identity: { role: a.role, source: 'reported' as const },
                      }
                    : {}),
                })
              )
            : await withSessionActivity(id, () =>
                client.agentSessions.end(org, id, {
                  outcome: a.outcome,
                  summary: a.summary,
                  ...(a.endReason ? { endReason: a.endReason } : {}),
                  ...(a.endDetail ? { endDetail: a.endDetail } : {}),
                  ...(a.changedPaths ? { changedPaths: a.changedPaths } : {}),
                  ...(a.acknowledgements
                    ? { acknowledgements: a.acknowledgements }
                    : {}),
                })
              )
        if (r.error) return toolError(r.error)
        if (name === 'session_update' && !getCurrentSession())
          setCurrentSession(id)
        const guidance =
          name === 'session_update' && id === getCurrentSession()
            ? roleGuidance(a.role ?? r.data.identity?.role ?? undefined)
            : ''
        const unfinished =
          name === 'session_update' && r.data.identity?.role === 'orchestrator'
            ? unfinishedChildren(r.data)
            : []
        const warning = unfinished.length
          ? `\nWarning: unfinished children: ${unfinished.map((child) => child.id).join(', ')}`
          : ''
        if (name === 'session_end' && id === getCurrentSession()) {
          setCurrentSession()
          onRole?.('implementer')
        }
        return toolSuccess(
          `${id} ${r.data.stage} ${r.data.outcome ?? r.data.state}${warning}${guidance}`,
          { ...r.data, sessionId: id }
        )
      })
    )
  }
}
