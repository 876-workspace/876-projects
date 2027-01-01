import { formatEndReason } from '@876/projects/agent-end-reason'
import { lastToolMessage } from '../daemon/recovery-report.js'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RexClient, RexServerRestarted, parseRexEvent, type RexEvent } from './rex-client.js'

const fixtures = fileURLToPath(new URL('./__fixtures__/rex/', import.meta.url))
const fixture = (name: string) => readFile(join(fixtures, name), 'utf8')
let dir: string
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true })
})

async function executable(body: string, timeout = 5000) {
  dir = await mkdtemp(join(tmpdir(), 'rex-client-'))
  const binary = join(dir, 'rex')
  await writeFile(binary, '#!/usr/bin/env node\n' + body, { mode: 0o700 })
  return new RexClient(binary, timeout)
}

describe('Rex CLI client', () => {
  it('uses argument arrays and parses the captured CLI responses', async () => {
    const client = await executable(`
      const fs = require('node:fs')
      const args = process.argv.slice(2)
      fs.appendFileSync(__dirname + '/args', JSON.stringify(args) + '\\n')
      const command = args.slice(3).join(' ')
      const name = command.startsWith('version') ? 'version.json'
        : command.startsWith('list') ? 'list.json'
        : command.startsWith('block list') ? 'blocks.json'
        : command.startsWith('block inspect') ? 'inspect.json'
        : command.startsWith('block call') ? 'process.json' : null
      if (name) process.stdout.write(fs.readFileSync(${JSON.stringify(fixtures)} + name))
    `)
    const version = await client.version()
    expect(version).toEqual({ rex_version: '1.0.1', api_revision: 31 })
    expect(await client.list()).toHaveLength(4)
    const raw = JSON.parse(await fixture('inspect.json'))
    const ref = raw.block.block_id
    expect((await client.inspect(ref)).block_id).toBe(ref)
    expect((await client.process(ref)).child?.pid).toBeGreaterThan(0)
    await client.close(ref)
    const args = (await readFile(join(dir, 'args'), 'utf8'))
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line))
    expect(args.map((args) => args.slice(3))).toEqual([
      ['version', '--json'],
      ['list', '--json'],
      [
        'block',
        'list',
        '-s',
        JSON.parse(await fixture('list.json')).sessions[0].session_id,
        '--json',
      ],
      ['block', 'inspect', ref, '--json'],
      ['block', 'call', '-b', ref, 'process'],
      ['block', 'close', ref],
    ])
    await expect(client.inspect('$(touch bad)')).rejects.toThrow()
  })

  it('rejects malformed command JSON and times out hung commands', async () => {
    const client = await executable(
      'console.log(JSON.stringify({rex_version: 1}))'
    )
    await expect(client.version()).rejects.toThrow()
    await writeFile(
      join(dir, 'rex'),
      '#!/usr/bin/env node\nsetInterval(() => {}, 1000)',
      { mode: 0o700 }
    )
    const bounded = new RexClient(join(dir, 'rex'), 100)
    await expect(bounded.list()).rejects.toThrow()
  })

  it('ignores unknown events and extra fields and recognizes real exit and status events', async () => {
    const lines = (await fixture('events.jsonl')).trim().split('\n')
    const events = lines.map(parseRexEvent)
    expect(
      events
        .filter((event) => event?.type === 'exit')
        .map((event) => event?.type === 'exit' && event.exit.exit_code)
    ).toEqual([0, -1, 3])
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'status',
        status: { state: 'working', progress: 40, id: 'build', app: 'cargo' },
      })
    )
    expect(
      parseRexEvent('{"type":"future_event","payload":{}}')
    ).toBeUndefined()
    expect(parseRexEvent('bad json')).toBeUndefined()
  })

  it('streams captured events, then recognizes a server restart', async () => {
    const client = await executable(`
      const fs = require('node:fs')
      process.stdout.write(fs.readFileSync(${JSON.stringify(join(fixtures, 'events.jsonl'))}))
      process.stderr.write(fs.readFileSync(${JSON.stringify(join(fixtures, 'server-restart.stderr'))}))
      process.exitCode = 1
    `)
    const received: RexEvent[] = []
    const consume = async () => {
      for await (const event of client.events(new AbortController().signal))
        received.push(event)
    }
    await expect(consume()).rejects.toBeInstanceOf(RexServerRestarted)
    expect(received).toContainEqual(
      expect.objectContaining({
        type: 'exit',
        exit: { exit_code: -1, error: 'signal: killed' },
      })
    )
  })

  it('reads the last whole lines of an ended block, however much it printed', async () => {
    const client = await executable(`
      const fs = require('node:fs')
      fs.writeFileSync(__dirname + '/args', JSON.stringify(process.argv.slice(5)))
      const line = JSON.stringify({ type: 'item', text: 'x'.repeat(9000) }) + '\\n'
      process.stdout.write(line.repeat(400) + 'the end\\n')
    `)
    const output = await client.endedOutput('block:1111-2222')
    expect(output.length).toBeLessThanOrEqual(16_000)
    expect(output).toMatch(/^\{"type":"item".*\}\nthe end\n$/)
    expect(JSON.parse(await readFile(join(dir, 'args'), 'utf8'))).toEqual([
      'capture',
      '-b',
      'block:1111-2222',
      '--unwrap',
      '--trim',
    ])
  })

  it.each(['', '\\n'])(
    'reads the end of a block that printed one long line, ending in "%s"',
    async (end) => {
      const client = await executable(
        `process.stdout.write('x'.repeat(20) + ' loading'.repeat(4000) + ' Model unavailable.${end}')`
      )
      const output = await client.endedOutput('block:1111-2222')
      expect(output).toMatch(/^loading .* Model unavailable\.$/)
      // Regression: PROJ-1613, only the first part of the kept rest was shown.
      const message = lastToolMessage(output)!
      expect(message).toMatch(/^loading .* Model unavailable\.$/)
      expect(formatEndReason('startup-failed', message)).toBe(
        `startup-failed: ${message}`
      )
    }
  )

  it.each([
    [
      "process.stderr.write('usage\\nblock not found\\n'); process.exitCode = 1",
      'block not found',
    ],
    [
      'setInterval(() => {}, 1000)',
      'rex capture did not answer in 300 ms',
    ],
  ])('says why an ended block could not be read', async (body, message) => {
    const client = await executable(body, 300)
    await expect(client.endedOutput('block:1111-2222')).rejects.toThrow(message)
  })

  // Regression: PROJ-1500, a normal Rex server listens on a Unix socket only.
  it('ends its event stream for a renewal, and throws at any other end', async () => {
    const consume = async (client: RexClient) => {
      for await (const event of client.events(new AbortController().signal))
        void event
    }
    const waiting = await executable('setInterval(() => {}, 1000)')
    await expect(
      consume(new RexClient(waiting['binary'], 1000, undefined, 50))
    ).resolves.toBeUndefined()
    await expect(consume(await executable(''))).rejects.toThrow(
      'Rex event stream ended (0)'
    )
  })

  describe('a server that does not behave', () => {
    /** Answers each connection with `reply`, which gets the accept header. */
    async function misbehaving(
      reply: (socket: net.Socket, accept: string, path: string) => void,
      endpoint?: string
    ) {
      const sockets: net.Socket[] = []
      const server = net.createServer((socket) => {
        sockets.push(socket)
        socket.on('error', () => {})
        socket.once('data', (chunk) => {
          const headers = chunk.toString()
          const key = /^Sec-WebSocket-Key:\s*(.+)$/im.exec(headers)![1]!.trim()
          const protocol = /^Sec-WebSocket-Protocol:\s*(.+)$/im
            .exec(headers)![1]!
            .trim()
          const accept = createHash('sha1')
            .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
            .digest('base64')
          reply(
            socket,
            `HTTP/1.1 101 Switching Protocols\r\nSec-WebSocket-Accept: ${accept}\r\nSec-WebSocket-Protocol: ${protocol}\r\n\r\n`,
            headers.split(' ')[1]!
          )
        })
      })
      dir = await mkdtemp(join(tmpdir(), 'rex-client-'))
      const path = join(dir, 'server.sock')
      await new Promise<void>((resolve) => server.listen(path, resolve))
      const client = new RexClient()
      vi.spyOn(client, 'server').mockResolvedValue({
        rex_version: '1.0.1',
        api_revision: 31,
        instance_id: 'instance',
        endpoint: endpoint ?? `unix://${path}`,
      })
      vi.spyOn(
        client as unknown as { json: (args: string[]) => Promise<unknown> },
        'json'
      ).mockImplementation(async (args: string[]) =>
        args[0] === 'list'
          ? { sessions: [{ session_id: 'session:abcd' }] }
          : { blocks: [{ block_id: 'block:1111-2222', creator_name: 'test' }] }
      )
      const read = async () => {
        for await (const output of client.terminalOutput(
          'block:1111-2222',
          new AbortController().signal
        ))
          void output
      }
      const close = async () => {
        for (const socket of sockets) socket.destroy()
        await new Promise<void>((resolve) => server.close(() => resolve()))
      }
      return { read, sockets, close }
    }

    // Regression: PROJ-1581, a refused handshake left its socket open.
    it.each([
      ['HTTP/1.1 403 Forbidden\r\n\r\n', /handshake failed: HTTP\/1.1 403/],
      [`HTTP/1.1 101 X\r\nA: ${'x'.repeat(20_000)}`, /headers exceeded limit/],
    ])('closes the connection of a refused handshake', async (reply, error) => {
      const s = await misbehaving((socket) => socket.write(reply))
      await expect(s.read()).rejects.toThrow(error)
      await vi.waitFor(() =>
        expect(s.sockets.map((socket) => socket.destroyed)).toEqual([true])
      )
      await s.close()
    })

    it('refuses an IPv6 address before it connects', async () => {
      const s = await misbehaving(() => {}, 'tcp://[::1]:9')
      await expect(s.read()).rejects.toThrow('IPv6 Rex data endpoints')
      await s.close()
    })

    // Regression: PROJ-1602, only the size of each part had a limit.
    it('ends a message whose parts pass the limit together', async () => {
      const part = (opcode: number) => {
        const head = Buffer.alloc(10)
        head[0] = opcode
        head[1] = 127
        head.writeBigUInt64BE(BigInt(40 * 1024 * 1024), 2)
        return Buffer.concat([head, Buffer.alloc(40 * 1024 * 1024, 0x20)])
      }
      const s = await misbehaving((socket, accept) => {
        socket.write(accept)
        socket.write(part(1))
        socket.write(part(0))
      })
      await expect(s.read()).rejects.toThrow('message exceeded limit')
      await s.close()
    }, 30_000)
  })

  it.each(['TCP', 'Unix'])('streams terminal output over a %s socket', async (transport) => {
    const sockets: net.Socket[] = []
    let hello: Buffer | undefined
    const server = net.createServer((socket) => {
      sockets.push(socket)
      let pending = Buffer.alloc(0)
      let upgraded = false
      let control = false
      let dataBuffer = Buffer.alloc(0)
      let dataAuthenticated = false
      let sentData = false
      const send = (opcode: number, payload: Buffer) => {
        const length = payload.length
        const header =
          length < 126
            ? Buffer.from([0x80 | opcode, length])
            : Buffer.from([0x80 | opcode, 126, length >> 8, length & 0xff])
        socket.write(Buffer.concat([header, payload]))
      }
      const sendJson = (value: unknown) =>
        send(1, Buffer.from(JSON.stringify(value)))
      const readFrames = (input: Buffer) => {
        const output: Array<{ opcode: number; payload: Buffer }> = []
        let buffer = input
        while (buffer.length >= 2) {
          const masked = (buffer[1]! & 0x80) !== 0
          let length = buffer[1]! & 0x7f
          let offset = 2
          if (length === 126) {
            if (buffer.length < 4) break
            length = buffer.readUInt16BE(2)
            offset = 4
          }
          if (masked) {
            if (buffer.length < offset + 4) break
            const mask = buffer.subarray(offset, offset + 4)
            const payload = Buffer.from(
              new Uint8Array(buffer.subarray(offset + 4, offset + 4 + length))
            )
            for (let index = 0; index < payload.length; index++)
              payload[index] = payload[index]! ^ mask[index % 4]!
            output.push({ opcode: buffer[0]! & 0x0f, payload })
            buffer = buffer.subarray(offset + 4 + length)
            continue
          }
          if (buffer.length < offset + length) break
          const payload = Buffer.from(
            new Uint8Array(buffer.subarray(offset, offset + length))
          )
          output.push({ opcode: buffer[0]! & 0x0f, payload })
          buffer = buffer.subarray(offset + length)
        }
        const remaining = Buffer.from(buffer)
        return { output, remaining }
      }
      socket.on('data', (chunk: Buffer | string) => {
        const bytes = typeof chunk === 'string' ? Buffer.from(chunk) : chunk
        pending = Buffer.concat([pending, bytes])
        if (!upgraded) {
          const end = pending.indexOf('\r\n\r\n')
          if (end < 0) return
          const headers = pending.subarray(0, end).toString('utf8')
          const key = /^Sec-WebSocket-Key:\s*(.+)$/im.exec(headers)![1]!.trim()
          const accept = createHash('sha1')
            .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
            .digest('base64')
          const protocol =
            /^Sec-WebSocket-Protocol:\s*(.+)$/im.exec(headers)![1]!.trim()
          socket.write(
            [
              'HTTP/1.1 101 Switching Protocols',
              'Upgrade: websocket',
              'Connection: Upgrade',
              `Sec-WebSocket-Accept: ${accept}`,
              `Sec-WebSocket-Protocol: ${protocol}`,
              '',
              '',
            ].join('\r\n')
          )
          upgraded = true
          control = headers.startsWith('GET /api/control')
          pending = pending.subarray(end + 4)
          if (control) sendJson({ type: 'welcome', protocol: 'rex.control.v1' })
          else {
            const welcome = Buffer.alloc(32)
            welcome[0] = 0x81
            welcome.writeBigUInt64LE(42n, 21)
            send(2, welcome)
          }
        }
        if (!pending.length) return
        const parsed = readFrames(pending)
        pending = parsed.remaining
        if (parsed.output.length === 0) return
        for (const message of parsed.output) {
          if (message.opcode !== 1 && message.opcode !== 2) continue
          if (control) {
            const request = (() => {
              try {
                return JSON.parse(message.payload.toString('utf8')) as {
                  type?: string
                  id?: string
                  method?: string
                }
              } catch {
                return null
              }
            })()
            if (request?.type !== 'request' || !request.id || !request.method)
              continue
            if (request.method === 'session.attach') {
              sendJson({
                type: 'response',
                id: request.id,
                payload: { session_id: 'session:abcd' },
              })
            } else if (request.method === 'data.connect') {
              sendJson({
                type: 'response',
                id: request.id,
                payload: { ticket: Buffer.alloc(16, 7).toString('base64url') },
              })
            }
            continue
          }
          if (!control && message.opcode === 2) {
            dataBuffer = Buffer.concat([dataBuffer, message.payload])
            if (dataBuffer[0] === 0x01 && dataBuffer.length >= 17) {
              hello = Buffer.from(dataBuffer.subarray(0, 17))
              dataAuthenticated = true
              dataBuffer = dataBuffer.subarray(17)
            }
            if (dataAuthenticated && !sentData) {
              sentData = true
              send(2, Buffer.from('GHOSTSNP'))
              send(
                2,
                Buffer.from(
                  `hello\n\x1b_rex1;42;{"type":"child_exited","exit_code":0}\x1b\\`
                )
              )
            }
            continue
          }
        }
      })
    })
    dir = await mkdtemp(join(tmpdir(), 'rex-client-'))
    const path = join(dir, 'server.sock')
    await new Promise<void>((resolve) =>
      transport === 'Unix'
        ? server.listen(path, resolve)
        : server.listen(0, '127.0.0.1', resolve)
    )
    const address = server.address()
    const endpoint =
      typeof address === 'string'
        ? `unix://${address}`
        : `tcp://127.0.0.1:${address!.port}`
    const client = new RexClient()
    vi.spyOn(client, 'server').mockResolvedValue({
      rex_version: '1.0.1',
      api_revision: 31,
      instance_id: 'instance',
      endpoint,
    })
    const jsonSpy = vi.spyOn(
      client as unknown as { json: (args: string[]) => Promise<unknown> },
      'json'
    )
    jsonSpy.mockImplementation(async (args: string[]) => {
      if (args[0] === 'list')
        return { sessions: [{ session_id: 'session:abcd' }] }
      return {
        blocks: [{ block_id: 'block:1111-2222', creator_name: 'test' }],
      }
    })
    const output: string[] = []
    let exitCode: number | undefined
    const stream = client.terminalOutput(
      'block:1111-2222',
      new AbortController().signal
    )
    for (let index = 0; index < 4; index++) {
      const event = await stream.next()
      if (event.done) break
      output.push(event.value.bytes.toString('utf8'))
      exitCode = event.value.exitCode ?? exitCode
      if (event.value.exitCode !== undefined) break
    }
    expect(output.join('')).toBe('hello\n')
    expect(exitCode).toBe(0)
    expect(hello?.[0]).toBe(0x01)
    expect(hello?.subarray(1)).toEqual(Buffer.alloc(16, 7))
    for (const socket of sockets) socket.destroy()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  })

  it('refuses terminal output from an unsupported Rex server before connecting', async () => {
    const client = new RexClient()
    vi.spyOn(client, 'server').mockResolvedValue({
      rex_version: '1.1.0',
      api_revision: 32,
      instance_id: 'instance',
      endpoint: 'tcp://127.0.0.1:9',
    })
    const jsonSpy = vi.spyOn(
      client as unknown as { json: (args: string[]) => Promise<unknown> },
      'json'
    )
    const stream = client.terminalOutput(
      'block:1111-2222',
      new AbortController().signal
    )
    await expect(stream.next()).rejects.toThrow(
      'Rex terminal output is unavailable: Rex 1.1.0 (API revision 32) is not supported; this CLI supports Rex 1.0.x with API revision 31.'
    )
    expect(jsonSpy).not.toHaveBeenCalled()
  })
})
