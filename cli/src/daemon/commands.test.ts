import { spawn } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { HostEnvironment } from '../env.js'
import type { DaemonApi } from './api.js'
import {
  commandCancel,
  commandChildren,
  commandDaemon,
  commandWait,
} from './commands.js'
import { runDaemon, type RunningDaemon } from './index.js'

let home: string
let daemon: RunningDaemon | null
let lines: string[]
const out = { log: (message: string) => lines.push(message) }
const host = (): HostEnvironment => ({
  homeDir: home,
  pathDirs: [],
  platform: 'linux',
  pathSeparator: ':',
})
const api: DaemonApi = {
  session: async () => null,
  reports: async () => [],
  briefScope: async () => null,
  deliver: async () => ({ ok: true }),
}

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), '876-commands-'))
  vi.stubEnv('PROJECTS_DAEMON_DIR', join(home, 'daemon'))
  vi.stubEnv('HOME', home)
  lines = []
  daemon = await runDaemon({
    homeDir: home,
    env: { PROJECTS_DAEMON_DIR: join(home, 'daemon') },
    version: 'test',
    api: () => api,
    timing: { pollMs: 40, reportWaitMs: 0, reportPollMs: 10 },
    readMeminfo: async () => 'MemAvailable: 8388608 kB',
  })
})
afterEach(async () => {
  await daemon?.stop()
  vi.unstubAllEnvs()
  await rm(home, { recursive: true, force: true })
})

async function launch(executionId: string, command: string[]) {
  const { createDaemonClient, daemonPaths } =
    await import('@876/projects/agent-daemon')
  const client = createDaemonClient(
    daemonPaths(home, { PROJECTS_DAEMON_DIR: join(home, 'daemon') }).socket
  )
  await client.call('launch', {
    executionId,
    parentExecutionId: 'agex_p',
    command,
    env: {},
    cwd: home,
  })
}

