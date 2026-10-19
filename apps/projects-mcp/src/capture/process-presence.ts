import { spawn } from 'node:child_process'
import { basename } from 'node:path'
import type {
  Execution,
  HarnessSession,
  Run,
  Issue,
  Result,
} from '@876/projects'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { presenceFailureCodeSchema } from '@876/projects/contracts'
import { observedExecutionLease } from '@876/projects/guidance'
import type { Config } from '../config'
import {
  appendPresenceBaseline,
  type PresenceBaselineEvent,
} from './presence-baseline'
import { recordSessionPresenceFailure } from './session-presence'
import {
  registerProcessExecution,
  finishProcessExecution,
  type ProcessRegistrationClient,
} from './process-registration'

const PRESENCE_INTERVAL_MS = 25_000
const PRESENCE_RETRY_MS = 5_000
const REQUEST_TIMEOUT_MS = 5_000
const PRIVATE_PROJECTS_ENV_KEYS = [
  'API_876_SECRET_KEY',
  'API_INTERNAL_KEY',
  'INTERNAL_API_KEY',
  'PROJECTS_CAPTURE_TOKEN',
  'PROJECTS_INTERNAL_KEY',
] as const

type SessionResource = Pick<
  ProjectsOperatorClient['delivery']['sessions'],
  'retrieve' | 'beginPresence' | 'renewPresence' | 'recordPresenceFailure'
>
type ExecutionResource = Pick<
  ProjectsOperatorClient['delivery']['executions'],
  'retrieve'
>
type RunResource = Pick<ProjectsOperatorClient['delivery']['runs'], 'retrieve'>
type IssueResource = Pick<ProjectsOperatorClient['issues'], 'retrieve'>

export type ProcessPresenceClient = {
  delivery: {
    sessions: SessionResource
    executions: ExecutionResource
    runs: RunResource
  }
  issues: IssueResource
}

type PresenceEnvironment = Record<string, string | undefined>
type WarningCode = 'config' | 'identity' | 'lookup' | 'refresh' | 'command'
type LeaseLossReason = 'claim' | 'renewal'

/**
 * Exit code when a managed command is denied for lack of admission. The AI
 * session itself continues: repair the presence failure, verify the lease,
 * and retry the command. Mirrors sysexits EX_TEMPFAIL (retryable).
 */
export const ADMISSION_DENIED_EXIT_CODE = 75

const CONTROL_PLANE_HARNESSES = new Set([
  'claude',
  'codex',
  'opencode',
  'cline',
  'gemini',
])

/**
 * Repair/status entrypoints that must stay runnable while unadmitted so the
 * agent can heal presence. Matched by exact argv only: the wrapper spawns
 * without a shell, so compound commands never reach this check, and anything
 * merely starting with a repair verb is denied like any other mutation.
 */
export function isControlPlaneCommand(
  command: string,
  args: string[]
): boolean {
  const binary = basename(command)
  if (binary === '876-projects-doctor' && args.length === 0) return true
  if (binary !== '876') return false
  if (args.length === 2 && args[0] === 'mcp')
    return args[1] === 'discover' || args[1] === 'doctor' || args[1] === 'sync'
  return (
    args.length === 3 &&
    args[0] === 'mcp' &&
    args[1] === 'ensure' &&
    CONTROL_PLANE_HARNESSES.has(args[2]!)
  )
}

function safeWarning(warn: (message: string) => void, code: WarningCode) {
  warn(`[876 Projects presence] ${code}; command continues.`)
}

function requestSignal(lifetime: AbortSignal) {
  return AbortSignal.any([lifetime, AbortSignal.timeout(REQUEST_TIMEOUT_MS)])
}

function readId(env: PresenceEnvironment, key: string) {
  const value = env[key]?.trim()
  return value ? value : null
}

