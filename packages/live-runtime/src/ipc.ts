import { createServer, connect, type Server, type Socket } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'

/** Well-known broker socket. File-based so cleared-env harnesses can find it. */
export function brokerSocketPath(
  home: string = homedir(),
  platform: NodeJS.Platform = process.platform
): string {
  if (platform === 'win32') return '\\\\.\\pipe\\876-live-broker'
  return join(home, '.876', 'runtime', 'broker.sock')
}

export function brokerDataDir(home: string = homedir()): string {
  return join(home, '.876', 'runtime')
}

export type RpcRequest = {
  id: number
  method: string
  params: Record<string, unknown>
}

export type RpcResponse = {
  id: number
  ok: boolean
  result?: unknown
  error?: { code: string; message: string }
}

export type RpcHandler = (
  method: string,
  params: Record<string, unknown>
) => Promise<unknown> | unknown

function encode(message: RpcRequest | RpcResponse): string {
  return `${JSON.stringify(message)}\n`
}

/**
 * One-shot RPC over a fresh socket per call: the guard is short-lived, so
 * there is nothing to pool, and a stuck connection fails fast by timeout.
 */
export function brokerCall(
  socketPath: string,
  method: string,
  params: Record<string, unknown> = {},
  timeoutMs = 1500
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let settled = false
    const done = (fn: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try {
        socket.destroy()
      } catch {
        // Already gone; the result stands.
      }
      fn()
    }
    const socket: Socket = connect(socketPath)
    const timer = setTimeout(() => {
      done(() => reject(new Error(`broker call timed out: ${method}`)))
    }, timeoutMs)
    timer.unref()
    let buffer = ''
    socket.on('connect', () => {
      socket.write(encode({ id: 1, method, params }))
    })
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8')
      const newline = buffer.indexOf('\n')
      if (newline < 0) return
      const line = buffer.slice(0, newline)
      buffer = buffer.slice(newline + 1)
      let response: RpcResponse
      try {
        response = JSON.parse(line) as RpcResponse
      } catch {
        done(() => reject(new Error('broker returned malformed JSON')))
        return
      }
      if (!response || response.ok !== true) {
        const message =
          (response?.error as { message?: unknown } | undefined)?.message ??
          `broker call failed: ${method}`
        done(() => reject(new Error(String(message))))
        return
      }
      done(() => resolve(response.result))
    })
    socket.on('error', (error) => {
      done(() => reject(error))
    })
    socket.on('close', () => {
      done(() => reject(new Error(`broker connection closed: ${method}`)))
    })
  })
}

/** Newline-delimited JSON RPC server. Malformed input never crashes it. */
export function serveBroker(
  socketPath: string,
  handler: RpcHandler
): Promise<{ server: Server; close: () => Promise<void> }> {
  return new Promise((resolve, reject) => {
    const server = createServer((socket) => {
      let buffer = ''
      socket.on('data', (chunk) => {
        buffer += chunk.toString('utf8')
        let newline = buffer.indexOf('\n')
        while (newline >= 0) {
          const line = buffer.slice(0, newline)
          buffer = buffer.slice(newline + 1)
          void handleLine(line).then(
            (response) => socket.write(encode(response)),
            () => {
              try {
                socket.write(
                  encode({
                    id: 0,
                    ok: false,
                    error: { code: 'internal', message: 'broker failed' },
                  })
                )
              } catch {
                socket.destroy()
              }
            }
          )
          newline = buffer.indexOf('\n')
        }
      })
      socket.on('error', () => {
        socket.destroy()
      })
    })
    const handleLine = async (line: string): Promise<RpcResponse> => {
      let request: RpcRequest
      try {
        request = JSON.parse(line) as RpcRequest
      } catch {
        return {
          id: 0,
          ok: false,
          error: { code: 'malformed', message: 'malformed JSON' },
        }
      }
      if (!request || typeof request.method !== 'string') {
        return {
          id: typeof request?.id === 'number' ? request.id : 0,
          ok: false,
          error: { code: 'malformed', message: 'malformed request' },
        }
      }
      try {
        const result = await handler(
          request.method,
          (request.params ?? {}) as Record<string, unknown>
        )
        return { id: request.id, ok: true, result }
      } catch (error) {
        return {
          id: request.id,
          ok: false,
          error: {
            code: 'handler',
            message: error instanceof Error ? error.message : 'handler failed',
          },
        }
      }
    }
    server.on('error', reject)
    server.listen(socketPath, () => {
      server.off('error', reject)
      resolve({
        server,
        close: () =>
          new Promise<void>((done, failed) => {
            server.close((error) => (error ? failed(error) : done()))
          }),
      })
    })
  })
}
