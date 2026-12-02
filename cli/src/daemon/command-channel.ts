import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import type {
  DelegateStartDaemonCommand,
  DelegationStartResult,
  HeavyJobDaemonCommand,
} from '@876/projects/agent-daemon'

import type { MachineCommand } from '@876/projects'

import { resumeEnv } from './child-env.js'
import type { DaemonApi, DaemonCommand } from './api.js'
import type { RemoteHeavyJobOutcome } from './remote-job.js'

export const COMMAND_POLL_MS = 30_000

export type ResumeCommand = Extract<DaemonCommand, { kind: 'resume' }>
export type ResumeLauncher = (command: ResumeCommand) => Promise<boolean>
export type HeavyJobRunner = (
  command: HeavyJobDaemonCommand,
  signal: AbortSignal,
  onStarted: () => Promise<void>
) => Promise<RemoteHeavyJobOutcome>
export type DelegateStartRunner = (
  command: DelegateStartDaemonCommand
) => Promise<DelegationStartResult>

/**
 * Command channel polling `GET /delivery/daemon/commands?machineId=…`.
 * `resume` commands execute only when `remoteContinue` is enabled; `heavy_job`
 * and `delegate_start` commands execute whenever their runner is configured.
 */
export function startCommandChannel(options: {
  api: () => DaemonApi | null
  machineId: string
  isDraining?: () => boolean
  prepare?: () => Promise<void>
  launchResume: ResumeLauncher
  runHeavyJob?: HeavyJobRunner
  startDelegation?: DelegateStartRunner
  log: (message: string) => void
  intervalMs?: number
}) {
  const controller = new AbortController()
  let running = false
  let inFlight: Promise<void> | null = null
  async function tick() {
    if (running) return
    running = true
    const run = (async () => {
      try {
        await options.prepare?.()
        if (controller.signal.aborted) return
        const api = options.api()
        if (options.isDraining?.()) return
        if (!api?.commands || !api.ackCommand) return
        const caps = await api.capabilities?.().catch(() => null)
        const remoteContinue = Boolean(caps?.remoteContinue)
        if (!remoteContinue && !options.runHeavyJob && !options.startDelegation)
          return
        const commands = await api.commands(
          options.machineId,
          controller.signal
        )
        for (const command of commands ?? []) {
          if (controller.signal.aborted) break
          if (command.kind === 'resume') {
            if (!remoteContinue) continue
            if (await options.launchResume(command))
              await api.ackCommand(command.id)
            else options.log(`command ${command.id} could not be started`)
            continue
          }
          if (command.kind === 'delegate_start') {
            if (!options.startDelegation) continue
            const acked = await api.ackCommand(command.id)
            if (!acked) {
              options.log(`command ${command.id} could not be acknowledged`)
              continue
            }
            let started: DelegationStartResult
            try {
              started = await options.startDelegation(command)
            } catch (error) {
              started = {
                ok: false,
                executionId: command.payload.executionId,
                error: error instanceof Error ? error.message : String(error),
              }
            }
            const reported = await api
              .reportCommandResult?.(command.id, {
                machineId: options.machineId,
                status: started.ok ? 'succeeded' : 'failed',
                exitCode: started.ok ? 0 : 1,
                busy: started.ok && started.state === 'queued',
                ...(started.ok ? {} : { error: started.error.slice(0, 1_000) }),
                delegation: started as unknown as Record<string, unknown>,
              })
              .catch(() => false)
            if (reported === false) {
              options.log(`command ${command.id} result could not be reported`)
            }
            continue
          }
          if (command.kind === 'heavy_job') {
            if (!options.runHeavyJob) continue
            const acked = await api.ackCommand(command.id)
            if (!acked) {
              options.log(`command ${command.id} could not be acknowledged`)
              continue
            }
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
              const message =
                error instanceof Error ? error.message : String(error)
              outcome = {
                status: 'failed',
                exitCode: 1,
                busy: false,
                outputTail: '',
                worktreeRemoved: false,
                error: message.slice(0, 1_000),
              }
            }
            const reported = await api
              .reportCommandResult?.(command.id, {
                machineId: options.machineId,
                status: outcome.status,
                exitCode: outcome.exitCode,
                busy: outcome.busy,
                outputTail: outcome.outputTail,
                worktreeRemoved: outcome.worktreeRemoved,
                ...(outcome.error ? { error: outcome.error } : {}),
              })
              .catch(() => false)
            if (reported === false) {
              options.log(`command ${command.id} result could not be reported`)
            }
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
  }
  const timer = setInterval(
    () => void tick(),
    options.intervalMs ?? COMMAND_POLL_MS
  )
  timer.unref?.()
  return {
    tick,
    stop() {
      clearInterval(timer)
      controller.abort()
    },
    async settle() {
      await inFlight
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