async function readOwnedActiveSession(
  client: ProcessPresenceClient,
  config: Config,
  env: PresenceEnvironment,
  lifetime: AbortSignal,
  warn: (message: string) => void
): Promise<{ session: HarnessSession; execution: Execution } | null> {
  const sessionId = readId(env, 'PROJECTS_HARNESS_SESSION_ID')
  const executionId = readId(env, 'PROJECTS_EXECUTION_ID')
  if (!sessionId || !executionId) {
    safeWarning(warn, 'identity')
    return null
  }

  let sessionResult: Result<HarnessSession>
  let executionResult: Result<Execution>
  try {
    const signal = requestSignal(lifetime)
    ;[sessionResult, executionResult] = await Promise.all([
      client.delivery.sessions.retrieve(config.organizationId, sessionId, {
        signal,
      }),
      client.delivery.executions.retrieve(config.organizationId, executionId, {
        signal,
      }),
    ])
  } catch {
    if (!lifetime.aborted) safeWarning(warn, 'lookup')
    return null
  }
  if (sessionResult.error || executionResult.error) {
    safeWarning(warn, 'lookup')
    return null
  }

  const session = sessionResult.data
  const execution = executionResult.data
  if (
    session.id !== sessionId ||
    session.status !== 'active' ||
    !session.sourceRef?.trim() ||
    !session.projectId ||
    execution.id !== executionId ||
    execution.status !== 'running' ||
    execution.harnessSessionId !== session.id ||
    (readId(env, 'PROJECTS_RUN_ID') !== null &&
      execution.runId !== readId(env, 'PROJECTS_RUN_ID'))
  ) {
    safeWarning(warn, 'identity')
    return null
  }

  let runResult: Result<Run>
  try {
    runResult = await client.delivery.runs.retrieve(
      config.organizationId,
      execution.runId,
      { signal: requestSignal(lifetime) }
    )
  } catch {
    if (!lifetime.aborted) safeWarning(warn, 'lookup')
    return null
  }
  if (runResult.error) {
    safeWarning(warn, 'lookup')
    return null
  }
  const run = runResult.data
  const expectedProjectId = readId(env, 'PROJECTS_PROJECT_ID')
  if (
    run.id !== execution.runId ||
    run.projectId !== session.projectId ||
    (expectedProjectId !== null && run.projectId !== expectedProjectId)
  ) {
    safeWarning(warn, 'identity')
    return null
  }

  let issueResult: Result<Issue>
  try {
    issueResult = await client.issues.retrieve(
      config.organizationId,
      run.issueId,
      { signal: requestSignal(lifetime) }
    )
  } catch {
    if (!lifetime.aborted) safeWarning(warn, 'lookup')
    return null
  }
  if (issueResult.error) {
    safeWarning(warn, 'lookup')
    return null
  }
  if (
    issueResult.data.id !== run.issueId ||
    issueResult.data.projectId !== run.projectId
  ) {
    safeWarning(warn, 'identity')
    return null
  }
  return { session, execution }
}

/**
 * Keep only a validated, pre-existing harness session fresh while this process
 * owns a child command. Validation and refresh calls are bounded, serialized,
 * and stopped when the child exits.
 */
