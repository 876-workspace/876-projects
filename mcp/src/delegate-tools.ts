import { formatFleetContext } from '@876/agent-runtime'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import {
  DELEGATION_START_TIMEOUT_MS,
  ensureDaemon,
  formatChildLines,
  formatLaunchRoute,
  type DaemonClient,
} from '@876/projects/agent-daemon'
import type { Brief, DelegationRole, DelegationStatus } from '@876/projects'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  buildNativeWorkerCommand,
  daemonEntryOf,
  hostEnvironmentFromProcess,
  type HostEnvironment,
} from '@876/agent-runtime'

import {
  callerIdentityError,
  effectiveCallerExecutionId,
} from './authorization.js'
import { homedir } from 'node:os'
import { readState } from '@876/projects/agent-session-state'
import { getRequestSession, isSessionEnded } from './agent-session-tools.js'
import { nativeWorkSessionKey } from './work-session.js'
import type { Config } from './config.js'
import { toolError, toolSuccess, withToolErrorBoundary } from './format.js'
import { fleetCheckIn, readPlacement } from './fleet.js'

const annotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
}

/** Daemon preflight codes, each an agent-visible code of `guidance/errors.md`. */
export const DAEMON_PREFLIGHT_TO_PROJECTS_CODE: Record<string, string> = {
  'route-suspended': 'projects/route-suspended',
  'invalid-model': 'projects/invalid-model',
  'effort-unsupported': 'projects/invalid-model',
  'harness-unavailable': 'projects/harness-unavailable',
  'auth-required': 'projects/auth-required',
  'access-unsupported': 'projects/access-unsupported',
  'workspace-missing': 'projects/workspace-missing',
  'workspace-not-installed': 'projects/workspace-not-installed',
  'mcp-unavailable': 'projects/mcp-unavailable',
  'no-install': 'projects/no-install',
  'no-healthy-route': 'projects/no-healthy-route',
  'policy-refused': 'projects/execution-policy-refused',
  'not-process-owner': 'projects/not-process-owner',
}

/** Codes the daemon sends that are not preflight codes map to the generic one. */
export function mapDaemonPreflightCode(code?: string): string {
  return (
    (code && DAEMON_PREFLIGHT_TO_PROJECTS_CODE[code]) ??
    'projects/invalid-request'
  )
}

function configuredCallerExecutionId(config: Config): string | null {
  return (
    effectiveCallerExecutionId(config) ||
    process.env.PROJECTS_EXECUTION_ID?.trim() ||
    null
  )
}

export function resolveCallerExecutionId(config: Config): string | null {
  return configuredCallerExecutionId(config) ?? getRequestSession() ?? null
}

/**
 * The caller as resolveCallerExecutionId sees it, then the session the
 * harness hooks bound to this native session (`~/.876/sessions/<id>.json`).
 * A hooked orchestrator that never called projects_session start still
 * delegates as itself instead of being refused or parented elsewhere.
 */
export async function resolveCallerExecutionIdWithBinding(
  config: Config,
  readBinding: typeof readState = readState,
  homeDir = homedir()
): Promise<string | null> {
  const direct = resolveCallerExecutionId(config)
  if (direct) return direct
  const nativeId = nativeWorkSessionKey()
  if (!nativeId) return null
  const binding = await readBinding(homeDir, nativeId).catch(() => null)
  if (
    !binding?.sessionId ||
    (binding.organizationId &&
      binding.organizationId !== config.organizationId) ||
    isSessionEnded(binding.sessionId)
  )
    return null
  return binding.sessionId
}

function delegationSessionRequired() {
  return toolError(
    'auth/missing-caller-identity',
    'Call projects_session start and retry.'
  )
}

/** True when running inside a test runner or with daemon autostart disabled. */
export function isDaemonAutoStartBlocked(
  env: Record<string, string | undefined> = process.env
): boolean {
  return (
    env.PROJECTS_DAEMON === 'off' ||
    Boolean(env.VITEST) ||
    env.NODE_ENV === 'test'
  )
}

