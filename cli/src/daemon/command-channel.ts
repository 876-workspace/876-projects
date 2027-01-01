import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import type {
  CancelDaemonCommand,
  DelegateStartDaemonCommand,
  HeavyJobDaemonCommand,
} from '@876/projects/agent-daemon'

import type { MachineCommand } from '@876/projects'

import { resumeEnv } from './child-env.js'
import { abortableSleep } from './dependency-wait.js'
import type { DaemonApi, DaemonCommand } from './api.js'
import type { DelegateStartAnswer } from './delegate-start.js'
import type { RemoteHeavyJobOutcome } from './remote-job.js'
import {
  CAPABILITIES_TTL_MS,
  COMMAND_POLL_MIN_MS,
  REPORT_MIN_INTERVAL_MS,
  createPollBackoff,
} from './poll-backoff.js'

/**
 * Idle polls back off from 15 s to 60 s; any command or local activity resets
 * to 15 s. Work started on this machine reaches the daemon over its socket and
 * never waits for a poll. Work and cancels from elsewhere wait at most 60 s.
 * Delegate admission treats a daemon as polling for
 * REMOTE_DAEMON_POLL_STALE_SECONDS, which stays above the longest interval.
 */
export { POLL_MAX_MS as COMMAND_POLL_MAX_MS } from './poll-backoff.js'

type RuntimeCapabilitiesLike = Awaited<
  ReturnType<NonNullable<DaemonApi['capabilities']>>
>

export type ResumeCommand = Extract<DaemonCommand, { kind: 'resume' }>
export type ResumeLauncher = (command: ResumeCommand) => Promise<boolean>
export type HeavyJobRunner = (
  command: HeavyJobDaemonCommand,
  signal: AbortSignal,
  onStarted: () => Promise<void>
) => Promise<RemoteHeavyJobOutcome>
export type DelegateStartRunner = (
  command: DelegateStartDaemonCommand
) => Promise<DelegateStartAnswer>
export type CancelExecutionRunner = (
  command: CancelDaemonCommand
) => Promise<boolean>

const ENDED_EXECUTION_STATUSES = new Set([
  'canceled',
  'cancelled',
  'completed',
  'failed',
])

function isSessionEndedOrCancelled(session: {
  state?: string | null
  endedAt?: string | null
  outcome?: string | null
  processStatus?: string | null
  status?: string | null
}): boolean {
  if (session.state === 'ended') return true
  if (session.endedAt != null) return true
  if (session.outcome != null) return true
  if (session.processStatus === 'cancelled') return true
  if (session.status && ENDED_EXECUTION_STATUSES.has(session.status))
    return true
  return false
}

async function isExecutionEndedOrCancelled(
  api: DaemonApi,
  executionId: string
): Promise<boolean> {
  if (typeof api.sessionLookup === 'function') {
    const lookup = await api.sessionLookup(executionId).catch(() => null)
    if (lookup?.status === 'not_found') return true
    if (lookup?.status === 'found')
      return isSessionEndedOrCancelled(lookup.session)
    return false
  }
  if (typeof api.session === 'function') {
    const session = await api.session(executionId).catch(() => undefined)
    if (session) return isSessionEndedOrCancelled(session)
    return false
  }
  return false
}

async function skipEndedCommand(
  api: DaemonApi,
  machineId: string,
  command: DaemonCommand,
  executionId: string,
  log: (message: string) => void
): Promise<void> {
  log(
    `skipping command ${command.id}: execution ${executionId} is already ended or cancelled`
  )
  await api.ackCommand?.(command.id).catch(() => false)
  if (command.kind === 'delegate_start') {
    await api
      .reportCommandResult?.(command.id, {
        machineId,
        status: 'cancelled',
        error: 'Execution is already ended or cancelled.',
      })
      .catch(() => false)
  }
}

/** Between polls while a start is in hand, so that its cancel arrives at once. */
export const STARTING_POLL_MS = 1_500
const RESULT_RETRY_MIN_MS = 1_000
const RESULT_RETRY_MAX_MS = 60_000
/** A start can outlast its command; its result is still tried for this long. */
const RESULT_RETRY_FLOOR_MS = 60_000

type WorkCommand = HeavyJobDaemonCommand | DelegateStartDaemonCommand

