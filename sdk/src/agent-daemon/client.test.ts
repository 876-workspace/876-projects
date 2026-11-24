import { EventEmitter } from 'node:events'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import {
  createDaemonClient,
  DaemonCallError,
  daemonSpawnCommand,
  ensureDaemon,
} from './client.js'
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

  it('wraps daemon startup in a transient systemd scope when scope support is available', () => {
    expect(
      daemonSpawnCommand('/usr/bin/node', '/opt/daemon.js', 'system', 'abc123')
    ).toEqual([
      'systemd-run',
      '--scope',
      '--quiet',
      '--collect',
      '--unit=eight76-daemon-abc123',
      '--',
      '/usr/bin/node',
      '/opt/daemon.js',
    ])
    expect(
      daemonSpawnCommand('/usr/bin/node', '/opt/daemon.js', 'user', 'abc123')
    ).toEqual([
      'systemd-run',
      '--user',
      '--scope',
      '--quiet',
      '--collect',
      '--unit=eight76-daemon-abc123',
      '--',
      '/usr/bin/node',
      '/opt/daemon.js',
    ])
    expect(
      daemonSpawnCommand('/usr/bin/node', '/opt/daemon.js', null, 'abc123')
    ).toEqual(['/usr/bin/node', '/opt/daemon.js'])
  })

  it('spawns via systemd-run --scope and falls back to direct detached spawn if systemd-run fails', async () => {
    dir = await mkdtemp(join(tmpdir(), '876-sock-'))
    const calls: Array<{ file: string; args: string[] }> = []
    const fakeSpawn = ((file: string, args: string[]) => {
      calls.push({ file, args })
      const child = new EventEmitter() as EventEmitter & { unref: () => void }
      child.unref = () => undefined
      if (file === 'systemd-run') {
        setImmediate(() => child.emit('error', new Error('ENOENT')))
      }
      return child
    }) as unknown as typeof import('node:child_process').spawn

    await ensureDaemon({
      homeDir: dir,
      daemonEntry: join(dir, 'daemon.js'),
      env: { PROJECTS_DAEMON_DIR: dir },
      scopeSupport: 'user',
      spawn: fakeSpawn,
      startTimeoutMs: 150,
    })

    expect(calls).toHaveLength(2)
    expect(calls[0]!.file).toBe('systemd-run')
    expect(calls[0]!.args).toEqual(
      expect.arrayContaining(['--user', '--scope', '--quiet', '--collect'])
    )
    expect(calls[1]).toEqual({
      file: process.execPath,
      args: [join(dir, 'daemon.js')],
    })
  })
})