/** A client for the running daemon, starting one the way the hooks do. */
export async function defaultGetDaemonClient(
  env: HostEnvironment,
  processEnv: Record<string, string | undefined> = process.env
): Promise<DaemonClient | null> {
  if (isDaemonAutoStartBlocked(processEnv)) return null
  let cliEntry: string
  try {
    cliEntry = fileURLToPath(import.meta.resolve('@876/agent-runtime/cli'))
  } catch {
    return null
  }
  return ensureDaemon({
    homeDir: env.homeDir,
    daemonEntry: daemonEntryOf(cliEntry),
    env: processEnv,
    startTimeoutMs: 3000,
  })
}

function pendingQuestionLines(child: DelegationStatus): string[] {
  if (!child.pendingQuestions?.length) return []
  return formatChildLines(
    {
      executionId: child.executionId,
      taskId: null,
      status: child.status,
      route: null,
      briefKey: null,
      startedAt: null,
      summary: null,
      report: null,
      endReason: null,
      pendingQuestion: child.hasPendingQuestion,
      pendingQuestions: child.pendingQuestions,
    },
    0
  ).slice(2)
}

export function formatDelegationStatusLines(child: DelegationStatus): string {
  const route =
    child.harness && child.model
      ? `${child.harness}/${child.model}`
      : (child.harness ?? '-')
  const briefKey = child.briefId ?? '-'
  const elapsed = '-'
  const summary = child.summary ?? '-'
  const line1 = `${child.taskId}  ${child.status}  ${route}  Brief ${briefKey}  ${elapsed}  ${summary}`

  let reportStr = 'none'
  if (child.reportId) {
    const synth = child.isSyntheticReport ? ', synthetic' : ''
    const repStatus = child.reportStatus
      ? ` (${child.reportStatus}${synth})`
      : ''
    reportStr = `${child.reportId}${repStatus}`
  }

  let reviewStr = 'not reviewed'
  if (child.accepted === true) {
    reviewStr = 'accepted'
  } else if (child.accepted === false) {
    reviewStr = 'rejected'
  }

  let nextStepStr = 'wait'
  if (child.hasPendingQuestion) {
    nextStepStr = 'answer question'
  } else if (child.accepted === true) {
    nextStepStr = 'none'
  } else if (
    child.status === 'starting' ||
    child.status === 'running' ||
    child.status === 'queued'
  ) {
    nextStepStr = 'wait'
  } else if (child.status === 'startup_failed') {
    nextStepStr = `fix environment: ${child.latestTerminalReason ?? 'unknown'}`
  } else if (child.isSyntheticReport) {
    nextStepStr = 'review recovery report and diff'
  } else if (child.latestTerminalReason?.includes('resets')) {
    const match = child.latestTerminalReason.match(/resets\s+([^,)]+)/)
    nextStepStr = `re-delegate after ${match ? match[1].trim() : 'reset'}`
  } else if (child.reportStatus === 'final' || child.reportId) {
    nextStepStr = 'review report'
  }

  const line2 = `  report: ${reportStr}   review: ${reviewStr}   next: ${nextStepStr}`
  const lines = [line1, line2, ...pendingQuestionLines(child)]
  if (
    child.latestTerminalReason &&
    !line1.includes(child.latestTerminalReason) &&
    !line2.includes(child.latestTerminalReason)
  ) {
    lines.push(`  reason: ${child.latestTerminalReason}`)
  }
  if (child.harness === 'codex' && child.goal) {
    lines.push(`goal: ${child.goal}`)
  }
  return lines.join('\n')
}

