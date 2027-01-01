import { execFile, spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import net from 'node:net'
import { promisify } from 'node:util'
import { z } from 'zod'
import {
  REX_API_REVISION,
  supportedRex,
  unsupportedRexMessage,
} from './rex-config.js'

const exec = promisify(execFile)
const MAX_OUTPUT = 2 * 1024 * 1024
const TIMEOUT_MS = 5000
const STREAM_MS = 10 * 60_000
const CONTROL_PATH = '/api/control'
const DATA_PATH = '/api/data'
const CONTROL_PROTOCOL = 'rex.control.v1'
const TERMINAL_PROTOCOL = 'rex.data.terminal.v1'
const MAX_WEBSOCKET_MESSAGE = 64 * 1024 * 1024
const CAPTURE_TIMEOUT_MS = 2000
const CAPTURE_CHARS = 16_000
const MAX_HANDSHAKE_HEADERS = 16 * 1024
const ref = z.string().regex(/^(?:block|session):[a-f0-9-]+$/)
const block = z.object({
  block_id: ref,
  label: z.string().optional(),
  creator_name: z.string(),
})
const version = z.object({
  rex_version: z.string(),
  api_revision: z.number().int(),
})
const exit = z.object({
  exit_code: z.number().int(),
  error: z.string().optional(),
})
const processInfo = z.object({
  last_exit: exit.nullable(),
  child: z.object({ pid: z.number().int().positive() }).nullable().optional(),
})
const status = z.object({
  state: z.string(),
  kind: z.string().optional(),
  progress: z.number().nullable().optional(),
  id: z.string().optional(),
  app: z.string().optional(),
})
const eventEnvelope = z.object({
  type: z.literal('session_event'),
  payload: z.object({
    event: z.object({
      type: z.string(),
      payload: z.object({
        block_id: ref,
        name: z.string().optional(),
        payload: z.unknown().optional(),
      }),
    }),
  }),
})

export type RexBlock = z.infer<typeof block>
export type RexProcess = z.infer<typeof processInfo>
export type RexVersion = z.infer<typeof version>
export type RexExit = z.infer<typeof exit>
export type RexEvent =
  | { type: 'created' | 'closed' | 'changed'; ref: string }
  | { type: 'exit'; ref: string; exit: RexExit }
  | { type: 'status'; ref: string; status: z.infer<typeof status> }
  | { type: 'output'; ref: string; output: string }

export function parseRexEvent(line: string): RexEvent | undefined {
  try {
    const parsed = eventEnvelope.safeParse(JSON.parse(line))
    if (!parsed.success) return
    const event = parsed.data.payload.event
    const { block_id: ref, name, payload } = event.payload
    if (event.type === 'block_created') return { type: 'created', ref }
    if (event.type === 'block_closed') return { type: 'closed', ref }
    if (event.type !== 'block_event') return
    if (name === 'process_changed') return { type: 'changed', ref }
    if (name === 'child_exited') {
      const result = exit.safeParse(payload)
      if (result.success) return { type: 'exit', ref, exit: result.data }
    }
    if (name === 'terminal_output') {
      const result = z.object({ data: z.string() }).safeParse(payload)
      if (result.success)
        return { type: 'output', ref, output: result.data.data }
    }
    if (name === 'program_status_changed') {
      const result = z
        .object({ id: z.string(), record: status })
        .safeParse(payload)
      if (result.success)
        return {
          type: 'status',
          ref,
          status: { ...result.data.record, id: result.data.id },
        }
    }
  } catch {
    /* Unknown or malformed events are ignored. */
  }
}

export class RexServerRestarted extends Error {}

/** `host` is the HTTP Host header; a Unix socket has no name of its own. */
type Endpoint = { host: string; address: net.NetConnectOpts }
type WebSocketMessage = { opcode: number; payload: Buffer }

function concatBuffers(parts: readonly Buffer[]): Buffer {
  return parts.length === 0
    ? Buffer.alloc(0)
    : parts.length === 1
      ? parts[0]!
      : Buffer.concat(parts)
}

function endpointFromServer(server: {
  endpoint?: string
  listeners?: Array<{ endpoint?: string; transport?: string }>
}): Endpoint | null {
  const endpoint =
    server.endpoint ?? server.listeners?.find((item) => item.endpoint)?.endpoint
  if (!endpoint) return null
  if (endpoint.startsWith('unix://'))
    return {
      host: 'localhost',
      address: { path: endpoint.slice('unix://'.length) },
    }
  try {
    const url = new URL(endpoint.replace(/^tcp:/, 'http:'))
    return url.port
      ? {
          host: url.host,
          address: { host: url.hostname, port: Number(url.port) },
        }
      : null
  } catch {
    return null
  }
}

function frame(opcode: number, payload: Buffer, mask: boolean): Buffer {
  const masked = mask ? randomBytes(4) : null
  const length =
    payload.length < 126
      ? Buffer.from([(masked ? 0x80 : 0) | payload.length])
      : payload.length < 65536
        ? Buffer.from([
            (masked ? 0x80 : 0) | 126,
            payload.length >> 8,
            payload.length & 0xff,
          ])
        : (() => {
    const length = Buffer.alloc(8)
    length.writeBigUInt64BE(BigInt(payload.length))
            return Buffer.concat([
              Buffer.from([(masked ? 0x80 : 0) | 127]),
              length,
            ])
          })()
  const head = Buffer.concat([Buffer.from([0x80 | opcode]), length])
  if (!masked) return Buffer.concat([head, payload])
  const body = Buffer.alloc(payload.length)
  for (let index = 0; index < payload.length; index++)
    body[index] = payload[index]! ^ masked[index % 4]!
  return Buffer.concat([head, masked, body])
}

class WebSocketConnection {
  private buffer: Buffer = Buffer.alloc(0)
  private readonly messages: WebSocketMessage[] = []
  private readonly waiters: Array<{
    resolve: (message: WebSocketMessage) => void
    reject: (error: Error) => void
  }> = []
  private closed = false
  private failure: Error | null = null
  private fragment?: { opcode: 1 | 2; parts: Buffer[]; length: number }

  private constructor(private readonly socket: net.Socket) {
    socket.on('data', (chunk: Buffer | string) =>
      this.onData(
        typeof chunk === 'string' ? Buffer.from(chunk) : chunk
      )
    )
    socket.on('error', (error) => this.fail(error))
    socket.on('close', () => this.finish())
  }

  static async open(
    endpoint: Endpoint,
    path: string,
    protocol: string,
    signal: AbortSignal
  ) {
    const socket = await new Promise<net.Socket>((resolve, reject) => {
      const candidate = net.connect({ ...endpoint.address, signal })
      candidate.once('error', reject)
      candidate.once('connect', () => {
        candidate.off('error', reject)
        resolve(candidate)
      })
    })
    let initial: Buffer
    try {
      initial = await WebSocketConnection.handshake(
        socket,
        endpoint,
        path,
        protocol
      )
    } catch (error) {
      socket.destroy()
      throw error
    }
    const connection = new WebSocketConnection(socket)
    if (initial.length > 0) connection.onData(initial)
    return connection
  }

  /** Resolves with what arrived behind the headers. */
  private static async handshake(
    socket: net.Socket,
    endpoint: Endpoint,
    path: string,
    protocol: string
  ): Promise<Buffer> {
    const key = randomBytes(16).toString('base64')
    socket.write(
      [
        `GET ${path} HTTP/1.1`,
        `Host: ${endpoint.host}`,
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Key: ${key}`,
        'Sec-WebSocket-Version: 13',
        `Sec-WebSocket-Protocol: ${protocol}`,
        '',
        '',
      ].join('\r\n')
    )
    return new Promise<Buffer>((resolve, reject) => {
      let pending: Buffer = Buffer.alloc(0)
      const onClose = () =>
        reject(new Error('Rex closed the connection during the handshake'))
      const onData = (chunk: Buffer) => {
        pending = concatBuffers([pending, chunk])
        const end = pending.indexOf('\r\n\r\n')
        if ((end < 0 ? pending.length : end) > MAX_HANDSHAKE_HEADERS) {
          reject(new Error('Rex websocket handshake headers exceeded limit'))
          return
        }
        if (end < 0) return
        const status = pending.subarray(0, end).toString('utf8').split('\r\n')[0]
        if (!status?.startsWith('HTTP/1.1 101')) {
          reject(new Error(`Rex websocket handshake failed: ${status ?? 'no status'}`))
          return
        }
        const expected = createHash('sha1')
          .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
          .digest('base64')
        const headers = pending.subarray(0, end).toString('utf8')
        const accept = /^Sec-WebSocket-Accept:\s*(.+)$/im.exec(headers)?.[1]?.trim()
        const selected = /^Sec-WebSocket-Protocol:\s*(.+)$/im.exec(headers)?.[1]?.trim()
        if (accept !== expected || selected !== protocol) {
          reject(new Error('Rex websocket handshake was not accepted'))
          return
        }
        const rest = pending.subarray(end + 4)
        socket.off('data', onData)
        socket.off('error', reject)
        socket.off('close', onClose)
        resolve(Buffer.from(new Uint8Array(rest)))
      }
      socket.on('data', onData)
      socket.once('error', reject)
      socket.once('close', onClose)
    })
  }

  send(opcode: number, payload: Buffer) {
    if (this.closed) throw new Error('Rex websocket is closed')
    return new Promise<void>((resolve, reject) => {
      this.socket.write(frame(opcode, payload, true), (error) => {
        if (error) reject(error)
        else resolve()
      })
    })
  }

  sendJson(value: unknown) {
    return this.send(1, Buffer.from(JSON.stringify(value)))
  }

  nextMessage(): Promise<WebSocketMessage> {
    if (this.failure) return Promise.reject(this.failure)
    const queued = this.messages.shift()
    if (queued) return Promise.resolve(queued)
    if (this.closed) return Promise.reject(new Error('Rex websocket closed'))
    return new Promise((resolve, reject) => this.waiters.push({ resolve, reject }))
  }

  close() {
    if (!this.closed) this.socket.end(frame(8, Buffer.alloc(0), true))
  }

  destroy() {
    this.socket.destroy()
  }

  private onData(chunk: Buffer) {
    this.buffer = concatBuffers([this.buffer, chunk])
    this.drain()
  }

  private drain() {
    while (this.buffer.length >= 2) {
      const first = this.buffer[0]!
      const second = this.buffer[1]!
      const masked = (second & 0x80) !== 0
      let length = second & 0x7f
      let offset = 2
      if (length === 126) {
        if (this.buffer.length < 4) return
        length = this.buffer.readUInt16BE(2)
        offset = 4
      } else if (length === 127) {
        if (this.buffer.length < 10) return
        const big = this.buffer.readBigUInt64BE(2)
        if (big > BigInt(MAX_WEBSOCKET_MESSAGE)) {
          this.fail(new Error('Rex websocket message exceeded limit'))
          return
        }
        length = Number(big)
        offset = 10
      }
      if (length > MAX_WEBSOCKET_MESSAGE) {
        this.fail(new Error('Rex websocket message exceeded limit'))
        return
      }
      const maskOffset = offset
      if (masked) {
        if (this.buffer.length < offset + 4) return
        offset += 4
      }
      if (this.buffer.length < offset + length) return
      const payload = Buffer.from(
        new Uint8Array(this.buffer.subarray(offset, offset + length))
      )
      if (masked) {
        const mask = this.buffer.subarray(maskOffset, maskOffset + 4)
        for (let index = 0; index < payload.length; index++)
          payload[index] = payload[index]! ^ mask[index % 4]!
      }
      this.buffer = Buffer.from(
        new Uint8Array(this.buffer.subarray(offset + length))
      )
      const opcode = first & 0x0f
      if (opcode === 8) {
        this.finish()
        return
      }
      if (opcode === 9) {
        void this.send(10, payload).catch(() =>
          this.fail(new Error('Rex websocket pong failed'))
        )
        continue
      }
      if (opcode === 10) continue
      if (opcode === 1 || opcode === 2 || opcode === 0) {
        if (opcode === 0 && this.fragment) {
          this.fragment.parts.push(payload)
          this.fragment.length += payload.length
          if (this.fragment.length > MAX_WEBSOCKET_MESSAGE) {
            this.fail(new Error('Rex websocket message exceeded limit'))
            return
          }
          if (!(first & 0x80)) continue
          const complete = {
            opcode: this.fragment.opcode,
            payload: Buffer.concat(this.fragment.parts),
          }
          this.fragment = undefined
          const waiter = this.waiters.shift()
          if (waiter) waiter.resolve(complete)
          else this.messages.push(complete)
          continue
        }
        if (!(first & 0x80)) {
          if (opcode !== 1 && opcode !== 2) {
            this.fail(new Error('Rex websocket fragment had no start'))
            return
          }
          this.fragment = { opcode, parts: [payload], length: payload.length }
          continue
        }
        if (opcode === 0) {
          this.fail(new Error('Rex websocket continuation had no start'))
          return
        }
        const waiter = this.waiters.shift()
        if (waiter) waiter.resolve({ opcode, payload })
        else this.messages.push({ opcode, payload })
      }
    }
  }

  private fail(error: Error) {
    if (this.failure) return
    this.failure = error
    for (const waiter of this.waiters.splice(0)) waiter.reject(error)
    this.socket.destroy()
  }

  private finish() {
    if (this.closed) return
    this.closed = true
    for (const waiter of this.waiters.splice(0))
      waiter.reject(this.failure ?? new Error('Rex websocket closed'))
  }
}

async function nextControlJson(connection: WebSocketConnection) {
  for (;;) {
    const message = await connection.nextMessage()
    if (message.opcode !== 1) continue
    try {
      return JSON.parse(message.payload.toString('utf8')) as Record<string, unknown>
    } catch {
      throw new Error('Rex control returned malformed JSON')
    }
  }
}

function rexControlPrefix(nonce: bigint): Buffer {
  return Buffer.concat([
    Buffer.from('\x1b_rex1;', 'ascii'),
    Buffer.from(nonce.toString(10), 'ascii'),
    Buffer.from(';', 'ascii'),
  ])
}

let controlRequestId = 0

async function controlRequest(
  connection: WebSocketConnection,
  method: string,
  payload: Record<string, unknown>
): Promise<{ payload?: Record<string, unknown>; error?: { message?: string } }> {
  const id = String(++controlRequestId)
  await connection.sendJson({ type: 'request', id, method, payload })
  for (;;) {
    const message = await nextControlJson(connection)
    if (message.type !== 'response' || message.id !== id) continue
    return {
      ...(message.payload && typeof message.payload === 'object'
        ? { payload: message.payload as Record<string, unknown> }
        : {}),
      ...(message.error && typeof message.error === 'object'
        ? { error: message.error as { message?: string } }
        : {}),
    }
  }
}

function extractRexOutput(
  pending: Buffer,
  nonce: bigint
): { text: Buffer; remaining: Buffer; exitCode?: number } {
  const prefix = rexControlPrefix(nonce)
  const suffix = Buffer.from('\x1b\\', 'ascii')
  let rest = pending
  const chunks: Buffer[] = []
  let exitCode: number | undefined
  for (;;) {
    const start = rest.indexOf(prefix)
    if (start < 0) {
      const keep = Math.min(rest.length, prefix.length + 32)
      if (rest.length > keep) chunks.push(rest.subarray(0, rest.length - keep))
      rest = rest.subarray(rest.length - keep)
      break
    }
    if (start > 0) chunks.push(rest.subarray(0, start))
    const end = rest.indexOf(suffix, start + prefix.length)
    if (end < 0) {
      rest = rest.subarray(start)
      if (rest.length > MAX_WEBSOCKET_MESSAGE)
        throw new Error('Rex control message exceeded limit')
      break
    }
    const message = rest
      .subarray(start + prefix.length, end)
      .toString('utf8')
    try {
      const parsed = JSON.parse(message) as {
        type?: string
        exit_code?: number
      }
      if (parsed.type === 'child_exited' && typeof parsed.exit_code === 'number')
        exitCode = parsed.exit_code
    } catch {
      /* Ignore a non-Rex control message. */
    }
    rest = rest.subarray(end + suffix.length)
  }
  return {
    text: Buffer.concat(chunks),
    remaining: rest,
    ...(exitCode !== undefined ? { exitCode } : {}),
  }
}

export class RexClient {
  constructor(
    private readonly binary = 'rex',
    private readonly timeoutMs = TIMEOUT_MS,
    private readonly machine?: string,
    private readonly streamMs = STREAM_MS
  ) {}

  private args(args: string[]) {
    return ['--autostart=false', '--timeout', `${this.timeoutMs}ms`, ...(this.machine ? ['-S', this.machine] : []), ...args]
  }

  private async call(args: string[], timeout = this.timeoutMs) {
    const { stdout } = await exec(this.binary, this.args(args), {
      timeout,
      killSignal: 'SIGKILL',
      maxBuffer: MAX_OUTPUT,
    })
    return stdout
  }

  private async json<T>(args: string[], schema: z.ZodType<T>): Promise<T> {
    return schema.parse(JSON.parse(await this.call(args)))
  }

  version() {
    return this.json(['version', '--json'], version)
  }
  server() {
    return this.json(
      ['whoami', '--json'],
      version.extend({
        instance_id: z.string(),
        endpoint: z.string().optional(),
        listeners: z
          .array(z.object({ endpoint: z.string().optional(), transport: z.string().optional() }))
          .optional(),
      })
    )
  }
  onMachine(machine: string) {
    return new RexClient(this.binary, this.timeoutMs, machine)
  }

  private sessions() {
    return this.json(['list', '--json'], z.object({
      sessions: z.array(z.object({ session_id: ref, label: z.string().optional() })),
    }))
  }

  async ensureSession(label: string) {
    if ((await this.sessions()).sessions.some((session) => session.label === label)) return
    try {
      await this.json(['new', label, '--json'], z.object({ session_id: ref }))
    } catch (error) {
      if (!(await this.sessions()).sessions.some((session) => session.label === label)) throw error
    }
  }

  async run(args: string[]) {
    const creation = z.object({ block_ids: z.tuple([ref]).rest(ref) })
    const separator = args.indexOf('--')
    const wait = args.slice(0, separator < 0 ? args.length : separator).includes('--wait')
    let stdout: string
    try {
      stdout = await this.call(['run', ...args])
    } catch (error) {
      if (!wait) throw error
      const result = error as { code?: unknown; stdout?: unknown }
      if (typeof result.code !== 'number' || typeof result.stdout !== 'string' || !result.stdout.trim()) throw error
      stdout = result.stdout
    }
    return creation.parse(JSON.parse(stdout)).block_ids[0]
  }

  async wait(blockRef: string) {
    const target = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_.:-]*$/).parse(blockRef)
    const args = ['wait', target, '--json', '--for', '24h']
    let stdout: string
    try {
      stdout = await this.call(args, 24 * 60 * 60_000 + this.timeoutMs)
    } catch (error) {
      const result = error as { code?: unknown; stdout?: unknown }
      if (typeof result.code !== 'number' || typeof result.stdout !== 'string' || !result.stdout.trim()) throw error
      stdout = result.stdout
    }
    return exit.parse(JSON.parse(stdout))
  }

  async copyFile(source: string, destination: string) {
    await this.call(['cp', source, `:${destination}`])
  }

  /** Runs `script` on the Rex machine; `$1` is a path where a leading `~/` means that machine's home. */
  private async shell(script: string, path: string) {
    await this.call(['run', '-s', 'eight76', '--shell=none', '--focus=false', '--wait', '--', 'sh', '-c', script, '_', path])
  }

  async makeDir(path: string) {
    await this.shell(
      'case $1 in "~/"*) set -- "$HOME/${1#"~/"}";; esac; mkdir -p -m 700 "$1" && chmod 700 "$1"',
      path
    )
  }

  async removeFile(path: string) {
    await this.shell(
      'case $1 in "~/"*) set -- "$HOME/${1#"~/"}";; esac; rm -f "$1"',
      path
    )
  }

  async list(): Promise<RexBlock[]> {
    const { sessions } = await this.sessions()
    const blocks: RexBlock[] = []
    for (const session of sessions) {
      const result = await this.json(
        ['block', 'list', '-s', session.session_id, '--json'],
        z.object({ blocks: z.array(block) })
      )
      blocks.push(...result.blocks)
    }
    return blocks
  }
  async inspect(blockRef: string) {
    return (
      await this.json(
        ['block', 'inspect', ref.parse(blockRef), '--json'],
        z.object({ block })
      )
    ).block
  }
  process(blockRef: string) {
    return this.json(
      ['block', 'call', '-b', ref.parse(blockRef), 'process'],
      processInfo
    )
  }
  async close(blockRef: string) {
    await this.call(['block', 'close', ref.parse(blockRef)])
  }

  /**
   * The end of what a block printed, once its process has ended and while the
   * block is still open. `terminalOutput` follows a process that still runs.
   */
  async endedOutput(blockRef: string): Promise<string> {
    const timeout = Math.min(CAPTURE_TIMEOUT_MS, this.timeoutMs)
    const child = spawn(
      this.binary,
      this.args(['capture', '-b', ref.parse(blockRef), '--unwrap', '--trim']),
      {
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout,
        killSignal: 'SIGKILL',
      }
    )
    let output = ''
    let cut = false
    let stderr = ''
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      output += chunk
      if (output.length <= CAPTURE_CHARS) return
      output = output.slice(-CAPTURE_CHARS)
      cut = true
    })
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-4096)
    })
    const [code, signal] = await new Promise<
      [number | null, NodeJS.Signals | null]
    >((resolve, reject) => {
      child.once('error', reject)
      child.once('close', (code, signal) => resolve([code, signal]))
    })
    if (signal === 'SIGKILL')
      throw new Error(`rex capture did not answer in ${timeout} ms`)
    if (code !== 0)
      throw new Error(
        stderr.trim().split('\n').at(-1) || `rex capture failed (${code})`
      )

    if (!cut) return output
    // The first line is cut, and the rest of a JSON line reads as plain text.
    const whole = output.slice(output.indexOf('\n') + 1)
    if (whole !== output && whole.trim()) return whole
    // One long line is all there is: its end, from a whole word on, so that no
    // half of a key slips past the redaction.
    return output.trimEnd().replace(/^\S*(?:\s+|$)/, '')
  }

  /**
   * Streams a terminal block's raw output over Rex's control and data
   * WebSockets. This is the supported path for terminal bytes: the Rex CLI
   * and `rex events` carry none. The protocol is pinned to the API revision
   * in rex-config.ts (D11), and any other server is refused before connecting.
   */
  async *terminalOutput(
    blockRef: string,
    signal: AbortSignal
  ): AsyncGenerator<{ bytes: Buffer; exitCode?: number }> {
    if (signal.aborted) return
    const server = await this.server()
    if (!supportedRex(server))
      throw new Error(
        `Rex terminal output is unavailable: ${unsupportedRexMessage(server)}`
      )
    const endpoint = endpointFromServer(server)
    if (!endpoint) throw new Error('Rex reported no usable server endpoint')
    if (endpoint.host.startsWith('['))
      throw new Error('IPv6 Rex data endpoints are not supported')
    const sessionId = await this.sessionOf(blockRef)
    const control = await WebSocketConnection.open(
      endpoint,
      CONTROL_PATH,
      CONTROL_PROTOCOL,
      signal
    )
    let data: WebSocketConnection | undefined
    const stop = () => {
      control.close()
      data?.close()
      data?.destroy()
      control.destroy()
    }
    const abortWait = (reject: (error: Error) => void) => {
      const abort = () => reject(new Error('Rex output stream aborted'))
      if (signal.aborted) abort()
      else signal.addEventListener('abort', abort, { once: true })
      return () => signal.removeEventListener('abort', abort)
    }
    const next = async (
      connection: WebSocketConnection
    ): Promise<WebSocketMessage> => {
      let remove = () => {}
      try {
        return await Promise.race([
          connection.nextMessage(),
          new Promise<never>((_, reject) => {
            remove = abortWait(reject)
          }),
        ])
      } finally {
        remove()
      }
    }
    signal.addEventListener('abort', stop, { once: true })
    try {
      await control.sendJson({
        type: 'hello',
        api_revision: REX_API_REVISION,
        client: { kind: 'cli', name: 'eight76', version: '0.0.1' },
      })
      const welcome = await nextControlJson(control)
      if (welcome.type !== 'welcome' || welcome.protocol !== CONTROL_PROTOCOL)
        throw new Error('Rex control connection was not welcomed')
      const attached = await controlRequest(control, 'session.attach', {
        session_id: sessionId,
      })
      if (attached.error)
        throw new Error(`Rex session attach failed: ${attached.error.message}`)
      const ticket = await controlRequest(control, 'data.connect', {
        session_id: sessionId,
        block_id: ref.parse(blockRef),
        data_ref_id: 'terminal',
        subprotocol: TERMINAL_PROTOCOL,
      })
      if (ticket.error)
        throw new Error(`Rex data connect failed: ${ticket.error.message}`)
      const ticketValue = z.string().parse(ticket.payload?.ticket)
      const ticketBytes = Buffer.from(ticketValue, 'base64url')
      if (ticketBytes.length !== 16)
        throw new Error('Rex data ticket was not 16 bytes')
      data = await WebSocketConnection.open(
        endpoint,
        DATA_PATH,
        TERMINAL_PROTOCOL,
        signal
      )
      await data.send(2, Buffer.concat([Buffer.from([0x01]), ticketBytes]))
      const dataWelcome = await next(data)
      if (dataWelcome.payload[0] === 0x82) {
        const reason = dataWelcome.payload[1] ?? 0
        throw new Error(`Rex data handshake rejected (${reason})`)
      }
      if (dataWelcome.payload.length < 32 || dataWelcome.payload[0] !== 0x81)
        throw new Error('Rex data welcome was malformed')
      const nonce = dataWelcome.payload.readBigUInt64LE(21)
      let pending: Buffer = Buffer.alloc(0)
      let snapshot = true
      let snapshotPrefix: Buffer = Buffer.alloc(0)
      for (;;) {
        const message = await next(data)
        if (message.opcode === 1) continue
        let payload = message.payload
        if (snapshot) {
          snapshotPrefix = concatBuffers([snapshotPrefix, payload])
          if (snapshotPrefix.length < 8) continue
          if (snapshotPrefix.subarray(0, 8).toString('ascii') === 'GHOSTSNP') {
            payload = snapshotPrefix.subarray(8)
            snapshotPrefix = Buffer.alloc(0)
            snapshot = false
            if (payload.length === 0) continue
          } else {
            payload = snapshotPrefix
            snapshotPrefix = Buffer.alloc(0)
            snapshot = false
          }
        }
        pending = concatBuffers([pending, payload])
        const output = extractRexOutput(pending, nonce)
        pending = output.remaining
        if (output.text.length > 0 || output.exitCode !== undefined)
          yield {
            bytes: output.text,
            ...(output.exitCode !== undefined
              ? { exitCode: output.exitCode }
              : {}),
          }
      }
    } finally {
      signal.removeEventListener('abort', stop)
      stop()
    }
  }

  private async sessionOf(blockRef: string): Promise<string> {
    const { sessions } = await this.json(
      ['list', '--json'],
      z.object({ sessions: z.array(z.object({ session_id: ref, label: z.string().optional() })) })
    )
    for (const session of sessions) {
      const result = await this.json(
        ['block', 'list', '-s', session.session_id, '--json'],
        z.object({ blocks: z.array(block) })
      )
      if (result.blocks.some((item) => item.block_id === blockRef))
        return session.session_id
    }
    throw new Error(`Rex block not found: ${blockRef}`)
  }

  /** Returns when the stream is due for renewal; any other end throws. */
  async *events(signal: AbortSignal): AsyncGenerator<RexEvent> {
    if (signal.aborted) return
    const child = spawn(this.binary, this.args(['events', '--all', '--json']), {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stderr = ''
    let failure: Error | undefined
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      stderr = (stderr + chunk).slice(-4096)
    })
    const done = new Promise<number | null>((resolve) => {
      child.once('error', (error) => {
        failure = error
      })
      child.once('close', resolve)
    })
    const stop = () => child.kill('SIGKILL')
    let renewed = false
    const timer = setTimeout(() => {
      renewed = true
      stop()
    }, this.streamMs)
    signal.addEventListener('abort', stop, { once: true })
    try {
      let pending = ''
      child.stdout.setEncoding('utf8')
      for await (const chunk of child.stdout) {
        pending += chunk
        if (pending.length > MAX_OUTPUT)
          throw new Error('Rex event output exceeded limit')
        let newline: number
        while ((newline = pending.indexOf('\n')) >= 0) {
          const parsed = parseRexEvent(pending.slice(0, newline))
          pending = pending.slice(newline + 1)
          if (parsed) yield parsed
        }
      }
      const code = await done
      if (signal.aborted) return
      if (/server went away/i.test(stderr))
        throw new RexServerRestarted('Rex server restarted')
      if (renewed) return
      throw failure ?? new Error(`Rex event stream ended (${code ?? 'killed'})`)
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      stop()
      await done
    }
  }
}