export function startProcessPresence(
  client: ProcessPresenceClient,
  config: Config,
  env: PresenceEnvironment,
  lifetime: AbortSignal,
  warn: (message: string) => void = (message) =>
    process.stderr.write(`${message}\n`),
  onLeaseLost?: (reason: LeaseLossReason) => void,
  isActive: () => boolean = () => true,
  onObserved?: () => void
): () => void {
  let stopped = false
  let refreshing = false
  let warnedRefresh = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let recordedFailure = false
  const reportWarning = (message: string) => {
    warn(message)
    if (recordedFailure || lifetime.aborted) return
    recordedFailure = true
    // Persist one safe diagnostic even when validation failed before lease creation.
    void (async () => {
      const sessionId = readId(env, 'PROJECTS_HARNESS_SESSION_ID')
      if (!sessionId) return
      const recorded = await recordSessionPresenceFailure(
        client.delivery.sessions,
        config.organizationId,
        sessionId,
        presenceFailureCodeSchema.parse(message.split('] ')[1]?.split(';')[0]),
        requestSignal(lifetime)
      )
      if (!recorded)
        warn(
          '[876 Projects presence] diagnostic unavailable; command continues.'
        )
    })().catch(() =>
      warn('[876 Projects presence] diagnostic unavailable; command continues.')
    )
  }

  const stop = () => {
    stopped = true
    if (timer) clearTimeout(timer)
    timer = undefined
  }

  const warnRefreshOnce = (reason = 'transport') => {
    if (warnedRefresh) return
    warnedRefresh = true
    reportWarning(
      `[876 Projects presence] refresh; reason=${reason}; command continues.`
    )
  }

  const initialize = async () => {
    const owned = await readOwnedActiveSession(
      client,
      config,
      env,
      lifetime,
      reportWarning
    )
    if (!owned) {
      if (!stopped && !lifetime.aborted) onLeaseLost?.('claim')
      return
    }
    const session = owned.session
    if (stopped || lifetime.aborted) return
    if (!isActive()) {
      onLeaseLost?.('claim')
      return
    }

    const executionId = readId(env, 'PROJECTS_EXECUTION_ID')!
    const harnessKey = session.harnessKey ?? null
    const baseline = (
      event: PresenceBaselineEvent,
      durationMs: number,
      success: boolean,
      detail?: string
    ) =>
      appendPresenceBaseline(env, {
        version: 1,
        at: Math.floor(Date.now() / 1000),
        harnessSessionId: session.id,
        executionId,
        harnessKey,
        event,
        durationMs,
        success,
        ...(detail ? { detail } : {}),
      })

    const claimStarted = Date.now()
    const lease = await client.delivery.sessions.beginPresence(
      config.organizationId,
      session.id,
      executionId,
      { signal: requestSignal(lifetime) }
    )
    void baseline(
      'presence.claim',
      Date.now() - claimStarted,
      lease.error === null,
      lease.error?.code
    )
    if (lease.error) {
      warnRefreshOnce()
      onLeaseLost?.('claim')
      return
    }
    onObserved?.()

    const refresh = async () => {
      if (stopped || lifetime.aborted || refreshing || !isActive()) return
      refreshing = true
      let delay = PRESENCE_INTERVAL_MS
      const renewStarted = Date.now()
      try {
        const result = await client.delivery.sessions.renewPresence(
          config.organizationId,
          session.id,
          lease.data.token,
          { signal: requestSignal(lifetime) }
        )
        if (result.error) {
          if (result.error.code === 'projects/execution-terminal') {
            stop()
            return
          }
          const rejected = [
            'projects/execution-session-invalid',
            'projects/harness-session-not-found',
            'projects/execution-not-found',
            'projects/unauthorized',
            'projects/forbidden',
          ].includes(result.error.code)
          const reason = rejected
            ? 'lease-rejected'
            : result.error.code === 'network/offline'
              ? 'network-offline'
              : 'service-unavailable'
          void baseline(
            'presence.renew',
            Date.now() - renewStarted,
            false,
            reason
          )
          warnRefreshOnce(reason)
          if (rejected) {
            stop()
            onLeaseLost?.('renewal')
          } else {
            // A transport failure does not revoke the capability. Reclaiming
            // would be refused until this still-owned lease expires.
            delay = PRESENCE_RETRY_MS
          }
        } else {
          void baseline('presence.renew', Date.now() - renewStarted, true)
        }
      } catch {
        if (!lifetime.aborted) warnRefreshOnce()
        void baseline(
          'presence.renew',
          Date.now() - renewStarted,
          false,
          'transport'
        )
        delay = PRESENCE_RETRY_MS
      } finally {
        refreshing = false
        if (!stopped && !lifetime.aborted && isActive()) {
          timer = setTimeout(() => void refresh(), delay)
          timer.unref()
        }
      }
    }

    await refresh()
  }

  void initialize().catch(() => {
    if (!stopped && !lifetime.aborted) {
      safeWarning(reportWarning, 'lookup')
      onLeaseLost?.('claim')
    }
  })
  return stop
}