const TERMINAL_STATUSES = new Set([
  'completed',
  'partial',
  'failed',
  'cancelled',
  'startup_failed',
  'lost',
])
const DAEMON_TERMINAL_RUNTIME = new Set([
  'exited',
  'lost',
  'startup_failed',
  'cancelled',
])

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Waits for one child (taskId) or for the next child that becomes terminal
 * after the call (no taskId). Children already terminal when the call
 * starts never satisfy an any-wait. Returns null when there is nothing to wait
 * for: the task is unknown, or no child is running.
 */
export async function waitForDelegationTerminal(options: {
  daemonClient?: DaemonClient | null
  getDaemonClient?: () => Promise<DaemonClient | null>
  client: ProjectsOperatorClient
  organizationId: string
  parentExecutionId: string
  /** Omit to wait for the next of all children. */
  taskId?: string
  timeoutMs: number
}): Promise<DelegationStatus | null> {
  const { client, organizationId, parentExecutionId, taskId, timeoutMs } =
    options
  const started = Date.now()

  const list = async (query: { taskId?: string }) => {
    const res = await client.delivery.delegations.list(
      organizationId,
      parentExecutionId,
      query
    )
    if (res.error) throw new Error(res.error.message)
    return res.data?.data ?? []
  }

  const initial = await list({ taskId })
  if (initial.length === 0) return null
  const specific = Boolean(taskId)
  const baseline = new Set(
    specific
      ? []
      : initial
          .filter((item) => TERMINAL_STATUSES.has(item.status))
          .map((item) => item.taskId)
  )
  const finished = (items: DelegationStatus[]) =>
    items.find(
      (item) => TERMINAL_STATUSES.has(item.status) && !baseline.has(item.taskId)
    )
  // A parent cannot answer an access request while a synchronous wait is
  // blocked. Pause the wait only for a real, actionable request the API returned.
  const actionable = (items: DelegationStatus[]) =>
    finished(items) ??
    items.find((item) =>
      !TERMINAL_STATUSES.has(item.status) &&
      item.hasPendingQuestion &&
      Boolean(item.pendingQuestions?.length)
    )
  const first = actionable(initial)
  if (first) return { ...first, waitTimedOut: false }
  if (!specific && initial.every((item) => baseline.has(item.taskId)))
    return null

  const daemonClient =
    options.daemonClient !== undefined
      ? options.daemonClient
      : options.getDaemonClient
        ? await options.getDaemonClient()
        : null

  while (Date.now() - started < timeoutMs) {
    const slice = Math.min(5000, timeoutMs - (Date.now() - started))

    if (daemonClient) {
      try {
        const { event } = await daemonClient.call(
          'events.next',
          {
            timeoutMs: slice,
            ...(taskId ? { executionId: taskId } : { parentExecutionId }),
          },
          slice + 2000
        )
        if (
          event?.runtimeStatus &&
          DAEMON_TERMINAL_RUNTIME.has(event.runtimeStatus)
        ) {
          const result = actionable(await list({ taskId: event.executionId ?? taskId }))
          if (result) return { ...result, waitTimedOut: false }
        }
      } catch {
        // The API poll below still decides; do not spin on a broken daemon.
        await pause(Math.min(1000, slice))
      }
    } else {
      await pause(slice)
    }

    const result = actionable(await list({ taskId }))
    if (result) return { ...result, waitTimedOut: false }
  }

  const items = await list({ taskId })
  const current =
    items.find((item) => !TERMINAL_STATUSES.has(item.status)) ?? items[0]
  return current ? { ...current, waitTimedOut: true } : null
}

export type DelegateToolsOptions = {
  getDaemonClient?: () => Promise<DaemonClient | null>
}

