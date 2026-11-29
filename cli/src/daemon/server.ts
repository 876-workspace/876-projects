import { chmod, rm } from 'node:fs/promises'
import { createServer, type Server } from 'node:net'

import {
  createFrameReader,
  DAEMON_MAX_WAIT_MS,
  DAEMON_PROTOCOL,
  encodeFrame,
  type DaemonMethod,
  type DaemonMethods,
  type DaemonRequest,
} from '@876/projects/agent-daemon'

export type DaemonHandlerContext = {
  /** Aborted when the client socket closes before the handler finishes. */
  signal: AbortSignal
}

export type DaemonHandlers = {
  [M in DaemonMethod]: (
    params: DaemonMethods[M]['params'],
    context?: DaemonHandlerContext
  ) => Promise<DaemonMethods[M]['result']>
}

export class RequestError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message)
  }
}

/** Longest a client may hold an `events.next` call open. */
export const clampWait = (timeoutMs: number) =>
  Math.min(Math.max(0, timeoutMs), DAEMON_MAX_WAIT_MS)

/** Serves JSON-line requests on the Unix socket, one response per request. */
export async function startServer(
  socketPath: string,
  handlers: DaemonHandlers
): Promise<Server> {
  await rm(socketPath, { force: true })
  const server = createServer((socket) => {
    const controller = new AbortController()
    const abort = () => {
      if (!controller.signal.aborted) controller.abort()
    }
    socket.on('error', abort)
    socket.once('close', abort)
    socket.on(
      'data',
      createFrameReader((line) => {
        void respond(line, controller.signal).then((frame) => {
          if (!socket.destroyed && !controller.signal.aborted)
            socket.write(frame)
        })
      })
    )
  })
  async function respond(line: string, signal: AbortSignal): Promise<string> {
    let request: DaemonRequest
    try {
      request = JSON.parse(line) as DaemonRequest
    } catch {
      return encodeFrame({
        id: '',
        error: { code: 'bad-request', message: 'Frame is not JSON.' },
      })
    }
    if (request.protocol !== DAEMON_PROTOCOL)
      return encodeFrame({
        id: request.id,
        error: {
          code: 'protocol',
          message: `Daemon speaks protocol ${DAEMON_PROTOCOL}.`,
        },
      })
    const handler = (
      handlers as Record<
        string,
        (
          params: unknown,
          context?: DaemonHandlerContext
        ) => Promise<unknown> | undefined
      >
    )[request.method]
    if (!handler)
      return encodeFrame({
        id: request.id,
        error: { code: 'unknown-method', message: request.method },
      })
    try {
      return encodeFrame({
        id: request.id,
        result: await handler(request.params ?? {}, { signal }),
      })
    } catch (error) {
      return encodeFrame({
        id: request.id,
        error: {
          code: error instanceof RequestError ? error.code : 'internal',
          message: error instanceof Error ? error.message : String(error),
        },
      })
    }
  }
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(socketPath, resolve)
  })
  await chmod(socketPath, 0o600)
  return server
}
