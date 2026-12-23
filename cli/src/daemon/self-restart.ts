import { spawn } from 'node:child_process'
import { closeSync, existsSync, openSync } from 'node:fs'

import { cleanDaemonEnv } from '@876/projects/agent-daemon'

import { sameCommit } from './tools-status.js'

export type SelfRestartDeps = {
  runningCommit: string
  installedCommit: () => Promise<string | null>
  isIdle: () => boolean
  attempted: () => Promise<string | null>
  recordAttempt: (commit: string) => Promise<void>
  spawnRestart: () => void
  log: (message: string) => void
}
export type SelfRestartOutcome =
  'current' | 'unknown' | 'busy' | 'already-tried' | 'restarting'

/** Commits whose failed restart this process has already logged. */
const loggedAttempts = new Set<string>()

/**
 * Restarts the daemon when the installed build is not the one it runs and no
 * work would be interrupted. Each installed commit is tried once: the attempt
 * is recorded before the restart starts, so a restart that fails cannot loop.
 */
export async function maybeRestart(
  deps: SelfRestartDeps
): Promise<SelfRestartOutcome> {
  const installed = await deps.installedCommit()
  if (deps.runningCommit === 'unknown' || installed === null) return 'unknown'
  if (sameCommit(installed, deps.runningCommit)) return 'current'
  const label = installed.slice(0, 12)
  const attempted = await deps.attempted()
  if (attempted !== null && sameCommit(installed, attempted)) {
    if (!loggedAttempts.has(installed)) {
      loggedAttempts.add(installed)
      deps.log(
        `daemon restart: build ${label} is installed but its automatic restart did not take effect; run eight76 daemon restart`
      )
    }
    return 'already-tried'
  }
  if (!deps.isIdle()) return 'busy'
  await deps.recordAttempt(installed)
  deps.log(
    `daemon restart: build ${label} is installed, restarting to run it (now ${deps.runningCommit.slice(0, 12)})`
  )
  deps.spawnRestart()
  return 'restarting'
}

/**
 * Starts `eight76 daemon restart` through the installed launcher, in a process
 * that outlives this daemon and writes to its log.
 */
export function createRestartSpawner(input: {
  launcher: string
  logFile: string
  env: Record<string, string | undefined>
  log: (message: string) => void
  exists?: (path: string) => boolean
  spawn?: typeof spawn
}): () => void {
  return () => {
    if (!(input.exists ?? existsSync)(input.launcher)) {
      input.log(
        `daemon restart: skipped, there is no launcher at ${input.launcher}`
      )
      return
    }
    const output = openSync(input.logFile, 'a', 0o600)
    try {
      const child = (input.spawn ?? spawn)(
        input.launcher,
        ['daemon', 'restart'],
        {
          detached: true,
          stdio: ['ignore', output, output],
          env: cleanDaemonEnv(input.env) as NodeJS.ProcessEnv,
        }
      )
      child.on('error', (error) =>
        input.log(`daemon restart: could not start: ${error.message}`)
      )
      child.unref()
    } finally {
      closeSync(output)
    }
  }
}
