import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createConnection } from 'node:net'
import { tmpdir } from 'node:os'
import { isAbsolute, relative, resolve } from 'node:path'

import {
  createFrameReader,
  DAEMON_PROTOCOL,
  daemonPaths,
  encodeFrame,
  type DaemonMethod,
  type DaemonMethods,
  type DaemonResponse,
} from './protocol.js'
import { cleanDaemonEnv } from './clean-env.js'
import {
  detectScopeSupport,
  insideSystemdScope,
  userScopeRuntimeDir,
  scopedUnitCommand,
  type ScopeSupport,
} from './scope.js'

/** delegation.start resolves routing, fleet, policy and preflight against the API before it answers. */
export const DELEGATION_START_TIMEOUT_MS = 120_000

export class DaemonCallError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message)
  }
}

export type DaemonClient = {
  call<M extends DaemonMethod>(
    method: M,
    params: DaemonMethods[M]['params'],
    timeoutMs?: number
  ): Promise<DaemonMethods[M]['result']>
}

/** A client for the daemon socket at `socketPath`; one connection per call. */
export function createDaemonClient(socketPath: string): DaemonClient {
  return {
    call(method, params, timeoutMs = 2000) {
      return new Promise((resolve, reject) => {
        const id = randomUUID()
        const socket = createConnection(socketPath)
        const timer = setTimeout(
          () => fail(new DaemonCallError('timeout', `${method} timed out`)),
          timeoutMs
        )
        const finish = () => {
          clearTimeout(timer)
          socket.destroy()
        }
        const fail = (error: Error) => {
          finish()
          reject(error)
        }
        socket.on('error', (error: NodeJS.ErrnoException) =>
          fail(new DaemonCallError(error.code ?? 'socket', error.message))
        )
        socket.on('close', () =>
          fail(new DaemonCallError('closed', 'daemon closed the connection'))
        )
        socket.on(
          'data',
          createFrameReader((line) => {
            let response: DaemonResponse
            try {
              response = JSON.parse(line) as DaemonResponse
            } catch {
              return
            }
            if (response.id !== id) return
            finish()
            if ('error' in response)
              reject(
                new DaemonCallError(response.error.code, response.error.message)
              )
            else resolve(response.result as never)
          })
        )
        socket.on('connect', () =>
          socket.write(
            encodeFrame({ id, method, params, protocol: DAEMON_PROTOCOL })
          )
        )
      })
    },
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Builds the argv to start the daemon detached from the caller's session cgroup
 * when systemd transient scopes are available on Linux.
 */
export function daemonSpawnCommand(
  node: string,
  daemonEntry: string,
  support: ScopeSupport = detectScopeSupport(),
  unitSuffix: string = randomUUID().slice(0, 8)
): string[] {
  return scopedUnitCommand(
    [node, daemonEntry],
    `eight76-daemon-${unitSuffix}`,
    support
  )
}

function isInsideDir(target: string, parent: string): boolean {
  const rel = relative(resolve(parent), resolve(target))
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/**
 * True when this daemon is isolated to a test or temporary directory and must
 * stay inside the caller's cgroup instead of escaping into a peer host scope.
 * A real custom-HOME profile pointing `PROJECTS_DAEMON_DIR` at the host's
 * daemon directory (for example `~/.876/daemon`) is NOT isolated and keeps
 * its transient systemd scope.
 */
function isIsolatedDaemonEnv(env: Record<string, string | undefined>): boolean {
  const scopeFlag = env.PROJECTS_DAEMON_SCOPE?.trim().toLowerCase()
  if (scopeFlag === 'off' || scopeFlag === '0' || scopeFlag === 'false')
    return true
  if (env.VITEST || env.NODE_ENV === 'test') return true
  const customDir = env.PROJECTS_DAEMON_DIR?.trim()
  if (!customDir) return false
  if (isInsideDir(customDir, tmpdir())) return true
  const envTmp = env.TMPDIR?.trim()
  if (envTmp && isInsideDir(customDir, envTmp)) return true
  return false
}

/**
 * A client for the running daemon, starting one when none answers. Fails open:
 * returns null when the daemon is disabled or does not come up in time.
 */
export async function ensureDaemon(options: {
  homeDir: string
  /** Script that runs the daemon in the foreground (`dist/daemon.js`). */
  daemonEntry: string
  env?: Record<string, string | undefined>
  startTimeoutMs?: number
  /** Override systemd scope detection (primarily for tests). */
  scopeSupport?: ScopeSupport
  /** Override scope-support detector while exercising isolation gates (for tests). */
  detectScope?: (env: Record<string, string | undefined>) => ScopeSupport
  /** Require the isolated path instead of direct fallback (primarily a test seam). */
  requireIsolation?: boolean
  /** Override child spawn (primarily for tests). */
  spawn?: typeof spawn
}): Promise<DaemonClient | null> {
  const env = options.env ?? process.env
  if (env.PROJECTS_DAEMON === 'off') return null
  const client = createDaemonClient(daemonPaths(options.homeDir, env).socket)
  const reachable = () =>
    client.call('ping', {}, 500).then(
      () => true,
      () => false
    )
  if (await reachable()) return client
  const spawnFn = options.spawn ?? spawn
  const cleanEnv = cleanDaemonEnv(env) as NodeJS.ProcessEnv
  const support =
    options.scopeSupport !== undefined
      ? options.scopeSupport
      : isIsolatedDaemonEnv(env)
        ? null
        : (options.detectScope ?? detectScopeSupport)(env)
  const isolationRequired =
    options.requireIsolation ??
    (!isIsolatedDaemonEnv(env) && insideSystemdScope())
  if (!support && isolationRequired) return null
  if (support === 'user') {
    const uid = process.getuid?.()
    const runtimeDir =
      uid === undefined ? undefined : userScopeRuntimeDir(env, uid)
    if (runtimeDir) cleanEnv.XDG_RUNTIME_DIR = runtimeDir
  }
  const launchDirect = () => {
    try {
      const direct = spawnFn(process.execPath, [options.daemonEntry], {
        detached: true,
        stdio: 'ignore',
        env: cleanEnv,
      })
      direct.on?.('error', () => undefined)
      direct.unref?.()
      return true
    } catch {
      return false
    }
  }
  let fellBack = false
  const fallbackDirect = () => {
    if (fellBack || isolationRequired) return
    fellBack = true
    launchDirect()
  }
  if (support) {
    const [file, ...args] = daemonSpawnCommand(
      process.execPath,
      options.daemonEntry,
      support
    )
    try {
      const scoped = spawnFn(file!, args, {
        detached: true,
        stdio: 'ignore',
        env: cleanEnv,
      })
      scoped.on?.('error', () => fallbackDirect())
      scoped.once?.('exit', (code) => {
        if (code !== null && code !== 0) fallbackDirect()
      })
      scoped.unref?.()
    } catch {
      if (isolationRequired || !launchDirect()) return null
    }
  } else if (!launchDirect()) {
    return null
  }
  const deadline = Date.now() + (options.startTimeoutMs ?? 2000)
  while (Date.now() < deadline) {
    await sleep(100)
    if (await reachable()) return client
  }
  return null
}