type ChildLike = {
  once(event: 'error', listener: (error: Error) => void): unknown
  once(
    event: 'close',
    listener: (code: number | null, signal: NodeJS.Signals | null) => void
  ): unknown
  kill(signal?: NodeJS.Signals): boolean
}
type SpawnChild = (
  command: string,
  args: string[],
  options: { stdio: 'inherit'; shell: false; env: NodeJS.ProcessEnv }
) => ChildLike
type SignalSource = {
  on(signal: NodeJS.Signals, listener: () => void): unknown
  off(signal: NodeJS.Signals, listener: () => void): unknown
}

function childEnvironment(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const childEnv = { ...env }
  for (const key of PRIVATE_PROJECTS_ENV_KEYS) delete childEnv[key]
  return childEnv
}

const CHILD_SIGNALS: NodeJS.Signals[] = [
  'SIGINT',
  'SIGTERM',
  'SIGHUP',
  'SIGQUIT',
]
const SIGNAL_EXIT_CODES: Partial<Record<NodeJS.Signals, number>> = {
  SIGHUP: 129,
  SIGINT: 130,
  SIGQUIT: 131,
  SIGTERM: 143,
}

/** Spawn without a shell and forward wrapper signals to the owned child. */
export async function runChildCommand(
  command: string,
  args: string[],
  dependencies: {
    client?: ProcessPresenceClient & ProcessRegistrationClient
    config?: Config
    env?: NodeJS.ProcessEnv
    warn?: (message: string) => void
    spawnChild?: SpawnChild
    signals?: SignalSource
    presenceStarter?: typeof startProcessPresence
  } = {}
): Promise<number> {
  let env = dependencies.env ?? process.env
  const warn =
    dependencies.warn ?? ((message) => process.stderr.write(`${message}\n`))
  const spawnChild = dependencies.spawnChild ?? spawn
  // A child command cannot prove that an existing interactive execution is
  // working. Native observation owns that lifecycle, including idle and stop.
  // Managed commands run only while admission holds: lineage verified (or
  // freshly registered with wrapper-owned observation) and a live observed
  // lease covering the execution. Without admission the wrapper denies the
  // spawn, records the diagnostic, and emits the repair the agent must
  // perform; the AI session itself continues and retries after repairing.
  // Only exact control-plane argv (repair/status entrypoints) runs unadmitted.
  // The unmanaged generic process-runner path stays outside Projects admission.
  const client = dependencies.client
  const config = dependencies.config
  const claimsProcessOwnership =
    !env.PROJECTS_EXECUTION_ID && !env.PROJECTS_HARNESS_SESSION_ID
  const wantsRegistration =
    claimsProcessOwnership &&
    Boolean(env.PROJECTS_RUN_ID) &&
    Boolean(env.PROJECTS_HARNESS_KEY)
  const managed = !claimsProcessOwnership || wantsRegistration
  const controlPlane = isControlPlaneCommand(command, args)
  const deny = async (
    code: WarningCode | 'native-observation',
    detail: string
  ): Promise<number> => {
    warn(
      `[876 Projects presence] ${code}; managed command denied and not spawned. PRESENCE REPAIR REQUIRED: ${detail}`
    )
    const sessionId =
      client && config ? readId(env, 'PROJECTS_HARNESS_SESSION_ID') : null
    if (client && config && sessionId) {
      try {
        await recordSessionPresenceFailure(
          client.delivery.sessions,
          config.organizationId,
          sessionId,
          code,
          AbortSignal.timeout(5000)
        )
      } catch {
        // Diagnostics are best-effort; the repair directive stands regardless.
      }
    }
    return ADMISSION_DENIED_EXIT_CODE
  }
  let denial: {
    code: WarningCode | 'native-observation'
    detail: string
  } | null = null
  if (managed && (!client || !config))
    denial = {
      code: 'config',
      detail:
        'operator configuration is missing or invalid; restore configuration, verify the lease, and repair before continuing work.',
    }
  else if (wantsRegistration && client && config) {
    try {
      env = await registerProcessExecution(client, config, env)
    } catch {
      // Unregistered below: one directive covers failed and partial lineage.
    }
  }
  const ownsExecutionLifecycle =
    claimsProcessOwnership &&
    Boolean(env.PROJECTS_EXECUTION_ID) &&
    Boolean(env.PROJECTS_HARNESS_SESSION_ID)
  const mayObserveExecution = ownsExecutionLifecycle
  if (!claimsProcessOwnership && client && config) {
    const owned = await readOwnedActiveSession(
      client,
      config,
      env,
      AbortSignal.timeout(15000),
      warn
    )
    if (!owned) {
      denial = {
        code: 'identity',
        detail:
          'execution lineage could not be verified; check the lineage, verify the lease, and repair before continuing work.',
      }
    } else {
      const lease = observedExecutionLease(
        owned.execution,
        owned.session,
        Math.floor(Date.now() / 1000)
      )
      if (lease.state !== 'live')
        denial = {
          code: 'native-observation',
          detail: `no observed lease covers execution ${owned.execution.id}; attach the native-session companion for this session, verify with delivery_live_scopes_list, and repair before continuing work.`,
        }
      else
        warn(
          '[876 Projects presence] native lifecycle observation owns this execution; running under the observed lease.'
        )
    }
  } else if (managed && !ownsExecutionLifecycle && client && config) {
    denial = {
      code: 'identity',
      detail:
        'process execution could not be registered; supply PROJECTS_RUN_ID and PROJECTS_HARNESS_KEY or diagnose with 876 mcp doctor, verify the lease, and repair before continuing work.',
    }
  }
  if (denial) {
    if (controlPlane) {
      warn(
        `[876 Projects presence] control-plane command runs without admission (${denial.code}); repair presence before running managed commands.`
      )
    } else {
      return deny(denial.code, denial.detail)
    }
  }
  let child: ChildLike
  try {
    child = spawnChild(command, args, {
      stdio: 'inherit',
      shell: false,
      env: childEnvironment(env),
    })
  } catch {
    warn('[876 Projects presence] command; command failed to start.')
    if (dependencies.client && dependencies.config && ownsExecutionLifecycle) {
      try {
        await finishProcessExecution(
          dependencies.client,
          dependencies.config,
          env,
          127
        )
      } catch {
        warn(
          '[876 Projects presence] identity; exit reconciliation unavailable.'
        )
      }
    }
    return 127
  }

  const lifetime = new AbortController()
  let stopPresence: () => void = () => {}
  if (dependencies.client && dependencies.config && mayObserveExecution) {
    const starter = dependencies.presenceStarter ?? startProcessPresence
    stopPresence = starter(
      dependencies.client,
      dependencies.config,
      env,
      lifetime.signal,
      warn
    )
  }

  const signalSource = dependencies.signals ?? process
  let receivedSignal: NodeJS.Signals | null = null
  const forwarders = new Map<NodeJS.Signals, () => void>()
  for (const signal of CHILD_SIGNALS) {
    const forward = () => {
      receivedSignal = signal
      child.kill(signal)
    }
    forwarders.set(signal, forward)
    signalSource.on(signal, forward)
  }

  const exitCode = await new Promise<number>((resolve) => {
    let settled = false
    const finish = (code: number) => {
      if (settled) return
      settled = true
      resolve(code)
    }
    child.once('error', () => {
      warn('[876 Projects presence] command; command failed to start.')
      finish(127)
    })
    child.once(
      'close',
      (code: number | null, signal: NodeJS.Signals | null) => {
        finish(
          code ??
            (signal ? SIGNAL_EXIT_CODES[signal] : undefined) ??
            (receivedSignal ? SIGNAL_EXIT_CODES[receivedSignal] : undefined) ??
            1
        )
      }
    )
  })

  for (const [signal, forward] of forwarders) signalSource.off(signal, forward)
  lifetime.abort()
  stopPresence()
  if (dependencies.client && dependencies.config && ownsExecutionLifecycle) {
    try {
      await finishProcessExecution(
        dependencies.client,
        dependencies.config,
        env,
        exitCode
      )
    } catch {
      warn('[876 Projects presence] refresh; exit reconciliation unavailable.')
    }
  }
  return exitCode
}