/**
 * Command channel polling `GET /delivery/daemon/commands?machineId=…`.
 * `resume` commands execute only when `remoteContinue` is enabled; `heavy_job`,
 * `delegate_start` and `cancel` commands execute whenever their runner is configured.
 * Starts and heavy jobs run one after another; a cancel never waits for them.
 */
export function startCommandChannel(options: {
  api: () => DaemonApi | null
  machineId: string
  ownsLock?: () => Promise<boolean>
  isDraining?: () => boolean
  prepare?: () => Promise<void>
  launchResume: ResumeLauncher
  runHeavyJob?: HeavyJobRunner
  startDelegation?: DelegateStartRunner
  cancelExecution?: CancelExecutionRunner
  log: (message: string) => void
  /** Fixed delay between polls; overrides the idle backoff (tests). */
  intervalMs?: number
  /**
   * Changes whenever local work starts, ends or changes. A different value
   * from the last poll resets the backoff to 15 s.
   */
  activitySignature?: () => string
  now?: () => number
}) {
  const backoff = createPollBackoff({ minMs: COMMAND_POLL_MIN_MS })
  const nowMs = options.now ?? Date.now
  let lastActivity: string | undefined
  let capabilities: {
    at: number
    value: RuntimeCapabilitiesLike | null
  } | null = null
  const controller = new AbortController()
  let running = false
  let inFlight: Promise<void> | null = null
  async function dropEndedCommands(): Promise<number> {
    if (controller.signal.aborted) return 0
    const api = options.api()
    if (!api?.commands || !api.ackCommand) return 0
    const commands = await api
      .commands(options.machineId, controller.signal)
      .catch(() => null)
    let dropped = 0
    for (const command of commands ?? []) {
      if (controller.signal.aborted) break
      if (command.kind !== 'resume' && command.kind !== 'delegate_start')
        continue
      const executionId =
        command.kind === 'delegate_start'
          ? command.payload.executionId || command.executionId
          : command.executionId
      if (!executionId) continue
      if (await isExecutionEndedOrCancelled(api, executionId)) {
        await skipEndedCommand(
          api,
          options.machineId,
          command,
          executionId,
          options.log
        )
        dropped++
      }
    }
    return dropped
  }
  /** Starts and heavy jobs, in the order they arrived. */
  let work: Promise<void> = Promise.resolve()
  const inHand = new Set<string>()
  let starting = 0

  /**
   * Reports a command's result. A report that fails is tried again with growing
   * pauses, apart from the other commands, until the command expires.
   */
  async function reportResult(
    api: DaemonApi,
    command: { id: string; expiresAt?: number },
    input: Parameters<NonNullable<DaemonApi['reportCommandResult']>>[1]
  ): Promise<void> {
    const send = async (target: DaemonApi) =>
      (await target
        .reportCommandResult?.(command.id, input)
        .catch(() => false)) !== false
    if (await send(api)) return
    options.log(`command ${command.id} result could not be reported`)
    const until = Math.max(
      (command.expiresAt ?? 0) * 1000,
      nowMs() + RESULT_RETRY_FLOOR_MS
    )
    void (async () => {
      let pause = RESULT_RETRY_MIN_MS
      while (nowMs() < until) {
        await abortableSleep(
          Math.min(pause, until - nowMs()),
          controller.signal
        )
        if (controller.signal.aborted) return
        const current = options.api()
        if (current && (await send(current))) return
        pause = Math.min(pause * 2, RESULT_RETRY_MAX_MS)
      }
      options.log(
        `command ${command.id} expired before its result was reported`
      )
    })().catch((error: unknown) =>
      options.log(`command ${command.id}: ${String(error)}`)
    )
  }

  async function acknowledge(api: DaemonApi, commandId: string) {
    const acked = await api.ackCommand!(commandId)
    if (!acked) options.log(`command ${commandId} could not be acknowledged`)
    return acked
  }

  async function runCancel(api: DaemonApi, command: CancelDaemonCommand) {
    if (!options.cancelExecution) return
    if (!(await acknowledge(api, command.id))) return
    let cancelled = false
    let cancelError: string | undefined
    try {
      cancelled = await options.cancelExecution(command)
    } catch (error) {
      cancelError = error instanceof Error ? error.message : String(error)
    }
    await reportResult(api, command, {
      machineId: options.machineId,
      status: cancelError ? 'failed' : 'succeeded',
      exitCode: cancelError ? 1 : 0,
      busy: false,
      ...(cancelError ? { error: cancelError.slice(0, 1_000) } : {}),
      delegation: {
        cancelled,
        executionId: command.payload.executionId,
      },
    })
  }

  async function runStart(api: DaemonApi, command: DelegateStartDaemonCommand) {
    if (!options.startDelegation) return
    const executionId = command.payload.executionId || command.executionId
    if (executionId && (await isExecutionEndedOrCancelled(api, executionId))) {
      await skipEndedCommand(
        api,
        options.machineId,
        command,
        executionId,
        options.log
      )
      return
    }
    if (!(await acknowledge(api, command.id))) return
    let started: DelegateStartAnswer
    try {
      started = await options.startDelegation(command)
    } catch (error) {
      started = {
        ok: false,
        executionId: command.payload.executionId,
        kind: 'recipe-failed',
        error: error instanceof Error ? error.message : String(error),
      }
    }
    await reportResult(api, command, {
      machineId: options.machineId,
      status: started.ok ? 'succeeded' : 'failed',
      exitCode: started.ok ? 0 : 1,
      busy: started.ok && started.state === 'queued',
      ...(started.ok ? {} : { error: started.error.slice(0, 1_000) }),
      delegation: started as unknown as Record<string, unknown>,
    })
  }

  async function runJob(api: DaemonApi, command: HeavyJobDaemonCommand) {
    if (!options.runHeavyJob) return
    if (!(await acknowledge(api, command.id))) return
    let outcome: RemoteHeavyJobOutcome
    try {
      outcome = await options.runHeavyJob(
        command,
        controller.signal,
        async () => {
          await api
            .reportCommandResult?.(command.id, {
              machineId: options.machineId,
              status: 'running',
            })
            .catch(() => false)
        }
      )
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      outcome = {
        status: 'failed',
        exitCode: 1,
        busy: false,
        outputTail: '',
        worktreeRemoved: false,
        error: message.slice(0, 1_000),
      }
    }
    await reportResult(api, command, {
      machineId: options.machineId,
      status: outcome.status,
      exitCode: outcome.exitCode,
      busy: outcome.busy,
      outputTail: outcome.outputTail,
      worktreeRemoved: outcome.worktreeRemoved,
      ...(outcome.error ? { error: outcome.error } : {}),
    })
  }

  /** Queues a start or a job behind the ones in hand; a repeat is ignored. */
  function enqueue(api: DaemonApi, command: WorkCommand): Promise<void> | null {
    if (inHand.has(command.id)) return null
    inHand.add(command.id)
    const isStart = command.kind === 'delegate_start'
    if (isStart) starting++
    work = work
      .then(async () => {
        if (controller.signal.aborted) return
        if (command.kind === 'delegate_start') await runStart(api, command)
        else await runJob(api, command)
      })
      .catch((error: unknown) =>
        options.log(
          `command channel: ${error instanceof Error ? error.message : String(error)}`
        )
      )
      .finally(() => {
        inHand.delete(command.id)
        if (isStart) starting--
      })
    return work
  }

  /** One poll. It returns when the commands are handed over, not done. */
  async function poll(): Promise<Promise<void>[]> {
    const jobs: Promise<void>[] = []
    if (running) return jobs
    running = true
    const run = (async () => {
      try {
        if (options.ownsLock && !(await options.ownsLock())) return
        // The quick polls during a start only look for its cancel.
        if (!starting) await options.prepare?.()
        if (controller.signal.aborted) return
        const api = options.api()
        if (options.isDraining?.()) return
        if (!api?.commands || !api.ackCommand) return
        // Capabilities change rarely. A failed read is retried after a minute.
        if (
          !capabilities ||
          nowMs() - capabilities.at >=
            (capabilities.value ? CAPABILITIES_TTL_MS : REPORT_MIN_INTERVAL_MS)
        )
          capabilities = {
            at: nowMs(),
            value: (await api.capabilities?.().catch(() => null)) ?? null,
          }
        const caps = capabilities.value
        const remoteContinue = Boolean(caps?.remoteContinue)
        if (
          !remoteContinue &&
          !options.runHeavyJob &&
          !options.startDelegation &&
          !options.cancelExecution
        )
          return
        const commands = await api.commands(
          options.machineId,
          controller.signal
        )
        if (commands?.length && options.ownsLock && !(await options.ownsLock()))
          return
        if (commands?.some((command) => !inHand.has(command.id)))
          backoff.reset()
        for (const command of commands ?? []) {
          if (controller.signal.aborted) break
          if (command.kind === 'cancel') {
            await runCancel(api, command)
            continue
          }
          if (command.kind === 'resume') {
            if (!remoteContinue) continue
            if (await isExecutionEndedOrCancelled(api, command.executionId)) {
              await skipEndedCommand(
                api,
                options.machineId,
                command,
                command.executionId,
                options.log
              )
              continue
            }
            if (await options.launchResume(command))
              await api.ackCommand(command.id)
            else options.log(`command ${command.id} could not be started`)
            continue
          }
          if (
            (command.kind === 'delegate_start' && options.startDelegation) ||
            (command.kind === 'heavy_job' && options.runHeavyJob)
          ) {
            const job = enqueue(api, command)
            if (job) jobs.push(job)
          }
        }
      } catch (error) {
        options.log(
          `command channel: ${error instanceof Error ? error.message : String(error)}`
        )
      } finally {
        running = false
        inFlight = null
      }
    })()
    inFlight = run
    await run
    return jobs
  }
  /** Polls, and resolves when what this poll handed over is done. */
  async function tick() {
    await Promise.all(await poll())
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const schedule = () => {
    if (controller.signal.aborted) return
    if (timer) clearTimeout(timer)
    const signature = options.activitySignature?.()
    if (signature !== undefined && signature !== lastActivity) {
      if (lastActivity !== undefined) backoff.reset()
      lastActivity = signature
    }
    timer = setTimeout(
      () => void poll().finally(schedule),
      options.intervalMs ?? (starting ? STARTING_POLL_MS : backoff.next())
    )
    timer.unref?.()
  }
  schedule()
  return {
    tick,
    dropEndedCommands,
    /** Local work changed outside the poll: poll at 15 s again. */
    markActivity() {
      backoff.reset()
      if (!running && options.intervalMs === undefined) schedule()
    },
    stop() {
      if (timer) clearTimeout(timer)
      controller.abort()
    },
    async settle() {
      await inFlight
      await work
    },
  }
}

/** Starts the recorded resume command detached; false when it cannot run. */
export function resumeLauncher(
  readResume: (executionId: string) => Promise<{
    cwd: string
    command: string[]
    parent?: string | null
  } | null>
): ResumeLauncher {
  return async (command) => {
    const resume = await readResume(command.executionId)
    if (!resume || !existsSync(resume.cwd)) return false
    const [bin, ...args] = resume.command
    const child = spawn(bin!, args, {
      cwd: resume.cwd,
      detached: true,
      stdio: 'ignore',
      env: resumeEnv(process.env, resume.parent),
    })
    child.on('error', () => undefined)
    child.unref()
    return true
  }
}

/** What the daemon does for a server-requested cleanup or stop. */
export type MachineCommandRunner = {
  cleanup(runId: string | null, commandId: string): Promise<unknown>
  stop(
    pid: number,
    startTime: string,
    requestedBy: string,
    commandId: string
  ): Promise<unknown>
}

/**
 * Runs the cleanup and stop commands the heartbeat delivered, once each. The
 * cleanup report each one produces completes the command on the server, and
 * names the requester for a stop.
 */
export function machineCommandHandler(
  runner: MachineCommandRunner,
  log: (message: string) => void
) {
  const handled = new Set<string>()
  return async (commands: readonly MachineCommand[]) => {
    for (const command of commands) {
      if (handled.has(command.id)) continue
      handled.add(command.id)
      try {
        if (command.kind === 'cleanup')
          await runner.cleanup(command.runId, command.id)
        else if (command.pid !== null && command.startTime !== null)
          await runner.stop(
            command.pid,
            command.startTime,
            command.requestedBy,
            command.id
          )
      } catch (error) {
        log(
          `machine command ${command.id}: ${error instanceof Error ? error.message : String(error)}`
        )
      }
    }
  }
}
