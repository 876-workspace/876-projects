import { spawn } from 'node:child_process'
import type {
  Execution,
  HarnessSession,
  Run,
  Issue,
  Result,
} from '@876/projects'
import type { ProjectsOperatorClient } from '@876/projects/operator'
import { presenceFailureCodeSchema } from '@876/projects/contracts'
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
): Promise<HarnessSession | null> {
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
  return session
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
  isActive: () => boolean = () => true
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
    const session = await readOwnedActiveSession(
      client,
      config,
      env,
      lifetime,
      reportWarning
    )
    if (!session) {
      if (!stopped && !lifetime.aborted) onLeaseLost?.('claim')
      return
    }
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
  // Execution-finalization ownership and observation authority are separate
  // concepts. A wrapper may finish only the execution it registered and owns.
  // When the host supplies pre-existing lineage IDs (for example an
  // interactive root's session and execution), the wrapper must never
  // terminate that execution merely because the wrapped child exited — but it
  // may still observe the supplied lineage. Lineage validity is enforced
  // inside startProcessPresence; invalid lineage is refused there.
  const claimsProcessOwnership =
    !env.PROJECTS_EXECUTION_ID && !env.PROJECTS_HARNESS_SESSION_ID
  if (
    dependencies.client &&
    dependencies.config &&
    claimsProcessOwnership &&
    env.PROJECTS_RUN_ID &&
    env.PROJECTS_HARNESS_KEY
  ) {
    try {
      env = await registerProcessExecution(
        dependencies.client,
        dependencies.config,
        env
      )
    } catch {
      safeWarning(warn, 'identity')
    }
  }
  const ownsExecutionLifecycle =
    claimsProcessOwnership &&
    Boolean(env.PROJECTS_EXECUTION_ID) &&
    Boolean(env.PROJECTS_HARNESS_SESSION_ID)
  const mayObserveExecution =
    Boolean(env.PROJECTS_EXECUTION_ID) &&
    Boolean(env.PROJECTS_HARNESS_SESSION_ID)
  let child: ChildLike
  try {
    child = spawnChild(command, args, {
      stdio: 'inherit',
      shell: false,
      env: childEnvironment(env),
    })
  } catch {
    safeWarning(warn, 'command')
    if (dependencies.client && dependencies.config && ownsExecutionLifecycle) {
      try {
        await finishProcessExecution(
          dependencies.client,
          dependencies.config,
          env,
          127
        )
      } catch {
        safeWarning(warn, 'identity')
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
      safeWarning(warn, 'command')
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
      safeWarning(warn, 'refresh')
    }
  }
  return exitCode
}