export function registerDelegateTools(
  server: McpServer,
  client: ProjectsOperatorClient,
  config: Config,
  options: DelegateToolsOptions = {}
) {
  const host = hostEnvironmentFromProcess()
  const getDaemonClient =
    options.getDaemonClient ?? (() => defaultGetDaemonClient(host))

  server.registerTool(
    'delegate.start',
    {
      description:
        'Hand work to another agent. 876 creates or reuses the Brief, checks the environment without calling a model, picks a healthy model route, launches the worker, watches its process and files a recovery report if the worker leaves none. Returns at once (mode async), or when the child finishes or needs an answer (mode wait).',
      inputSchema: z.object({
        task: z
          .string()
          .trim()
          .min(1)
          .max(100000)
          .optional()
          .describe(
            'What the worker should achieve, in full. Becomes the Brief when brief is omitted.'
          ),
        brief: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe(
            'Existing Brief id to work on. For a retry, add continuationNote.'
          ),
        title: z
          .string()
          .trim()
          .min(1)
          .max(300)
          .optional()
          .describe('Short Brief title; defaults to the start of task.'),
        role: z
          .enum([
            'implementer',
            'researcher',
            'reviewer',
            'verifier',
            'planner',
            'documenter',
          ])
          .default('implementer')
          .describe(
            'implementer (default), researcher, reviewer, verifier, planner or documenter. Selects the routing order.'
          ),
        target: z
          .object({
            harness: z
              .string()
              .trim()
              .min(1)
              .max(100)
              .optional()
              .describe('Harness to run the worker, such as codex or claude.'),
            account: z
              .string()
              .trim()
              .min(1)
              .max(200)
              .optional()
              .describe('Account or install to run under, such as claude2.'),
            model: z
              .string()
              .trim()
              .min(1)
              .max(200)
              .optional()
              .describe(
                'Model key or family alias (sol, terra, sonnet) from the AI catalog. List the valid choices with `eight76 models`; never guess an id. An unknown or retired model is refused before launch.'
              ),
            effort: z
              .string()
              .trim()
              .min(1)
              .max(50)
              .optional()
              .describe('Reasoning effort, such as medium or high.'),
          })
          .optional()
          .describe(
            'Optional launch target: model, effort, harness and account, each optional. Omit to use the first healthy route for the role.'
          ),
        cwd: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe('Working directory for the worker; defaults to yours.'),
        issue: z
          .string()
          .trim()
          .min(1)
          .max(200)
          .optional()
          .describe("Issue key or id the new Brief's work belongs to."),
        scopePaths: z
          .array(z.string().trim().min(1).max(500))
          .max(200)
          .optional()
          .describe('Globs the worker may edit.'),
        forbiddenPaths: z
          .array(z.string().trim().min(1).max(500))
          .max(200)
          .optional()
          .describe('Globs the worker must not edit.'),
        dataLevel: z
          .enum(['public', 'internal', 'confidential', 'restricted'])
          .optional()
          .describe(
            "Sensitivity of the data the new Brief touches. The project's execution rules may limit which workers can take it."
          ),
        after: z
          .array(z.string().trim().min(1))
          .max(100)
          .optional()
          .describe(
            'Child task ids that must finish before this worker starts.'
          ),
        mode: z
          .enum(['async', 'wait'])
          .default('async')
          .describe(
            'async (default) returns immediately; wait returns when the child finishes or timeoutMs passes.'
          ),
        timeoutMs: z
          .number()
          .int()
          .min(1)
          .max(1800000)
          .default(600000)
          .describe(
            'Wait limit for mode wait (default 600000, max 1800000). A timeout never cancels the child.'
          ),
        maxRuntimeMs: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe(
            "Hard limit on the worker's total runtime; 876 stops it when exceeded."
          ),
        continuationNote: z
          .string()
          .trim()
          .min(1)
          .max(10000)
          .optional()
          .describe('For a retry: what is done, what is left, what to avoid.'),
        install: z
          .boolean()
          .default(false)
          .describe(
            "Run the project's frozen dependency install first when dependencies are missing."
          ),
        clientRequestId: z
          .string()
          .trim()
          .min(1)
          .max(200)
          .optional()
          .describe(
            'Idempotency key; repeating a request with it returns the same child.'
          ),
        allowOpenDecisions: z
          .boolean()
          .optional()
          // TODO(guidance): Parameter description for allowOpenDecisions on delegate.start.
          .describe('Allow delegating onto a Brief blocked by open Decisions.'),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations,
    },
    withToolErrorBoundary(async (input) => {
      const configuredCaller = configuredCallerExecutionId(config)
      const parentExecutionId =
        configuredCaller ?? (await resolveCallerExecutionIdWithBinding(config))
      if (!parentExecutionId || isSessionEnded(parentExecutionId))
        return delegationSessionRequired()

      if (!input.task && !input.brief) {
        return toolError(
          'projects/invalid-request',
          'Provide task or brief when creating a delegation.'
        )
      }

      if (!configuredCaller) {
        const session = await client.agentSessions.retrieve(
          config.organizationId,
          parentExecutionId
        )
        if (session.error?.code === 'agent-sessions/not-found')
          return delegationSessionRequired()
        if (session.error) return toolError(session.error)
        if (session.data.state === 'ended') return delegationSessionRequired()
      }

      const createRes = await client.delivery.delegations.create(
        config.organizationId,
        {
          parentExecutionId,
          task: input.task,
          briefId: input.brief,
          title: input.title,
          role: input.role as DelegationRole | undefined,
          issue: input.issue,
          scopePaths: input.scopePaths,
          forbiddenPaths: input.forbiddenPaths,
          dataLevel: input.dataLevel,
          target: input.target,
          after: input.after,
          continuationNote: input.continuationNote,
          clientRequestId: input.clientRequestId,
          ...(input.allowOpenDecisions !== undefined
            ? { allowOpenDecisions: input.allowOpenDecisions }
            : {}),
        }
      )

      if (createRes.error) {
        return toolError(createRes.error)
      }
      const created = createRes.data

      let briefKey = created.briefId ?? 'unknown'
      let briefRecord: Brief | null = null
      if (created.briefId) {
        const briefRes = await client.delivery.briefs.retrieve(
          config.organizationId,
          created.briefId
        )
        briefRecord = briefRes.data ?? null
        if (briefRecord?.key) briefKey = briefRecord.key
      }

      const daemonClient = await getDaemonClient()
      if (!daemonClient) {
        const nativeCommand = await buildNativeWorkerCommand({
          env: host,
          brief: {
            id: created.briefId ?? '',
            key: briefKey,
            title: briefRecord?.title ?? briefKey,
            objective: briefRecord?.objective ?? null,
            scopePaths: briefRecord?.scopePaths ?? input.scopePaths ?? [],
            forbiddenPaths:
              briefRecord?.forbiddenPaths ?? input.forbiddenPaths ?? [],
          },
          cwd: input.cwd ?? process.cwd(),
          continuationNote: input.continuationNote,
          parentExecutionId,
          taskId: created.taskId,
          target: input.target,
          routed: created,
        })
        if (!nativeCommand) {
          return toolError(
            'projects/no-install',
            'No install on this machine to build a worker command from. Detect installs with eight76 accounts detect.'
          )
        }
        const summary = [
          `876 could not reach its local agent daemon, so no worker was started. The Brief ${briefKey} and the child task ${created.taskId} are recorded. Start the worker yourself with:`,
          nativeCommand,
          `It joins the Brief when it calls projects_context. Run eight76 daemon start to let 876 launch and watch workers.`,
        ].join('\n')

        const resultStatus: DelegationStatus = {
          ...created,
          status: 'queued',
          summary,
        }
        const { machines, quota, fleetContext } = await fleetCheckIn(
          client,
          config.organizationId
        )
        return toolSuccess([summary, machines, quota.text, formatFleetContext(fleetContext)].join('\n'), {
          ...resultStatus,
          quota,
          fleetContext,
        })
      }

      let startResult
      try {
        startResult = await daemonClient.call(
          'delegation.start',
          {
            executionId: created.executionId,
            cwd: input.cwd,
            install: input.install,
            maxRuntimeMs: input.maxRuntimeMs,
          },
          DELEGATION_START_TIMEOUT_MS
        )
      } catch (err) {
        return toolError(
          'projects/daemon-error',
          `The local agent daemon failed: ${err instanceof Error ? err.message : String(err)}. The Brief and child task are recorded; check eight76 daemon status, then retry.`
        )
      }

      if (!startResult.ok) {
        const code = mapDaemonPreflightCode(startResult.code)
        const { quota } = await fleetCheckIn(client, config.organizationId)
        return toolError({
          code,
          message: startResult.error,
          details: { quota },
        })
      }

      const route = formatLaunchRoute({
        harness:
          startResult.harness ??
          created.harness ??
          input.target?.harness ??
          startResult.route,
        model: startResult.model ?? created.model ?? input.target?.model,
        effort: startResult.effort ?? input.target?.effort,
      })

      const summary =
        startResult.state === 'running'
          ? `Started ${startResult.route} (${route}) on Brief ${briefKey} as task ${created.taskId}. You will get a notice when it finishes; check projects_read resource delegation before reporting its state.`
          : `Queued task ${created.taskId} on Brief ${briefKey}: waiting for admission. It starts automatically; you will get a notice.`

      let currentStatus: DelegationStatus = {
        ...created,
        status: startResult.state === 'running' ? 'starting' : 'queued',
        workState: startResult.state === 'running' ? 'working' : 'none',
        summary,
      }

      if (input.mode === 'wait') {
        currentStatus =
          (await waitForDelegationTerminal({
            daemonClient,
            client,
            organizationId: config.organizationId,
            parentExecutionId,
            taskId: created.taskId,
            timeoutMs: input.timeoutMs,
          })) ?? currentStatus
      }

      const questionText =
        input.mode === 'wait'
          ? pendingQuestionLines(currentStatus).join('\n')
          : ''
      const { machines, quota, fleetContext } = await fleetCheckIn(
        client,
        config.organizationId
      )
      const placement = await readPlacement(
        client,
        config.organizationId,
        created.executionId,
        startResult.queuedReason
      )
      return toolSuccess(
        [
          currentStatus.summary ?? summary,
          placement,
          currentStatus.latestTerminalReason,
          questionText,
          startResult.chose,
          ...(startResult.warnings ?? []),
          machines,
          quota.text,
          formatFleetContext(fleetContext),
        ]
          .filter(Boolean)
          .join('\n'),
        {
          ...currentStatus,
          quota,
          fleetContext,
          ...(placement ? { placement } : {}),
          ...(startResult.warnings?.length
            ? { warnings: startResult.warnings }
            : {}),
        }
      )
    })
  )

  server.registerTool(
    'delegation.get',
    {
      description:
        'Show your delegated children, or one of them, with process status, work result, review state, report and the next step.',
      inputSchema: z.object({
        taskId: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe('Child task (Execution) id. Omit for all your children.'),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations: { ...annotations, readOnlyHint: true, idempotentHint: true },
    },
    withToolErrorBoundary(async (input) => {
      const parentExecutionId =
        await resolveCallerExecutionIdWithBinding(config)
      if (!parentExecutionId) {
        return callerIdentityError()
      }

      const listRes = await client.delivery.delegations.list(
        config.organizationId,
        parentExecutionId,
        { taskId: input.taskId }
      )
      if (listRes.error) {
        return toolError(listRes.error)
      }

      const items = listRes.data?.data ?? []
      if (items.length === 0) {
        return toolSuccess('No delegated children found.', { delegations: [] })
      }

      const lines = items.map((item) => formatDelegationStatusLines(item))
      return toolSuccess(lines.join('\n\n'), { delegations: items })
    })
  )

  server.registerTool(
    'delegate.wait',
    {
      description:
        'Wait for a child to finish, surface a pending question that needs an answer, or return when timeoutMs passes. A timeout never cancels the child.',
      inputSchema: z.object({
        taskId: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe('Child task id to wait for.'),
        any: z
          .boolean()
          .default(false)
          .describe('Return when any of your children finishes or needs an answer.'),
        timeoutMs: z
          .number()
          .int()
          .min(1)
          .max(1800000)
          .default(600000)
          .describe('Default 600000, max 1800000.'),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations: { ...annotations, readOnlyHint: true },
    },
    withToolErrorBoundary(async (input) => {
      const parentExecutionId =
        await resolveCallerExecutionIdWithBinding(config)
      if (!parentExecutionId) {
        return callerIdentityError()
      }

      const status = await waitForDelegationTerminal({
        getDaemonClient,
        client,
        organizationId: config.organizationId,
        parentExecutionId,
        taskId: input.any ? undefined : input.taskId,
        timeoutMs: input.timeoutMs,
      })
      if (!status) {
        return input.taskId && !input.any
          ? toolError(
              'projects/execution-not-found',
              `Task ${input.taskId} is not one of your delegated children.`
            )
          : toolSuccess('No running delegated children to wait for.', {
              delegations: [],
            })
      }

      const formatted = formatDelegationStatusLines(status)
      const { quota } = await fleetCheckIn(client, config.organizationId)
      const reasonLine =
        status.latestTerminalReason &&
        !formatted.includes(status.latestTerminalReason)
          ? status.latestTerminalReason
          : undefined
      return toolSuccess(
        [formatted, reasonLine, quota.text].filter(Boolean).join('\n'),
        { ...status, quota }
      )
    })
  )

  server.registerTool(
    'delegate.cancel',
    {
      description:
        'Stop a worker that 876 launched. A worker you launched yourself, or one T3 Code runs, must be stopped where it runs.',
      inputSchema: z.object({
        taskId: z.string().trim().min(1).describe('Child task id.'),
        reason: z
          .string()
          .trim()
          .min(1)
          .max(1000)
          .optional()
          .describe('Why it is stopped; recorded on the child.'),
      }),
      outputSchema: z.object({}).passthrough(),
      annotations: { ...annotations, destructiveHint: true },
    },
    withToolErrorBoundary(async (input) => {
      const { taskId, reason } = input

      let authority: string | null = null

      try {
        const sessionRes = await client.agentSessions.retrieve(
          config.organizationId,
          taskId
        )
        if (sessionRes.data) {
          authority =
            sessionRes.data.runtime?.authority ??
            sessionRes.data.processAuthority ??
            null
        }
      } catch {
        // ignore
      }

      const daemonClient = await getDaemonClient()
      if (!authority && daemonClient) {
        try {
          const statusRes = await daemonClient.call('status', {})
          const proc = statusRes.processes.find((p) => p.executionId === taskId)
          if (proc) {
            authority = proc.managed ? 'projects' : 'observed'
          }
        } catch {
          // ignore
        }
      }

      if (authority && authority !== 'projects') {
        return toolError(
          'projects/not-process-owner',
          `876 did not start this worker (${authority}), so it cannot stop it. Stop it where it runs (its terminal, T3 Code or its harness).`
        )
      }

      if (!daemonClient) {
        return toolError(
          'projects/daemon-unreachable',
          '876 could not reach its local agent daemon, so it cannot stop this worker. Start it with eight76 daemon start, or stop the worker where it runs.'
        )
      }

      try {
        const cancelRes = await daemonClient.call('cancel', {
          executionId: taskId,
          reason,
        })
        if (cancelRes.cancelled) {
          return toolSuccess(`Cancelled task ${taskId}.`, {
            cancelled: true,
            taskId,
          })
        }
        return toolSuccess(`Task ${taskId} is not running.`, {
          cancelled: false,
          taskId,
        })
      } catch (err) {
        return toolError(
          'projects/daemon-error',
          `The local agent daemon failed: ${err instanceof Error ? err.message : String(err)}. The Brief and child task are recorded; check eight76 daemon status, then retry.`
        )
      }
    })
  )
}
