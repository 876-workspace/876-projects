import { formatFleetContext } from '@876/agent-runtime'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import type { McpServer } from '@modelcontextprotocol/server'
import {
  ensureDaemon,
  formatChildLines,
  type DaemonClient,
} from '@876/projects/agent-daemon'
import {
  agentTypeNameSchema,
  launchRecipeSchema,
  type Brief,
  type DelegationRejectReason,
  type DelegationStatus,
} from '@876/projects'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import {
  buildLaunchRecipe,
  LaunchRecipeError,
  createLaunchProjectsClient,
  daemonEntryOf,
  hostEnvironmentFromProcess,
  launchRexRecipe,
  RexLaunchError,
  REX_UNAVAILABLE_HINT,
  type HostEnvironment,
  readSessionState,
  requestedAgentType,
  launchCheckDeps,
  launchCheckSettings,
  formatLaunchChecks,
  launchProblems,
  refusedAnswer,
  runLaunchCheck,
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
import { fleetCheckIn } from './fleet.js'
import { serviceCredential } from './service-credential.js'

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

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' ? (value as Record<string, unknown>) : {}

/** The reject reason of a Projects refusal code; other failures are not refusals. */
export function rejectReasonForProjectsCode(
  code: string
): DelegationRejectReason | null {
  if (code === 'projects/forbidden' || code === 'projects/unauthorized')
    return 'unauthorized'
  if (code === 'projects/auth-required') return 'invalid-credentials'
  if (code === 'projects/invalid-request' || code === 'projects/invalid-model')
    return 'invalid-config'
  return null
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

/** How long a synchronous wait goes between API reads: doubling to the cap. */
const WAIT_LIST_MIN_MS = 5_000
const WAIT_LIST_MAX_MS = 30_000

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
    items.find(
      (item) =>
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

  // The daemon answers for local workers at once; the API is asked on a
  // backoff (5 s, doubling to 30 s) for remote workers and questions.
  let listDelayMs = WAIT_LIST_MIN_MS
  let listDueAt = Date.now() + listDelayMs
  while (Date.now() - started < timeoutMs) {
    const slice = Math.min(
      5000,
      timeoutMs - (Date.now() - started),
      Math.max(25, listDueAt - Date.now())
    )
    let ended = false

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
          ended = true
          const result = actionable(
            await list({ taskId: event.executionId ?? taskId })
          )
          if (result) return { ...result, waitTimedOut: false }
        }
      } catch {
        // The API poll below still decides; do not spin on a broken daemon.
        await pause(Math.min(1000, slice))
      }
    } else {
      await pause(slice)
    }

    if (!ended && Date.now() < listDueAt) continue
    const result = actionable(await list({ taskId }))
    if (result) return { ...result, waitTimedOut: false }
    listDelayMs = Math.min(WAIT_LIST_MAX_MS, listDelayMs * 2)
    listDueAt = Date.now() + listDelayMs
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
        'Create a pending Execution and return its launch recipe. With runtime rex it also starts the worker (state running); with runtime t3 it only prepares the recipe (state prepared) for you to run yourself.',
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
        type: agentTypeNameSchema
          .optional()
          // TODO(guidance): Parameter description for the orchestrator type on delegate.start.
          .describe(
            "The agent type: implementer, researcher, reviewer, verifier, planner, documenter (or writer), or a custom type of the organization. Without it the Brief's kind decides, and a task is an implementer. orchestrator launches one of its own at the top level, and needs brief or issue."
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
                'Model key or family alias (sol, terra, sonnet). List choices with `eight76 models`. A model neither the catalog nor the tool lists is passed to the tool unchanged, with a warning.'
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
            'Optional launch target: model, effort, harness and account, each optional. Omit to use the configured route for the role.'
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
        runtime: z
          .enum(['rex', 't3'])
          .optional()
          .describe(
            'Where the worker runs: a Rex block or a T3 thread. Omit for the default.'
          ),
        worktree: z
          .boolean()
          .optional()
          .describe('Run the worker in a Git worktree of its own.'),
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
            'Compatibility option. A recipe always returns immediately; use delegate.wait after starting a worker.'
          ),
        timeoutMs: z
          .number()
          .int()
          .min(1)
          .max(1800000)
          .default(600000)
          .describe(
            'Compatibility option for existing callers. Recipe creation returns without waiting for a child.'
          ),
        maxRuntimeMs: z
          .number()
          .int()
          .min(1)
          .optional()
          .describe(
            'Requested worker runtime limit, used to size its credential lifetime.'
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
          .optional()
          .describe(
            "true installs the project's packages first when they are missing, false starts without them; omit it to follow the package install setting."
          ),
        again: z
          .boolean()
          .optional()
          .describe(
            'true starts another attempt on a Brief that already has a live worker.'
          ),
        ignoreUsage: z
          .boolean()
          .optional()
          .describe(
            "true launches although a fresh reading says the account's usage window is used up."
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
      outputSchema: launchRecipeSchema.passthrough(),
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
        const session = await readSessionState(
          client.agentSessions,
          config.organizationId,
          parentExecutionId
        )
        if (session.error?.code === 'agent-sessions/not-found')
          return delegationSessionRequired()
        if (session.error) return toolError(session.error)
        if (session.data.state === 'ended') return delegationSessionRequired()
      }

      const launchType = await requestedAgentType(
        client,
        config.organizationId,
        input.type
      )
      if (!launchType.ok)
        return toolError('projects/invalid-request', launchType.error)

      // Every problem at once, before anything is created; what can be
      // repaired here is repaired.
      const launchCwd = input.cwd ?? process.cwd()
      const checkSettings = await launchCheckSettings(
        client,
        config.organizationId
      )
      const checkApi = { projects: client, organizationId: config.organizationId }
      const checks = await runLaunchCheck(
        {
          cwd: launchCwd,
          machine: { local: true, label: 'this machine' },
          type: launchType.type,
          packages: {
            setting: checkSettings.packageInstall,
            ...(input.install !== undefined ? { flag: input.install } : {}),
          },
          ...(input.target?.harness ? { harness: input.target.harness } : {}),
          ...(input.target?.account ? { account: input.target.account } : {}),
          ...(input.target?.model ? { model: input.target.model } : {}),
          ...(input.brief ? { brief: input.brief } : {}),
          ...(input.issue ? { issue: input.issue } : {}),
          ...(input.again ? { again: true } : {}),
          ...(input.ignoreUsage ? { ignoreUsage: true } : {}),
          ...(launchType.type.parent !== 'none'
            ? {
                queue: {
                  parentExecutionId,
                  limit: checkSettings.maxQueuedLaunches,
                },
              }
            : {}),
          fix: true,
        },
        launchCheckDeps({
          api: checkApi as Parameters<typeof launchCheckDeps>[0]['api'],
          env: host,
          cwd: launchCwd,
          target: input.target ?? {},
        })
      )
      if (launchProblems(checks).length) {
        const answer = refusedAnswer(checks)
        return toolError({
          code: 'projects/launch-refused',
          message: [
            'Nothing was started.',
            ...formatLaunchChecks(checks),
          ].join('\n'),
          details: answer,
        })
      }

      const createRes = await client.delivery.delegations.create(
        config.organizationId,
        {
          parentExecutionId,
          task: input.task,
          briefId: input.brief,
          title: input.title,
          ...(input.type ? { role: input.type } : {}),
          // A type with no parent stands on its own; this session only launched it.
          ...(launchType.type.parent === 'none' ? { independent: true } : {}),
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
        // A refused delegation carries one of the three reject reasons.
        const reason = rejectReasonForProjectsCode(createRes.error.code)
        return toolError(
          reason
            ? {
                ...createRes.error,
                details: { ...asRecord(createRes.error.details), reason },
              }
            : createRes.error
        )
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

      try {
        const recipe = await buildLaunchRecipe({
          api: {
            projects: client,
            organizationId: config.organizationId,
            baseUrl: config.apiUrl,
            userId: config.defaultUserId,
            launch: createLaunchProjectsClient(
              { baseUrl: config.apiUrl, organizationId: config.organizationId },
              { credential: serviceCredential(config) }
            ),
          },
          executionId: created.executionId,
          host,
          cwd: input.cwd,
          runtime: input.runtime,
          worktree: input.worktree,
          maxRuntimeMs: input.maxRuntimeMs,
          ...(input.install !== undefined ? { install: input.install } : {}),
        })
        if (recipe.runtime === 'rex') {
          const started = await launchRexRecipe({
            projects: client,
            organizationId: config.organizationId,
            homeDir: host.homeDir,
            executionId: recipe.executionId,
            label: recipe.label,
            cwd: recipe.cwd,
            command: recipe.command,
            envFile: recipe.envFile,
            after: recipe.after,
          })
          const { machines, quota, fleetContext } = await fleetCheckIn(
            client,
            config.organizationId
          )
          const bindingPending = !started.bindingRecorded
          const summary = `Started ${recipe.route.harness}/${recipe.route.model} in Rex block ${started.blockRef} on Brief ${briefKey} as task ${created.taskId}. You will get a notice when it finishes.${bindingPending ? ` Projects has not recorded the runtime binding yet (${started.bindingError}); the worker is running.` : ''}`
          return toolSuccess(
            [
              summary,
              ...recipe.warnings.map((warning) => `Warning: ${warning}`),
              JSON.stringify(recipe, null, 2),
              machines,
              quota.text,
              formatFleetContext(fleetContext),
            ]
              .filter(Boolean)
              .join('\n'),
            {
              ...recipe,
              ok: true,
              state: 'started',
              reason: null,
              checks,
              recipeChecks: recipe.checks,
              bindingPending,
              runtimeBinding: {
                provider: 'rex',
                authority: 'projects',
                runtimeStatus: 'running',
                threadRef: started.blockRef,
                ...(started.pid ? { pid: started.pid } : {}),
                ...(started.machineId ? { machineId: started.machineId } : {}),
                metadata: { rexRef: started.blockRef },
              },
              fleetContext,
            }
          )
        }
        const { machines, quota, fleetContext } = await fleetCheckIn(
          client,
          config.organizationId
        )
        return toolSuccess(
          [
            ...recipe.warnings.map((warning) => `Warning: ${warning}`),
            JSON.stringify(recipe, null, 2),
            machines,
            quota.text,
            formatFleetContext(fleetContext),
          ]
            .filter(Boolean)
            .join('\n'),
          { ...recipe, state: 'prepared', fleetContext }
        )
      } catch (error) {
        if (error instanceof LaunchRecipeError)
          return toolError({
            code: mapDaemonPreflightCode(error.code),
            message: error.message,
            details: { reason: error.reason },
          })
        if (error instanceof RexLaunchError)
          return toolError(
            `projects/${error.kind}`,
            error.kind === 'rex-unavailable'
              ? `${error.message} ${REX_UNAVAILABLE_HINT}`
              : error.message
          )
        throw error
      }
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
      if (input.taskId) {
        const record =
          items.find((item) => item.taskId === input.taskId) ?? items[0]
        if (!record)
          return toolError(
            'projects/execution-not-found',
            `Task ${input.taskId} is not one of your delegated children. Read any Execution with projects_read resource execution action get.`
          )
        return toolSuccess(formatDelegationStatusLines(record), {
          delegation: record,
          delegations: [record],
        })
      }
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
          .describe(
            'Return when any of your children finishes or needs an answer.'
          ),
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
        const sessionRes = await readSessionState(
          client.agentSessions,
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
