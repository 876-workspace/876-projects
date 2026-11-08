import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { createDaemonClient, DaemonCallError, ensureDaemon } from './client.js'
import { createFrameReader, encodeFrame } from './protocol.js'

let dir: string
let server: Server | undefined
afterEach(async () => {
  server?.close()
  server = undefined
  if (dir) await rm(dir, { recursive: true, force: true })
})

async function serve(answer: (method: string) => object) {
  dir = await mkdtemp(join(tmpdir(), '876-sock-'))
  const socket = join(dir, 'd.sock')
  server = createServer((connection) =>
    connection.on(
      'data',
      createFrameReader((line) => {
        const request = JSON.parse(line)
        connection.write(
          encodeFrame({ id: request.id, ...answer(request.method) } as never)
        )
      })
    )
  )
  await new Promise<void>((resolve) => server!.listen(socket, resolve))
  return socket
}

describe('daemon client', () => {
  it('returns the result of a call', async () => {
    const socket = await serve(() => ({ result: { pid: 7 } }))
    expect(await createDaemonClient(socket).call('ping', {})).toEqual({
      pid: 7,
    })
  })

  it('rejects with the daemon error code', async () => {
    const socket = await serve(() => ({
      error: { code: 'unknown-method', message: 'x' },
    }))
    await expect(
      createDaemonClient(socket).call('ping', {})
    ).rejects.toMatchObject({ code: 'unknown-method' })
  })

  it('rejects when nothing listens', async () => {
    dir = await mkdtemp(join(tmpdir(), '876-sock-'))
    await expect(
      createDaemonClient(join(dir, 'none.sock')).call('ping', {})
    ).rejects.toBeInstanceOf(DaemonCallError)
  })

  it('does not start a daemon when it is switched off', async () => {
    expect(
      await ensureDaemon({
        homeDir: '/nonexistent',
        daemonEntry: '/nonexistent/cli.js',
        env: { PROJECTS_DAEMON: 'off' },
      })
    ).toBeNull()
  })

  it('fails open when the daemon cannot be started', async () => {
    dir = await mkdtemp(join(tmpdir(), '876-sock-'))
    expect(
      await ensureDaemon({
        homeDir: dir,
        daemonEntry: join(dir, 'missing.js'),
        env: { PROJECTS_DAEMON_DIR: dir },
        startTimeoutMs: 300,
      })
    ).toBeNull()
  })
})
