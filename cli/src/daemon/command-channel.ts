import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

import type { MachineCommand } from '@876/projects'

import type { DaemonApi, DaemonCommand } from './api.js'

export const COMMAND_POLL_MS = 30_000

export type ResumeLauncher = (command: DaemonCommand) => Promise<boolean>

/**
 * Hosted "Continue" channel (contract only in Community): while the
 * `remoteContinue` capability is on, long-poll
 * `GET /delivery/daemon/commands?machineId=…`, run each `resume` command and
 * acknowledge it with `POST /delivery/daemon/commands/:id/ack`. Without the
 * capability nothing is requested.
 */
export function startCommandChannel(options: {
  api: () => DaemonApi | null
  machineId: string
  isDraining?: () => boolean
  prepare?: () => Promise<void>
  launchResume: ResumeLauncher
  log: (message: string) => void
  intervalMs?: number
}) {
  const controller = new AbortController()
  let running = false
  async function tick() {
    if (running) return
    running = true
    try {
      await options.prepare?.()
      if (controller.signal.aborted) return
      const api = options.api()
      if (options.isDraining?.()) return
      if (!api?.commands || !api.ackCommand) return
      const caps = await api.capabilities?.()
      if (!caps?.remoteContinue) return
      const commands = await api.commands(options.machineId, controller.signal)
      for (const command of commands ?? []) {
        if (command.kind !== 'resume') continue
        if (await options.launchResume(command))
          await api.ackCommand(command.id)
        else options.log(`command ${command.id} could not be started`)
      }
    } catch (error) {
      options.log(
        `command channel: ${error instanceof Error ? error.message : String(error)}`
      )
    } finally {
      running = false
    }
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
      env: {
        ...process.env,
        ...(resume.parent ? { PROJECTS_PARENT_SESSION: resume.parent } : {}),
      },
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