describe('daemon commands', () => {
  it('prints status as JSON', async () => {
    expect(await commandDaemon(host(), out, ['status', '--json'])).toBe(0)
    expect(JSON.parse(lines[0]!)).toMatchObject({
      running: true,
      version: 'test',
      outboxDepth: 0,
    })
  })

  it('waits for a child and prints one line', async () => {
    await launch('agex_w', [process.execPath, '-e', ''])
    expect(
      await commandWait(host(), out, ['agex_w', '--timeout', '5000'])
    ).toBe(0)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(/^agex_w startup_failed reason=\S+ report=none$/)
  })

  it('waits for any child of the parent session', async () => {
    await launch('agex_any', [process.execPath, '-e', ''])
    expect(
      await commandWait(host(), out, [
        '--any',
        '--parent',
        'agex_p',
        '--timeout',
        '5000',
      ])
    ).toBe(0)
    expect(lines[0]).toMatch(/^agex_any /)
  })

  it('exits 2 with the timeout line when nothing finishes', async () => {
    await launch('agex_slow', ['sleep', '30'])
    expect(
      await commandWait(host(), out, ['agex_slow', '--timeout', '300'])
    ).toBe(2)
    expect(lines[0]).toMatch(/^timeout after \d+s; children still running: 1$/)
    await commandCancel(host(), out, ['agex_slow'])
    await commandWait(host(), out, ['agex_slow', '--timeout', '5000'])
  })

  it('lists children of a parent', async () => {
    await launch('agex_k', ['sleep', '30'])
    expect(await commandChildren(host(), out, ['--parent', 'agex_p'])).toBe(0)
    expect(lines[0]).toMatch(/^agex_k  /)
    await commandCancel(host(), out, ['agex_k', '--reason', 'done'])
    await commandWait(host(), out, ['agex_k', '--timeout', '5000'])
  })

  it('uses PROJECTS_PARENT_EXECUTION_ID over PROJECTS_EXECUTION_ID in eight76 children', async () => {
    await launch('agex_k_env', ['sleep', '30'])
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'agex_other')
    vi.stubEnv('PROJECTS_PARENT_EXECUTION_ID', 'agex_p')
    expect(await commandChildren(host(), out, [])).toBe(0)
    expect(lines[0]).toMatch(/^agex_k_env  /)
    await commandCancel(host(), out, ['agex_k_env', '--reason', 'done'])
    await commandWait(host(), out, ['agex_k_env', '--timeout', '5000'])
  })

  it('refuses to wait without an id or --any', async () => {
    expect(await commandWait(host(), out, [])).toBe(2)
  })

  it('stops the daemon', async () => {
    expect(await commandDaemon(host(), out, ['stop'])).toBe(0)
    await daemon?.stopped
    expect(lines).toEqual(['daemon stopping'])
    expect(await commandDaemon(host(), out, ['status'])).toBe(1)
    daemon = null
  })

  it('refuses start and kills via lock PID when another daemon process is alive without a socket', async () => {
    await daemon?.stop()
    daemon = null

    const { daemonPaths } = await import('@876/projects/agent-daemon')
    const { processStartTime } = await import('@876/projects/agent-lineage')
    const { isProcessAlive } = await import('./watcher.js')
    const paths = daemonPaths(home, {
      PROJECTS_DAEMON_DIR: join(home, 'daemon'),
    })

    const orphan = spawn(
      process.execPath,
      ['-e', 'setInterval(() => {}, 1000)'],
      {
        stdio: 'ignore',
      }
    )
    try {
      const startTime = await processStartTime(orphan.pid!)
      await writeFile(
        paths.lock,
        JSON.stringify({ pid: orphan.pid!, startTime })
      )

      expect(await commandDaemon(host(), out, ['start'])).toBe(1)
      expect(lines.at(-1)).toContain(String(orphan.pid))

      expect(await commandDaemon(host(), out, ['stop'])).toBe(0)
      expect(lines.at(-1)).toContain(`SIGTERM, pid ${orphan.pid}`)
      expect(await isProcessAlive(orphan.pid!, startTime)).toBe(false)
    } finally {
      try {
        orphan.kill('SIGKILL')
      } catch {
        /* already exited */
      }
    }
  })

  it('shows a live managed worker whose observer registration was refused as running (unobserved) in daemon status and children', async () => {
    await daemon?.stop()
    daemon = null

    const refusingApi: DaemonApi = {
      session: async () => null,
      reports: async () => [],
      briefScope: async () => null,
      deliver: async () => ({ ok: true }),
    }
    const fakeDelegationApi = {
      organizationId: 'org_1',
      launch: {
        registerObserver: async () => ({
          data: null,
          error: '403 Forbidden: delegated credential refused',
        }),
        revokeObserverCredential: async () => ({ data: { ok: true }, error: null }),
      },
    }
    daemon = await runDaemon({
      homeDir: home,
      env: { PROJECTS_DAEMON_DIR: join(home, 'daemon') },
      version: 'test',
      api: () => refusingApi,
      delegationApi: fakeDelegationApi as never,
      timing: { pollMs: 40, reportWaitMs: 0, reportPollMs: 10 },
      readMeminfo: async () => 'MemAvailable: 8388608 kB',
    })

    const { createDaemonClient, daemonPaths } =
      await import('@876/projects/agent-daemon')
    const client = createDaemonClient(
      daemonPaths(home, { PROJECTS_DAEMON_DIR: join(home, 'daemon') }).socket
    )
    // Emit one Claude stream-json event and keep running so TapRunner attempts observer registration.
    await client.call('launch', {
      executionId: 'agex_unobs',
      parentExecutionId: 'agex_p',
      command: [
        process.execPath,
        '-e',
        'console.log(JSON.stringify({type:"system",subtype:"init",session_id:"sid-unobs"})); setInterval(() => {}, 1000)',
      ],
      env: {},
      cwd: home,
      harness: 'claude',
      tap: {
        harness: 'claude',
        harnessVersion: null,
        organizationId: 'org_1',
        projectId: 'prj_1',
        level: 'lifecycle',
        nativeSessionId: 'sid-unobs',
      },
    })

    await vi.waitFor(
      async () => {
        const st = await client.call('status', {})
        const proc = st.processes.find((p) => p.executionId === 'agex_unobs')
        expect(proc).toMatchObject({
          phase: 'running',
          unobserved: true,
        })
      },
      { timeout: 6000 }
    )

    lines = []
    expect(await commandDaemon(host(), out, ['status'])).toBe(0)
    expect(lines.join('\n')).toContain('agex_unobs managed running (unobserved)')

    lines = []
    expect(await commandChildren(host(), out, ['--parent', 'agex_p'])).toBe(0)
    expect(lines.join('\n')).toContain('running (unobserved)')
    expect(lines.join('\n')).not.toContain('startup_failed')

    await commandCancel(host(), out, ['agex_unobs', '--reason', 'done'])
    await commandWait(host(), out, ['agex_unobs', '--timeout', '5000'])
  }, 15_000)
})
