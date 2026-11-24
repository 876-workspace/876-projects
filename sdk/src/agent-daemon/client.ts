import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createConnection } from 'node:net'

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
 * A client for the running daemon, starting one when none answers. Fails open:
 * returns null when the daemon is disabled or does not come up in time.
 */
export async function ensureDaemon(options: {
  homeDir: string
  /** Script that runs the daemon in the foreground (`dist/daemon.js`). */
  daemonEntry: string
  env?: Record<string, string | undefined>
  startTimeoutMs?: number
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
  try {
    spawn(process.execPath, [options.daemonEntry], {
      detached: true,
      stdio: 'ignore',
      env: cleanDaemonEnv(env) as NodeJS.ProcessEnv,
    }).unref()
  } catch {
    return null
  }
  const deadline = Date.now() + (options.startTimeoutMs ?? 2000)
  while (Date.now() < deadline) {
    await sleep(100)
    if (await reachable()) return client
  }
  return null
}
