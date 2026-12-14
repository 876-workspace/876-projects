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

function makeFakeSpawn(calls: Array<{ file: string; args: string[] }>) {
  return ((file: string, args: string[]) => {
    calls.push({ file, args })
    const child = new EventEmitter() as EventEmitter & { unref: () => void }
    child.unref = () => undefined
    return child
  }) as unknown as typeof import('node:child_process').spawn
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

  it('fails open when the daemon cannot be started without invoking host systemd-run', async () => {
    dir = await mkdtemp(join(tmpdir(), '876-sock-'))
    const calls: Array<{ file: string; args: string[] }> = []
    const fakeSpawn = ((file: string, args: string[]) => {
      calls.push({ file, args })
      const child = new EventEmitter() as EventEmitter & { unref: () => void }
      child.unref = () => undefined
      setImmediate(() => child.emit('exit', 1))
      return child
    }) as unknown as typeof import('node:child_process').spawn

    expect(
      await ensureDaemon({
        homeDir: dir,
        daemonEntry: join(dir, 'missing.js'),
        env: { PROJECTS_DAEMON_DIR: dir },
        detectScope: () => 'system',
        spawn: fakeSpawn,
        startTimeoutMs: 150,
      })
    ).toBeNull()
    expect(calls).toEqual([
      { file: process.execPath, args: [join(dir, 'missing.js')] },
    ])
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

  it('scopes a custom-HOME profile pointing PROJECTS_DAEMON_DIR at a non-temp daemon directory on every host', async () => {
    const calls: Array<{ file: string; args: string[] }> = []
    await ensureDaemon({
      homeDir: '/home/worker-profile',
      daemonEntry: '/opt/eight76/daemon.js',
      env: {
        HOME: '/home/worker-profile',
        PROJECTS_DAEMON_DIR: '/home/host/.876/daemon',
        XDG_RUNTIME_DIR: '/run/user/1000',
      },
      detectScope: () => 'user',
      spawn: makeFakeSpawn(calls),
      startTimeoutMs: 120,
    })

    expect(calls).toHaveLength(1)
    expect(calls[0]!.file).toBe('systemd-run')
    expect(calls[0]!.args).toEqual(
      expect.arrayContaining([
        '--user',
        '--scope',
        '--quiet',
        '--collect',
        '/opt/eight76/daemon.js',
      ])
    )
  })

  it('keeps isolated temp, test, and PROJECTS_DAEMON_SCOPE=off daemons out of host systemd scopes', async () => {
    dir = await mkdtemp(join(tmpdir(), '876-sock-'))
    const cases: Array<Record<string, string | undefined>> = [
      { PROJECTS_DAEMON_DIR: dir },
      {
        PROJECTS_DAEMON_DIR: '/home/host/.876/daemon',
        PROJECTS_DAEMON_SCOPE: 'off',
      },
      { PROJECTS_DAEMON_DIR: '/home/host/.876/daemon', VITEST: 'true' },
      { PROJECTS_DAEMON_DIR: '/home/host/.876/daemon', NODE_ENV: 'test' },
    ]
    for (const env of cases) {
      const calls: Array<{ file: string; args: string[] }> = []
      await ensureDaemon({
        homeDir: dir,
        daemonEntry: join(dir, 'daemon.js'),
        env,
        detectScope: () => 'system',
        spawn: makeFakeSpawn(calls),
        startTimeoutMs: 100,
      })
      expect(calls).toEqual([
        { file: process.execPath, args: [join(dir, 'daemon.js')] },
      ])
    }
  })

  it('never falls back to an unisolated daemon inside a systemd scope', async () => {
    dir = await mkdtemp(join(tmpdir(), '876-sock-'))
    const calls: Array<{ file: string; args: string[] }> = []
    const fakeSpawn = ((file: string, args: string[]) => {
      calls.push({ file, args })
      const child = Object.assign(new EventEmitter(), { unref() {} })
      setImmediate(() => child.emit('exit', 1))
      return child
    }) as unknown as typeof import('node:child_process').spawn
    expect(
      await ensureDaemon({
        homeDir: dir,
        daemonEntry: '/opt/daemon.js',
        env: { PROJECTS_DAEMON_DIR: dir },
        scopeSupport: 'user',
        requireIsolation: true,
        spawn: fakeSpawn,
        startTimeoutMs: 110,
      })
    ).toBeNull()
    expect(calls.map((call) => call.file)).toEqual(['systemd-run'])

    calls.length = 0
    expect(
      await ensureDaemon({
        homeDir: dir,
        daemonEntry: '/opt/daemon.js',
        env: { PROJECTS_DAEMON_DIR: dir },
        scopeSupport: null,
        requireIsolation: true,
        spawn: fakeSpawn,
      })
    ).toBeNull()
    expect(calls).toEqual([])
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
      requireIsolation: false,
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
