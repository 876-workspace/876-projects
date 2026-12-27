import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { HostEnvironment } from '../env.js'
import {
  DAEMON_LOCK_HELD_EXIT_CODE,
  SYSTEMD_UNIT,
  type DaemonClient,
} from '@876/projects/agent-daemon'
import * as daemonApi from './api.js'
import type { DaemonApi } from './api.js'
import {
  commandCancel,
  commandChildren,
  commandDaemon,
  commandWait,
  checkInstalledBuild,
  restartDaemon,
  terminalLine,
  type RestartDeps,
} from './commands.js'
import { runDaemon, type RunningDaemon } from './index.js'
import { localToolsRefreshFile } from './local-tools-refresh.js'
import { acquireLock, releaseDaemon } from './lock.js'
import { withWholeSession } from './api-fake.js'
import type { ServiceRunner } from './service.js'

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
const api: DaemonApi = withWholeSession({
  session: async () => null,
  reports: async () => [],
  briefScope: async () => null,
  deliver: async () => ({ ok: true }),
})

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), '876-commands-'))
  vi.stubEnv('PROJECTS_DAEMON_DIR', join(home, 'daemon'))
  vi.stubEnv('HOME', home)
  lines = []
  daemon = await runDaemon({
    homeDir: home,
    env: { PROJECTS_DAEMON_DIR: join(home, 'daemon') },
    version: 'test',
    maxWorkers: 3,
    commit: '1f880227',
    api: () => api,
    rexClient: {
      version: async () => ({ rex_version: '0.0.0', api_revision: 0 }),
      server: async () => ({
        rex_version: '0.0.0',
        api_revision: 0,
        instance_id: 'test',
      }),
    } as never,
    timing: { pollMs: 40, reportWaitMs: 0, reportPollMs: 10 },
    readMeminfo: async () => 'MemAvailable: 8388608 kB',
    readPressure: async () => 'some avg10=0.00',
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
  it.each(['text', 'json'])(
    'shows the running build alongside an older refresh record in %s status',
    async (format) => {
      await writeFile(
        localToolsRefreshFile(join(home, 'daemon')),
        JSON.stringify({
          builtSha: '4baef2419496',
          result: 'ok',
          at: 1,
        })
      )

      const args = format === 'json' ? ['status', '--json'] : ['status']
      expect(await commandDaemon(host(), out, args)).toBe(0)

      if (format === 'json') {
        expect(JSON.parse(lines[0]!)).toMatchObject({
          commit: '1f880227',
          localTools: { builtSha: '4baef2419496' },
        })
      } else {
        expect(lines[0]).toBe(
          `daemon running, pid ${process.pid}, version test, build 1f880227`
        )
        expect(lines).toContain(
          'last scheduled refresh: built 4baef2419496 at 1970-01-01T00:00:00.001Z'
        )
        expect(lines).toContain('running daemon build: 1f880227')
      }
    }
  )

  it('prints status as JSON including headroom and renders headroom in human output', async () => {
    expect(await commandDaemon(host(), out, ['status', '--json'])).toBe(0)
    expect(JSON.parse(lines[0]!)).toMatchObject({
      running: true,
      version: 'test',
      outboxDepth: 0,
      headroom: {
        workers: 0,
        maxWorkers: 3,
        availableMb: 8192,
        memorySampledAt: expect.any(Number),
      },
    })

    lines = []
    expect(await commandDaemon(host(), out, ['status'])).toBe(0)
    expect(lines).toContainEqual(
      expect.stringMatching(
        /^workers 0 of 3, 8192 MB available \(local daemon sample at .*Z\)$/
      )
    )
  })

  it('strips session env vars inside daemon run while preserving host CLAUDE_CODE_* settings', async () => {
    vi.stubEnv('PROJECTS_OFFLINE_EXECUTION_ID', 'offline_leak')
    vi.stubEnv('CLAUDE_CODE_ENTRYPOINT', 'cli')
    vi.stubEnv('PROJECTS_WORKER_RUN_ID', 'run_leak')
    vi.stubEnv('CLAUDE_CODE_USE_VERTEX', '1')
    // The beforeEach test daemon already holds the lock, so run ends without starting a second daemon.
    expect(await commandDaemon(host(), out, ['run'])).toBe(
      DAEMON_LOCK_HELD_EXIT_CODE
    )
    expect(process.env.PROJECTS_OFFLINE_EXECUTION_ID).toBeUndefined()
    expect(process.env.CLAUDE_CODE_ENTRYPOINT).toBeUndefined()
    expect(process.env.PROJECTS_WORKER_RUN_ID).toBeUndefined()
    expect(process.env.CLAUDE_CODE_USE_VERTEX).toBe('1')
  })

  it('waits for a child and prints one line', async () => {
    await launch('agex_w', [process.execPath, '-e', ''])
    expect(
      await commandWait(host(), out, ['agex_w', '--timeout', '5000'])
    ).toBe(1)
    expect(lines).toHaveLength(1)
    expect(lines[0]).toMatch(
      /^agex_w startup_failed reason=\S+ report=none\nFleet context/
    )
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
    ).toBe(1)
    expect(lines[0]).toMatch(/^agex_any /)
  })

  it('exits 2 with the timeout line when nothing finishes', async () => {
    await launch('agex_slow', ['sleep', '30'])
    expect(
      await commandWait(host(), out, ['agex_slow', '--timeout', '300'])
    ).toBe(2)
    expect(lines[0]).toMatch(
      /^timeout after \d+s; children still running: 1\nFleet context/
    )
    await commandCancel(host(), out, ['agex_slow'])
    await commandWait(host(), out, ['agex_slow', '--timeout', '5000'])
  })

  it('waits for a locally running worker even if the API says its session ended', async () => {
    const executionId = 'agex_reported_early'
    await launch(executionId, ['sleep', '30'])
    const session: DaemonApi['session'] = async () =>
      ({
        id: executionId,
        parentId: 'agex_p',
        state: 'ended',
        endedAt: '2026-11-28T04:00:00Z',
        processStatus: 'running',
        outcome: 'completed',
        endReason: null,
        report: { id: 'rep_early' },
      }) as unknown as Awaited<ReturnType<DaemonApi['session']>>

    const code = await commandWait(
      host(),
      out,
      [executionId, '--timeout', '0'],
      {
        api: withWholeSession({ ...api, session }),
      }
    )

    expect(code).toBe(2)
    expect(lines).toEqual([
      expect.stringContaining(
        'timeout after 0s; children still running: 1\nFleet context'
      ),
    ])
    await commandCancel(host(), out, [executionId])
  })

  it('keeps waiting through failed events.next calls and still honours --timeout', async () => {
    let calls = 0
    const client = {
      call: vi.fn(async (method: string) => {
        if (method === 'events.next') {
          calls++
          if (calls <= 2) throw new Error('events.next timed out')
          return { event: null }
        }
        return { children: [] }
      }),
    } as unknown as DaemonClient
    expect(
      await commandWait(host(), out, ['agex_flaky', '--timeout', '1500'], {
        client,
        api: null,
        pollMs: 100,
      })
    ).toBe(2)
    expect(calls).toBeGreaterThan(2)
    expect(lines.at(-1)).toMatch(/^timeout after \d+s/)
  })

  it('lists children of a parent', async () => {
    await launch('agex_k', ['sleep', '30'])
    expect(await commandChildren(host(), out, ['--parent', 'agex_p'])).toBe(0)
    expect(lines[0]).toMatch(/^agex_k  /)
    await commandCancel(host(), out, ['agex_k', '--reason', 'done'])
    await commandWait(host(), out, ['agex_k', '--timeout', '5000'])
  })

  it("lists only the caller's own workers when sessions share a Run (PROJ-245)", async () => {
    const identity = { harness: { value: 'codex' }, model: { value: 'gpt' } }
    const session: DaemonApi['session'] = async () =>
      ({
        children: [
          {
            id: 'agex_mine',
            parentId: 'agex_p',
            identity,
            processStatus: 'running',
            startedAt: '2026-11-24T00:00:00Z',
          },
          {
            id: 'agex_other_orchestrator',
            parentId: 'agex_root',
            identity,
            processStatus: 'running',
            startedAt: '2026-11-24T00:00:00Z',
          },
        ],
      }) as unknown as Awaited<ReturnType<DaemonApi['session']>>
    const resolveApi = vi
      .spyOn(daemonApi, 'resolveDaemonApi')
      .mockResolvedValue(
        withWholeSession({
          ...api,
          session,
        })
      )
    try {
      expect(
        await commandChildren(host(), out, ['--parent', 'agex_p', '--json'])
      ).toBe(0)
      expect(
        JSON.parse(lines[0]!).map((c: { executionId: string }) => c.executionId)
      ).toEqual(['agex_mine'])
    } finally {
      resolveApi.mockRestore()
    }
  })

  it('lists distinct execution IDs for workers linked to the same task', async () => {
    const executionIds = ['agex_worker_one', 'agex_worker_two']
    const taskId = 'itask_shared'
    const session: DaemonApi['session'] = async () =>
      ({
        children: executionIds.map((id) => ({
          id,
          processStatus: 'running',
          identity: {
            harness: { value: 'codex' },
            model: { value: 'gpt' },
          },
          assignment: { task: { id: taskId } },
          startedAt: '2026-11-24T00:00:00Z',
          summary: 'Working',
        })),
      }) as unknown as Awaited<ReturnType<DaemonApi['session']>>
    const resolveApi = vi
      .spyOn(daemonApi, 'resolveDaemonApi')
      .mockResolvedValue(
        withWholeSession({
          ...api,
          session,
        })
      )

    try {
      const args = ['--parent', 'agex_p']
      expect(await commandChildren(host(), out, args)).toBe(0)
      const rows = lines.filter((line) => !line.startsWith('  '))
      expect(rows.map((row) => row.split('  ')[0])).toEqual(executionIds)
      expect(rows.map((row) => row.split('  ').at(-1))).toEqual([
        `task ${taskId}`,
        `task ${taskId}`,
      ])

      lines = []
      expect(await commandChildren(host(), out, [...args, '--json'])).toBe(0)
      expect(JSON.parse(lines[0]!)).toMatchObject(
        executionIds.map((executionId) => ({ executionId, taskId }))
      )
    } finally {
      resolveApi.mockRestore()
    }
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

  it('treats ended sessions as terminal even when processStatus is still running', () => {
    const closedIssueSession = {
      id: 'agex_closed',
      parentId: 'agex_p',
      state: 'ended',
      endedAt: '2026-11-24T04:00:00Z',
      processStatus: 'running',
      outcome: 'cancelled',
      endReason: { reason: 'auto-ended', detail: 'Issue closed' },
      report: null,
    } as never
    expect(terminalLine(closedIssueSession)).toEqual({
      seq: 0,
      executionId: 'agex_closed',
      parentExecutionId: 'agex_p',
      runtimeStatus: 'cancelled',
      endReason: 'auto-ended',
      endDetail: 'Issue closed',
      reportId: null,
    })
  })

  it('ignores baseline already-terminal API children during --any and waits for the still-running child', async () => {
    let pollCount = 0
    const mockApi: DaemonApi = withWholeSession({
      session: async () => {
        pollCount++
        return {
          id: 'agex_p',
          parentId: null,
          state: 'active',
          endedAt: null,
          processStatus: 'connected',
          children: [
            {
              id: 'agex_old_done',
              parentId: 'agex_p',
              state: 'ended',
              endedAt: '2026-11-24T03:00:00Z',
              processStatus: 'exited',
              outcome: 'completed',
              endReason: null,
              report: { id: 'rep_old' },
            },
            {
              id: 'agex_still_running',
              parentId: 'agex_p',
              state: pollCount >= 3 ? 'ended' : 'active',
              endedAt: pollCount >= 3 ? '2026-11-24T04:05:00Z' : null,
              processStatus: pollCount >= 3 ? 'exited' : 'running',
              outcome: pollCount >= 3 ? 'completed' : null,
              endReason: null,
              report: pollCount >= 3 ? { id: 'rep_new' } : null,
            },
          ],
        } as never
      },
      reports: async () => [],
      briefScope: async () => null,
      deliver: async () => ({ ok: true }),
    })

    const code = await commandWait(
      host(),
      out,
      ['--any', '--parent', 'agex_p', '--timeout', '2000'],
      { api: mockApi, pollMs: 50 }
    )
    expect(code).toBe(0)
    expect(lines).toEqual([
      expect.stringContaining(
        'agex_still_running exited reason=none report=rep_new\nFleet context'
      ),
    ])
  })

  it('exits immediately on --any when all API children are already terminal and daemon has none live', async () => {
    const mockApi: DaemonApi = withWholeSession({
      session: async () =>
        ({
          id: 'agex_p',
          parentId: null,
          state: 'active',
          endedAt: null,
          processStatus: 'connected',
          children: [
            {
              id: 'agex_done_1',
              parentId: 'agex_p',
              state: 'ended',
              endedAt: '2026-11-24T03:00:00Z',
              processStatus: 'exited',
              outcome: 'completed',
              endReason: null,
              report: null,
            },
          ],
        }) as never,
      reports: async () => [],
      briefScope: async () => null,
      deliver: async () => ({ ok: true }),
    })
    const started = Date.now()
    const code = await commandWait(
      host(),
      out,
      ['--any', '--parent', 'agex_p', '--timeout', '10000'],
      { api: mockApi, pollMs: 50 }
    )
    expect(code).toBe(2)
    expect(Date.now() - started).toBeLessThan(2000)
    expect(lines[0]).toMatch(
      /^timeout after \d+s; children still running: 0\nFleet context/
    )
  })

  it('exits immediately on --any when the parent has no children at all', async () => {
    const mockApi: DaemonApi = withWholeSession({
      session: async () =>
        ({
          id: 'agex_p',
          parentId: null,
          state: 'active',
          endedAt: null,
          processStatus: 'connected',
          children: [],
        }) as never,
      reports: async () => [],
      briefScope: async () => null,
      deliver: async () => ({ ok: true }),
    })
    const started = Date.now()
    const code = await commandWait(
      host(),
      out,
      ['--any', '--parent', 'agex_p', '--timeout', '10000'],
      { api: mockApi, pollMs: 50 }
    )
    expect(code).toBe(2)
    expect(Date.now() - started).toBeLessThan(2000)
    expect(lines[0]).toMatch(
      /^timeout after \d+s; children still running: 0\nFleet context/
    )
  })

  it('does not abort --any early on a transient initial API outage when a remote child finishes next', async () => {
    let calls = 0
    const flakyApi: DaemonApi = withWholeSession({
      session: async () => {
        calls += 1
        if (calls === 1) throw new Error('network timeout')
        return {
          id: 'agex_p',
          parentId: null,
          state: 'active',
          endedAt: null,
          processStatus: 'connected',
          children: [
            {
              id: 'agex_remote_child',
              parentId: 'agex_p',
              state: 'ended',
              endedAt: '2026-11-24T04:10:00Z',
              processStatus: 'exited',
              outcome: 'completed',
              endReason: null,
              report: { id: 'rep_remote_child' },
            },
          ],
        } as never
      },
      reports: async () => [],
      briefScope: async () => null,
      deliver: async () => ({ ok: true }),
    })
    const code = await commandWait(
      host(),
      out,
      ['--any', '--parent', 'agex_p', '--timeout', '2000'],
      { api: flakyApi, pollMs: 50 }
    )
    expect(code).toBe(0)
    expect(calls).toBeGreaterThanOrEqual(2)
    expect(lines).toEqual([
      expect.stringContaining(
        'agex_remote_child exited reason=none report=rep_remote_child\nFleet context'
      ),
    ])
  })

  it('does not abort --any early when the local daemon is unreachable during a restart', async () => {
    let apiCalls = 0
    const downClient = {
      call: async () => {
        throw new Error('ECONNREFUSED')
      },
    }
    const mockApi: DaemonApi = withWholeSession({
      session: async () => {
        apiCalls += 1
        return {
          id: 'agex_p',
          parentId: null,
          state: 'active',
          endedAt: null,
          processStatus: 'connected',
          children:
            apiCalls === 1
              ? []
              : [
                  {
                    id: 'agex_reappeared',
                    parentId: 'agex_p',
                    state: 'ended',
                    endedAt: '2026-11-24T04:12:00Z',
                    processStatus: 'exited',
                    outcome: 'completed',
                    endReason: null,
                    report: null,
                  },
                ],
        } as never
      },
      reports: async () => [],
      briefScope: async () => null,
      deliver: async () => ({ ok: true }),
    })
    const code = await commandWait(
      host(),
      out,
      ['--any', '--parent', 'agex_p', '--timeout', '2000'],
      { client: downClient as never, api: mockApi, pollMs: 50 }
    )
    expect(code).toBe(0)
    expect(lines).toEqual([
      expect.stringContaining(
        'agex_reappeared exited reason=none report=none\nFleet context'
      ),
    ])
  })

  it('asks the server for the parent session on a backoff while nothing changes', async () => {
    let sessionCalls = 0
    const idleClient = {
      call: async (method: string, _params: unknown, timeoutMs?: number) => {
        if (method === 'events.next') {
          await new Promise((r) => setTimeout(r, Math.min(timeoutMs ?? 0, 40)))
          return { event: null }
        }
        return { processes: [], children: [] }
      },
    }
    const mockApi: DaemonApi = withWholeSession({
      session: async () => {
        sessionCalls += 1
        return {
          id: 'agex_p',
          parentId: null,
          state: 'active',
          endedAt: null,
          processStatus: 'connected',
          children: [
            {
              id: 'agex_busy',
              parentId: 'agex_p',
              state: 'active',
              endedAt: null,
              processStatus: 'connected',
              lastActivityAt: new Date().toISOString(),
              identity: {
                harness: { value: 'codex' },
                model: { value: 'gpt' },
                reasoningEffort: { value: null },
              },
              report: null,
            },
          ],
        } as never
      },
      reports: async () => [],
      briefScope: async () => null,
      deliver: async () => ({ ok: true }),
    })
    await commandWait(
      host(),
      out,
      ['--any', '--parent', 'agex_p', '--timeout', '1000'],
      { client: idleClient as never, api: mockApi, pollMs: 40 }
    )
    // A fixed 40 ms poll would ask about 24 times in a second.
    expect(sessionCalls).toBeLessThan(10)
    expect(sessionCalls).toBeGreaterThan(1)
  })

  it('checks the API immediately without sleeping when the daemon is unreachable and rejects invalid --timeout', async () => {
    expect(
      await commandWait(host(), out, ['agex_bad', '--timeout', 'abc'])
    ).toBe(2)
    expect(lines.at(-1)).toContain('Invalid --timeout')

    lines = []
    const failingClient = {
      call: async () => {
        throw new Error('ECONNREFUSED')
      },
    }
    const mockApi: DaemonApi = withWholeSession({
      session: async () =>
        ({
          id: 'agex_remote_done',
          parentId: 'agex_p',
          state: 'ended',
          endedAt: '2026-11-24T04:00:00Z',
          processStatus: 'running',
          outcome: 'completed',
          endReason: null,
          report: { id: 'rep_remote' },
        }) as never,
      reports: async () => [],
      briefScope: async () => null,
      deliver: async () => ({ ok: true }),
    })
    const started = Date.now()
    const code = await commandWait(
      host(),
      out,
      ['agex_remote_done', '--timeout', '5000'],
      { client: failingClient as never, api: mockApi, pollMs: 5000 }
    )
    expect(code).toBe(0)
    expect(Date.now() - started).toBeLessThan(1000)
    expect(lines).toEqual([
      expect.stringContaining(
        'agex_remote_done exited reason=none report=rep_remote\nFleet context'
      ),
    ])
  })

  it('does not lose an event when an earlier events.next client disconnects mid-wait', async () => {
    const { createConnection } = await import('node:net')
    const { daemonPaths, DAEMON_PROTOCOL, encodeFrame } =
      await import('@876/projects/agent-daemon')
    const socketPath = daemonPaths(home, {
      PROJECTS_DAEMON_DIR: join(home, 'daemon'),
    }).socket

    await launch('agex_after_drop', [
      process.execPath,
      '-e',
      'setTimeout(() => process.exit(0), 250)',
    ])

    // Open a raw events.next wait and abruptly destroy the socket before the child exits.
    await new Promise<void>((resolve, reject) => {
      const sock = createConnection(socketPath)
      sock.once('error', reject)
      sock.once('connect', () => {
        sock.write(
          encodeFrame({
            id: 'dropped_waiter',
            method: 'events.next',
            params: { parentExecutionId: 'agex_p', timeoutMs: 5000 },
            protocol: DAEMON_PROTOCOL,
          })
        )
        setTimeout(() => {
          sock.destroy()
          resolve()
        }, 40)
      })
    })

    // A subsequent real waiter must still receive agex_after_drop's terminal event.
    expect(
      await commandWait(host(), out, [
        '--any',
        '--parent',
        'agex_p',
        '--timeout',
        '5000',
      ])
    ).toBe(1)
    expect(lines[0]).toMatch(/^agex_after_drop /)
  })

  it('shows a live managed worker whose observer registration was refused as running (unobserved) in daemon status and children', async () => {
    await daemon?.stop()
    daemon = null

    const refusingApi: DaemonApi = withWholeSession({
      session: async () => null,
      reports: async () => [],
      briefScope: async () => null,
      deliver: async () => ({ ok: true }),
    })
    const fakeDelegationApi = {
      organizationId: 'org_1',
      launch: {
        registerObserver: async () => ({
          data: null,
          error: '403 Forbidden: delegated credential refused',
        }),
        revokeObserverCredential: async () => ({
          data: { ok: true },
          error: null,
        }),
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
      readPressure: async () => 'some avg10=0.00',
    })

    const { createDaemonClient, daemonPaths } =
      await import('@876/projects/agent-daemon')
    const client = createDaemonClient(
      daemonPaths(home, { PROJECTS_DAEMON_DIR: join(home, 'daemon') }).socket
    )
    // Emit one Claude stream-json event and keep running so TapRunner attempts observer registration at its first 30 s flush.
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
      { timeout: 40_000 }
    )

    lines = []
    expect(await commandDaemon(host(), out, ['status'])).toBe(0)
    expect(lines.join('\n')).toContain(
      'agex_unobs managed running (unobserved)'
    )

    lines = []
    expect(await commandChildren(host(), out, ['--parent', 'agex_p'])).toBe(0)
    expect(lines.join('\n')).toContain('running (unobserved)')
    expect(lines.join('\n')).not.toContain('startup_failed')

    await commandCancel(host(), out, ['agex_unobs', '--reason', 'done'])
    await commandWait(host(), out, ['agex_unobs', '--timeout', '5000'])
  }, 60_000)
})

describe('commandCancel for an execution no daemon owns', () => {
  it('ends it on the server instead of reporting that nothing is running', async () => {
    const endUnowned = vi.fn(async () => true)
    const code = await commandCancel(
      host(),
      out,
      ['agex_ghost', '--reason', 'stale'],
      { api: { ...api, endUnowned } }
    )
    expect(code).toBe(0)
    expect(endUnowned).toHaveBeenCalledWith('agex_ghost', 'stale')
    expect(lines.join('\n')).toContain('ended agex_ghost on the server')
  })

  it('says it is not running when the server has no such session', async () => {
    const endUnowned = vi.fn(async () => null)
    const code = await commandCancel(host(), out, ['agex_gone'], {
      api: { ...api, endUnowned },
    })
    expect(code).toBe(1)
    expect(lines).toEqual(['agex_gone is not running'])
  })

  it('reports a server refusal instead of claiming success', async () => {
    const code = await commandCancel(host(), out, ['agex_x'], {
      api: { ...api, endUnowned: async () => false },
    })
    expect(code).toBe(1)
    expect(lines.join('\n')).toContain('the server did not end it')
  })

  it('cancels a pending or running remote execution through cancelExecution (PROJ-706)', async () => {
    const cancelExecution = vi.fn(async () => ({
      executionId: 'agex_rem_pending',
      status: 'canceled',
      alreadyEnded: false,
      cancelledCommands: 1,
      cancelCommand: null,
      ownerMachineId: 'mach_foxy',
      action: 'cancelled_pending' as const,
    }))
    const pendingCode = await commandCancel(
      host(),
      out,
      ['agex_rem_pending', '--reason', 'no longer needed'],
      { api: { ...api, cancelExecution } }
    )
    expect(pendingCode).toBe(0)
    expect(cancelExecution).toHaveBeenCalledWith(
      'agex_rem_pending',
      'no longer needed'
    )
    expect(lines.join('\n')).toContain(
      'cancelled agex_rem_pending on the server (cancelled 1 pending command)'
    )

    lines = []
    const cancelRunning = vi.fn(async () => ({
      executionId: 'agex_rem_run',
      status: 'canceled',
      alreadyEnded: false,
      cancelledCommands: 0,
      ownerMachineId: 'mach_foxy',
      action: 'cancelled_and_signaled' as const,
      cancelCommand: {
        object: 'daemon-command' as const,
        id: 'dcmd_cancel_9',
        kind: 'cancel' as const,
        machineId: 'mach_foxy',
        machineLabel: 'foxy-boxy',
        status: 'pending' as const,
        executionId: 'agex_rem_run',
        runId: 'imprun_1',
        requestedByExecutionId: null,
        payload: { executionId: 'agex_rem_run', reason: 'stop' },
        result: null,
        createdAt: 100,
        acknowledgedAt: null,
        startedAt: null,
        finishedAt: null,
        expiresAt: 400,
      },
    }))
    const runningCode = await commandCancel(
      host(),
      out,
      ['agex_rem_run', '--reason', 'stop'],
      { api: { ...api, cancelExecution: cancelRunning } }
    )
    expect(runningCode).toBe(0)
    expect(lines.join('\n')).toContain(
      'cancelled agex_rem_run on the server and sent cancel command dcmd_cancel_9 to foxy-boxy'
    )
  })
})

describe('commandDaemon start ping retry (PROJ-706)', () => {
  it('succeeds when ping fails twice and responds on the third try', async () => {
    vi.stubEnv('PROJECTS_DAEMON_DIR', join(home, 'fresh-daemon-1'))
    let attempts = 0
    const sleeps: number[] = []
    let clock = 0
    const call = vi.fn(async (method: string) => {
      if (method !== 'ping') throw new Error(`unexpected ${method}`)
      attempts++
      if (attempts < 3) throw new Error('ENOENT')
      return { pid: 4242, version: 'test', commit: 'abc' }
    })
    const code = await commandDaemon(host(), out, ['start'], {
      ensureDaemon: vi.fn(async () => ({ call }) as never),
      clientFor: () => ({ call }) as never,
      sleep: async (ms: number) => {
        sleeps.push(ms)
        clock += ms
      },
      now: () => clock,
    })
    expect(code).toBe(0)
    expect(attempts).toBe(3)
    expect(sleeps).toEqual([250, 250])
    expect(lines).toEqual(['daemon running, pid 4242'])
  })

  it('reports failure only after retrying ping up to the 10 s timeout', async () => {
    vi.stubEnv('PROJECTS_DAEMON_DIR', join(home, 'fresh-daemon-2'))
    let clock = 0
    const sleeps: number[] = []
    const call = vi.fn(async () => {
      throw new Error('ENOENT')
    })
    const code = await commandDaemon(host(), out, ['start'], {
      ensureDaemon: vi.fn(async () => null),
      clientFor: () => ({ call }) as never,
      sleep: async (ms: number) => {
        sleeps.push(ms)
        clock += ms
      },
      now: () => clock,
    })
    expect(code).toBe(1)
    expect(clock).toBe(10_000)
    expect(sleeps.length).toBe(40)
    expect(lines).toEqual([
      'The daemon is not running and could not be started.',
    ])
  })
})

describe('restartDaemon', () => {
  const inactiveService: ServiceRunner = async () => {
    throw new Error('inactive')
  }
  const setup = (overrides: Partial<RestartDeps> = {}) => {
    const calls: string[] = []
    const deps: RestartDeps = {
      checkBuild: async () => null,
      stop: async () => (calls.push('stop'), 0),
      start: async () => (calls.push('start'), 0),
      answers: async () => false,
      sleep: async (ms) => void calls.push(`sleep ${ms}`),
      log: vi.fn(),
      runner: inactiveService,
      platform: 'linux',
      ...overrides,
    }
    return { deps, calls }
  }

  it('stops the daemon, then starts it when no service is active', async () => {
    const runner = vi.fn<ServiceRunner>(async () => {
      throw new Error('inactive')
    })
    const { deps, calls } = setup({ runner })
    expect(await restartDaemon(out, deps)).toBe(0)
    expect(calls).toEqual(['stop', 'start'])
    expect(runner.mock.calls).toEqual([
      ['systemctl', ['--user', 'is-active', SYSTEMD_UNIT]],
      ['systemctl', ['is-active', SYSTEMD_UNIT]],
    ])
  })

  it('restarts an active user unit without stopping or starting the daemon', async () => {
    const runner = vi.fn<ServiceRunner>(async () => undefined)
    const answers = vi.fn(async () => true)
    const { deps, calls } = setup({ runner, answers })
    expect(await restartDaemon(out, deps)).toBe(0)
    expect(runner.mock.calls).toEqual([
      ['systemctl', ['--user', 'is-active', SYSTEMD_UNIT]],
      ['systemctl', ['--user', 'restart', SYSTEMD_UNIT]],
    ])
    expect(answers).toHaveBeenCalled()
    expect(calls).toEqual([])
  })

  it('restarts an active system unit without --user', async () => {
    const runner = vi.fn<ServiceRunner>(async (_file, args) => {
      if (args.includes('--user')) throw new Error('inactive')
    })
    const { deps, calls } = setup({ runner, answers: async () => true })
    expect(await restartDaemon(out, deps)).toBe(0)
    expect(runner.mock.calls).toEqual([
      ['systemctl', ['--user', 'is-active', SYSTEMD_UNIT]],
      ['systemctl', ['is-active', SYSTEMD_UNIT]],
      ['systemctl', ['restart', SYSTEMD_UNIT]],
    ])
    expect(calls).toEqual([])
  })

  it('logs a refused service restart and returns 1 without starting another daemon', async () => {
    const runner = vi.fn<ServiceRunner>(async (_file, args) => {
      if (args.includes('restart'))
        throw Object.assign(new Error('Command failed'), {
          stderr: 'Failed to restart eight76-daemon.service: Access denied\n',
        })
    })
    const { deps, calls } = setup({ runner, answers: async () => true })
    expect(await restartDaemon(out, deps)).toBe(1)
    expect(calls).toEqual([])
    expect(lines.join('\n')).toContain('Access denied')
    expect(deps.log).toHaveBeenCalledWith(
      expect.stringContaining('Access denied')
    )
  })

  it('does not use systemctl on macOS', async () => {
    const runner = vi.fn<ServiceRunner>(async () => undefined)
    const { deps, calls } = setup({ runner, platform: 'darwin' })
    expect(await restartDaemon(out, deps)).toBe(0)
    expect(runner).not.toHaveBeenCalled()
    expect(calls).toEqual(['stop', 'start'])
  })

  it('waits at most 15 seconds for the restarted service to answer', async () => {
    const runner = vi.fn<ServiceRunner>(async () => undefined)
    let clock = 0
    const sleeps: number[] = []
    const { deps, calls } = setup({
      runner,
      answers: async () => false,
      now: () => clock,
      sleep: async (ms) => {
        sleeps.push(ms)
        clock += ms
      },
    })
    expect(await restartDaemon(out, deps)).toBe(1)
    expect(clock).toBe(15_000)
    expect(sleeps).toHaveLength(60)
    expect(calls).toEqual([])
  })

  it('leaves the running daemon alone when the installed build does not run', async () => {
    const runner = vi.fn<ServiceRunner>(async () => undefined)
    const { deps, calls } = setup({
      checkBuild: async () => 'SyntaxError',
      runner,
    })
    expect(await restartDaemon(out, deps)).toBe(1)
    expect(calls).toEqual([])
    expect(runner).not.toHaveBeenCalled()
    expect(lines.join('\n')).toContain('SyntaxError')
    expect(deps.log).toHaveBeenCalledWith(
      expect.stringContaining('SyntaxError')
    )
  })

  it('starts nothing when the daemon does not stop', async () => {
    const { deps, calls } = setup({ stop: async () => 3 })
    expect(await restartDaemon(out, deps)).toBe(3)
    expect(calls).toEqual([])
  })

  it('tries a failed start once more, then logs it and returns its code', async () => {
    const codes = [1, 0]
    const recovered = setup({ start: async () => codes.shift()! })
    expect(await restartDaemon(out, recovered.deps)).toBe(0)
    expect(recovered.calls).toEqual(['stop', 'sleep 2000'])
    expect(recovered.deps.log).not.toHaveBeenCalled()

    const start = vi.fn(async () => 1)
    const failed = setup({ start })
    expect(await restartDaemon(out, failed.deps)).toBe(1)
    expect(start).toHaveBeenCalledTimes(2)
    expect(failed.deps.log).toHaveBeenCalledOnce()
  })

  it('counts a daemon the service manager started first as restarted', async () => {
    const { deps, calls } = setup({
      start: async () => 1,
      answers: async () => true,
    })
    expect(await restartDaemon(out, deps)).toBe(0)
    expect(calls).toEqual(['stop'])
  })

  it('preserves a successor socket and lock after a delayed stop', async () => {
    const paths = {
      lock: join(home, 'new.lock'),
      socket: join(home, 'new.sock'),
    }
    const successor = { pid: process.pid, startTime: 'new' }
    await writeFile(paths.lock, JSON.stringify(successor))
    await writeFile(paths.socket, 'listening')
    await releaseDaemon(paths, { pid: process.pid, startTime: 'old' })
    expect(await readFile(paths.socket, 'utf8')).toBe('listening')
    expect(JSON.parse(await readFile(paths.lock, 'utf8'))).toEqual(successor)
  })
  it('cannot leave two daemons: only one start gets the lock', async () => {
    const lock = join(home, 'restart.lock')
    const claims = await Promise.all([acquireLock(lock), acquireLock(lock)])
    expect(claims.filter(Boolean)).toHaveLength(1)
    expect(await acquireLock(lock)).toBe(false)
  })

  it('checks the installed build with --version and a time limit', async () => {
    const run = vi.fn((...args: unknown[]) => {
      const done = args[3] as (
        error: Error | null,
        stdout: string,
        stderr: string
      ) => void
      done(run.mock.calls.length === 1 ? null : new Error('exit 1'), '', '')
    })
    const check = () => checkInstalledBuild('/bin/eight76', run as never)
    expect(await check()).toBeNull()
    expect(run).toHaveBeenCalledWith(
      '/bin/eight76',
      ['--version'],
      { timeout: 10_000 },
      expect.any(Function)
    )
    expect(await check()).toBe('exit 1')
  })
})

describe('PROJ-244: eight76 wait return conditions', () => {
  it('returns quota-exhausted in JSON and text when API runtimeSummary reports quota waiting on a connected worker', async () => {
    const quotaApi: DaemonApi = withWholeSession({
      ...api,
      session: async () =>
        ({
          id: 'agex_quota_connected',
          parentId: 'agex_p',
          state: 'active',
          endedAt: null,
          processStatus: 'connected',
          outcome: null,
          endReason: null,
          report: null,
          runtimeSummary: {
            source: 'stream',
            observerHealth: 'healthy',
            openTurnStartedAt: null,
            currentTool: null,
            filesTouched: { count: 0, recent: [] },
            tokens: null,
            lastActivityAt: null,
            waiting: {
              reason: 'quota',
              since: '2026-12-01T14:00:00Z',
              detail: 'Individual quota reached',
            },
            endClass: null,
          },
        }) as never,
    })

    const code = await commandWait(
      host(),
      out,
      ['agex_quota_connected', '--timeout', '5000', '--json'],
      { api: quotaApi, pollMs: 50 }
    )
    expect(code).toBe(3)
    expect(JSON.parse(lines[0]!)).toMatchObject({
      executionId: 'agex_quota_connected',
      runtimeStatus: 'stalled',
      endReason: 'usage-limit',
      waitReason: 'quota-exhausted',
      reason: 'quota-exhausted',
      endDetail: 'Individual quota reached',
    })

    lines = []
    const textCode = await commandWait(
      host(),
      out,
      ['agex_quota_connected', '--timeout', '5000'],
      { api: quotaApi, pollMs: 50 }
    )
    expect(textCode).toBe(3)
    expect(lines[0]).toContain(
      'agex_quota_connected stalled reason=quota-exhausted report=none\nIndividual quota reached\nFleet context'
    )
  })

  it('returns quota-exhausted when the worker account hits its quota limit in the account quota checker', async () => {
    const executionId = 'agex_acct_quota_wait'
    const { createDaemonClient, daemonPaths } =
      await import('@876/projects/agent-daemon')
    const client = createDaemonClient(
      daemonPaths(home, { PROJECTS_DAEMON_DIR: join(home, 'daemon') }).socket
    )
    await client.call('launch', {
      executionId,
      parentExecutionId: 'agex_p',
      command: ['sleep', '30'],
      env: {},
      cwd: home,
      harness: 'agy',
      model: 'gemini-4-neon',
      accountRef: 'acct_agy3',
    })

    const code = await commandWait(
      host(),
      out,
      [executionId, '--timeout', '5000', '--json'],
      {
        api: {
          ...api,
          wholeSession: async () =>
            ({
              id: executionId,
              parentId: 'agex_p',
              state: 'active',
              endedAt: null,
              processStatus: 'connected',
              outcome: null,
              endReason: null,
              report: null,
            }) as never,
        },
        checkAccountQuota: async (scope) =>
          scope.accountRef === 'acct_agy3'
            ? {
                exhausted: true,
                observedAt: Math.floor(Date.now() / 1000) + 1,
                resetsAt: Math.floor(Date.now() / 1000) + 3600,
                detail: 'Account quota exhausted for agy/gemini.',
                bucket: 'gemini',
              }
            : { exhausted: false },
        pollMs: 50,
      }
    )

    expect(code).toBe(3)
    expect(JSON.parse(lines[0]!)).toMatchObject({
      executionId,
      runtimeStatus: 'stalled',
      endReason: 'usage-limit',
      waitReason: 'quota-exhausted',
      reason: 'quota-exhausted',
    })
    await commandCancel(host(), out, [executionId])
  })

  it('returns inactivity-timeout after the configured quiet period even while processHeartbeatAt stays fresh', async () => {
    const nowMs = Date.now()
    const staleIso = new Date(nowMs - 5_000).toISOString()
    const freshHeartbeatIso = new Date(nowMs).toISOString()
    const stalledApi: DaemonApi = withWholeSession({
      ...api,
      session: async () =>
        ({
          id: 'agex_silent',
          parentId: 'agex_p',
          state: 'active',
          endedAt: null,
          processStatus: 'connected',
          startedAt: staleIso,
          lastActivityAt: staleIso,
          processHeartbeatAt: freshHeartbeatIso,
          outcome: null,
          endReason: null,
          report: null,
        }) as never,
    })

    const code = await commandWait(
      host(),
      out,
      [
        'agex_silent',
        '--timeout',
        '5000',
        '--inactivity-timeout',
        '2s',
        '--json',
      ],
      { api: stalledApi, pollMs: 50 }
    )
    expect(code).toBe(1)
    expect(JSON.parse(lines[0]!)).toMatchObject({
      executionId: 'agex_silent',
      runtimeStatus: 'stalled',
      endReason: null,
      waitReason: 'inactivity-timeout',
      reason: 'inactivity-timeout',
    })
  })

  it('does not trigger inactivity-timeout while a worker is actively producing output and honors --inactivity-timeout 0 and env var', async () => {
    expect(
      await commandWait(host(), out, [
        'agex_bad_inactivity',
        '--inactivity-timeout',
        'not-a-duration',
      ])
    ).toBe(2)
    expect(lines[0]).toContain('Invalid --inactivity-timeout')

    lines = []
    // The writer outlives the silence limit. A host process-table scan can make
    // the daemon's poll slower than a few hundred milliseconds, so the limit
    // stays above one slow poll and below the writer's lifetime.
    await launch('agex_active_writer', [
      process.execPath,
      '-e',
      'const fs=require("node:fs"); let n=0; const t=setInterval(()=>{ fs.writeSync(1,"tick "+(++n)+"\\n"); if(n>=30){ clearInterval(t); process.exit(0);} }, 100);',
    ])
    const activeCode = await commandWait(
      host(),
      out,
      [
        'agex_active_writer',
        '--timeout',
        '8000',
        '--inactivity-timeout',
        '1500',
        '--json',
      ],
      { api: null, pollMs: 50 }
    )
    expect(activeCode).toBe(1)
    const activeParsed = JSON.parse(lines[0]!)
    // It ends within 15 s with no report, so it is a failed launch (Brief 15,
    // launch answers and launch rights), not an inactivity timeout.
    expect(activeParsed.endReason).toBe('startup-failed')
    expect(activeParsed.waitReason).not.toBe('inactivity-timeout')
    expect(activeParsed.workerEndReason).toBe('crash')

    // --inactivity-timeout 0 disables inactivity detection and lets --timeout decide.
    lines = []
    await launch('agex_no_inactivity', ['sleep', '30'])
    const disabledCode = await commandWait(
      host(),
      out,
      [
        'agex_no_inactivity',
        '--timeout',
        '200',
        '--inactivity-timeout',
        '0',
        '--json',
      ],
      { api: null, pollMs: 50 }
    )
    expect(disabledCode).toBe(2)
    expect(JSON.parse(lines[0]!)).toMatchObject({
      timedOut: true,
      reason: 'timeout',
      executionId: 'agex_no_inactivity',
    })

    // PROJECTS_WAIT_INACTIVITY_MS configures inactivity timeout when flag is omitted.
    lines = []
    vi.stubEnv('PROJECTS_WAIT_INACTIVITY_MS', '150')
    const envCode = await commandWait(
      host(),
      out,
      ['agex_no_inactivity', '--timeout', '3000', '--json'],
      { api: null, pollMs: 50 }
    )
    expect(envCode).toBe(1)
    expect(JSON.parse(lines[0]!)).toMatchObject({
      executionId: 'agex_no_inactivity',
      runtimeStatus: 'stalled',
      waitReason: 'inactivity-timeout',
      reason: 'inactivity-timeout',
    })
    await commandCancel(host(), out, ['agex_no_inactivity'])
  })

  it('returns process-gone when a connected session on this machine has a dead PID, and spares sessions on other machines', async () => {
    const deadPidApi: DaemonApi = withWholeSession({
      ...api,
      session: async () =>
        ({
          id: 'agex_dead_local',
          parentId: 'agex_p',
          state: 'active',
          endedAt: null,
          processStatus: 'connected',
          outcome: null,
          endReason: null,
          report: null,
          runtime: {
            provider: '876-daemon',
            authority: 'projects',
            accessMode: 'trusted',
            machineId: 'machine_here',
            pid: 999997,
          },
        }) as never,
    })

    const code = await commandWait(
      host(),
      out,
      ['agex_dead_local', '--timeout', '5000', '--json'],
      {
        api: deadPidApi,
        machineId: 'machine_here',
        isProcessAlive: async () => false,
        pollMs: 50,
      }
    )
    expect(code).toBe(1)
    expect(JSON.parse(lines[0]!)).toMatchObject({
      executionId: 'agex_dead_local',
      runtimeStatus: 'lost',
      endReason: 'lost',
      waitReason: 'process-gone',
      reason: 'process-gone',
    })

    // Same dead PID on a DIFFERENT machine must not be falsely treated as gone here.
    lines = []
    const remoteCode = await commandWait(
      host(),
      out,
      ['agex_dead_local', '--timeout', '150', '--json'],
      {
        api: deadPidApi,
        machineId: 'machine_other',
        isProcessAlive: async () => false,
        pollMs: 50,
      }
    )
    expect(remoteCode).toBe(2)
    expect(JSON.parse(lines[0]!)).toMatchObject({
      timedOut: true,
      reason: 'timeout',
    })
  })

  it('returns report-final immediately when a worker files a final report even if its local process is still running', async () => {
    const executionId = 'agex_final_lingering'
    await launch(executionId, ['sleep', '30'])
    const finalReportApi: DaemonApi = withWholeSession({
      ...api,
      session: async () =>
        ({
          id: executionId,
          parentId: 'agex_p',
          state: 'active',
          endedAt: null,
          processStatus: 'connected',
          outcome: null,
          endReason: null,
          report: {
            id: 'rep_final_1',
            status: 'final',
            result: 'completed',
            title: 'Final report',
            summary: 'Fixed PROJ-244',
            submittedAt: '2026-12-01T14:00:00Z',
          },
        }) as never,
    })

    const code = await commandWait(
      host(),
      out,
      [executionId, '--timeout', '5000', '--json'],
      { api: finalReportApi, pollMs: 50 }
    )
    expect(code).toBe(0)
    expect(JSON.parse(lines[0]!)).toMatchObject({
      executionId,
      runtimeStatus: 'reported',
      endReason: 'completed',
      waitReason: 'report-final',
      reason: 'report-final',
      reportId: 'rep_final_1',
      endDetail: 'Fixed PROJ-244',
    })
    await commandCancel(host(), out, [executionId])
  })

  it('baselines already final-reported children on --any and returns when another child files a final report', async () => {
    let polls = 0
    const anyReportApi: DaemonApi = withWholeSession({
      ...api,
      session: async () => {
        polls += 1
        return {
          id: 'agex_p',
          parentId: null,
          state: 'active',
          endedAt: null,
          processStatus: 'connected',
          children: [
            {
              id: 'agex_already_reported',
              parentId: 'agex_p',
              state: 'active',
              endedAt: null,
              processStatus: 'connected',
              outcome: null,
              endReason: null,
              report: {
                id: 'rep_old_final',
                status: 'final',
                result: 'completed',
                title: 'Old report',
                submittedAt: '2026-12-01T13:00:00Z',
              },
            },
            {
              id: 'agex_second_worker',
              parentId: 'agex_p',
              state: 'active',
              endedAt: null,
              processStatus: 'connected',
              outcome: null,
              endReason: null,
              report:
                polls >= 3
                  ? {
                      id: 'rep_second_final',
                      status: 'final',
                      result: 'completed',
                      title: 'Second report',
                      submittedAt: '2026-12-01T14:05:00Z',
                    }
                  : {
                      id: 'rep_second_partial',
                      status: 'partial',
                      result: 'partial',
                      title: 'WIP',
                      submittedAt: '2026-12-01T14:01:00Z',
                    },
            },
          ],
        } as never
      },
    })

    const code = await commandWait(
      host(),
      out,
      ['--any', '--parent', 'agex_p', '--timeout', '3000', '--json'],
      { api: anyReportApi, pollMs: 50 }
    )
    expect(code).toBe(0)
    expect(JSON.parse(lines[0]!)).toMatchObject({
      executionId: 'agex_second_worker',
      runtimeStatus: 'reported',
      waitReason: 'report-final',
      reason: 'report-final',
      reportId: 'rep_second_final',
    })
  })

  it('end-to-end: stops a stalled connected worker whose account hits quota in the local UsageLedger and returns quota-exhausted from eight76 wait', async () => {
    await daemon?.stop()
    daemon = null

    const deliveredOps: Array<{ kind: string; body: Record<string, unknown> }> =
      []
    const trackingApi: DaemonApi = withWholeSession({
      session: async (id) =>
        ({
          id,
          parentId: 'agex_p',
          state: 'active',
          endedAt: null,
          processStatus: 'connected',
          outcome: null,
          endReason: null,
          report: null,
        }) as never,
      reports: async () => [],
      briefScope: async () => null,
      deliver: async (op) => {
        deliveredOps.push({
          kind: op.kind,
          body: op.body as Record<string, unknown>,
        })
        return { ok: true }
      },
    })
    daemon = await runDaemon({
      homeDir: home,
      env: { PROJECTS_DAEMON_DIR: join(home, 'daemon') },
      version: 'test',
      api: () => trackingApi,
      timing: {
        pollMs: 40,
        quotaPollMs: 40,
        reportWaitMs: 0,
        reportPollMs: 10,
        killGraceMs: 200,
      },
      readMeminfo: async () => 'MemAvailable: 8388608 kB',
      readPressure: async () => 'some avg10=0.00',
    })

    const { createDaemonClient, daemonPaths } =
      await import('@876/projects/agent-daemon')
    const { UsageLedger } = await import('./usage-ledger.js')
    const client = createDaemonClient(
      daemonPaths(home, { PROJECTS_DAEMON_DIR: join(home, 'daemon') }).socket
    )

    const executionId = 'agex_e2e_quota'
    await client.call('launch', {
      executionId,
      parentExecutionId: 'agex_p',
      command: [process.execPath, '-e', 'setInterval(() => {}, 1000)'],
      env: {},
      cwd: home,
      harness: 'agy',
      model: 'gemini-4-neon',
      accountRef: 'acct_agy3',
    })

    const ledger = new UsageLedger({ homeDir: home })
    const nowSec = Math.floor(Date.now() / 1000) + 2
    setTimeout(() => {
      void ledger.record([
        {
          harnessKey: 'agy',
          accountRef: 'acct_agy3',
          bucket: 'gemini',
          windowKind: 'daily',
          windowMinutes: 1440,
          scopeModel: null,
          state: 'exhausted',
          provenance: 'reader',
          usedPercent: 100,
          resetsAt: nowSec + 3600,
          observedAt: nowSec,
        },
      ])
    }, 100)

    const code = await commandWait(
      host(),
      out,
      [executionId, '--timeout', '5000', '--json'],
      { api: trackingApi, pollMs: 50 }
    )
    expect(code).toBe(3)
    const parsed = JSON.parse(lines[0]!)
    expect(parsed).toMatchObject({
      executionId,
      endReason: 'usage-limit',
      waitReason: 'quota-exhausted',
      reason: 'quota-exhausted',
    })
    expect(parsed.runtimeStatus).not.toBe('connected')

    await vi.waitFor(
      () => {
        expect(
          deliveredOps.some(
            (op) =>
              op.kind === 'runtime-update' &&
              (op.body.runtimeStatus === 'exited' ||
                op.body.runtimeStatus === 'startup_failed') &&
              op.body.endReason === 'usage-limit'
          )
        ).toBe(true)
      },
      { timeout: 5000 }
    )
  }, 15_000)

  it('normalizes catalog harness keys and reads runtime.metadata.accountRef when checking quota from API sessions', async () => {
    const startedIso = new Date(Date.now() - 10_000).toISOString()
    const freshActivityIso = new Date().toISOString()
    let seenScope: {
      harness: string
      accountRef: string
      sinceSec: number
    } | null = null
    const catalogApi: DaemonApi = withWholeSession({
      ...api,
      session: async () =>
        ({
          id: 'agex_catalog_quota',
          parentId: 'agex_p',
          state: 'active',
          endedAt: null,
          processStatus: 'connected',
          startedAt: startedIso,
          lastActivityAt: freshActivityIso,
          outcome: null,
          endReason: null,
          report: null,
          identity: {
            harness: { value: 'antigravity', source: 'runtime' },
            model: { value: 'gemini-4-neon', source: 'runtime' },
          },
          runtime: {
            provider: '876-daemon',
            authority: 'projects',
            accessMode: 'trusted',
            machineId: 'machine_other',
            metadata: { accountRef: 'acct_agy3' },
          },
        }) as never,
    })

    const code = await commandWait(
      host(),
      out,
      ['agex_catalog_quota', '--timeout', '5000', '--json'],
      {
        api: catalogApi,
        machineId: 'machine_here',
        checkAccountQuota: async (scope) => {
          seenScope = {
            harness: scope.harness,
            accountRef: scope.accountRef,
            sinceSec: scope.sinceSec,
          }
          return {
            exhausted: true,
            observedAt: scope.sinceSec + 1,
            detail: 'Account quota exhausted for agy/gemini.',
            bucket: 'gemini',
          }
        },
        pollMs: 50,
      }
    )

    expect(code).toBe(3)
    expect(seenScope).toMatchObject({
      harness: 'agy',
      accountRef: 'acct_agy3',
    })
    // sinceSec tracks startedAt rather than a newer local activity timestamp.
    expect(seenScope!.sinceSec).toBeLessThanOrEqual(
      Math.floor(Date.now() / 1000) - 9
    )
    expect(JSON.parse(lines[0]!)).toMatchObject({
      executionId: 'agex_catalog_quota',
      runtimeStatus: 'stalled',
      endReason: 'usage-limit',
      waitReason: 'quota-exhausted',
      reason: 'quota-exhausted',
    })
  })

  it('returns process-gone when a managed connected session on this machine has no PID and is absent from the local daemon', async () => {
    const missingFromDaemonApi: DaemonApi = withWholeSession({
      ...api,
      session: async () =>
        ({
          id: 'agex_missing_local',
          parentId: 'agex_p',
          state: 'active',
          endedAt: null,
          processStatus: 'connected',
          processAuthority: 'projects',
          outcome: null,
          endReason: null,
          report: null,
          runtime: {
            provider: '876-daemon',
            authority: 'projects',
            accessMode: 'trusted',
            machineId: 'machine_here',
            pid: null,
          },
        }) as never,
    })

    const code = await commandWait(
      host(),
      out,
      ['agex_missing_local', '--timeout', '5000', '--json'],
      {
        api: missingFromDaemonApi,
        machineId: 'machine_here',
        pollMs: 50,
      }
    )
    expect(code).toBe(1)
    expect(JSON.parse(lines[0]!)).toMatchObject({
      executionId: 'agex_missing_local',
      runtimeStatus: 'lost',
      endReason: 'lost',
      waitReason: 'process-gone',
      reason: 'process-gone',
    })
  })

  it('reports queued-to-admitted transitions in text mode and includes admission in --json output (PROJ-247)', async () => {
    let poll = 0
    const fakeClient = {
      call: vi.fn(async (method: string) => {
        if (method === 'status') {
          poll += 1
          return {
            processes: [
              {
                executionId: 'agex_wait_adm',
                phase: poll === 1 ? 'queued' : 'running',
                managed: true,
                queuedReason: poll === 1 ? '2 workers running (limit 2)' : null,
                admission:
                  poll === 1
                    ? {
                        machineLabel: 'hz-main',
                        decision: 'queued',
                        reasonCode: 'MACHINE_AT_CAPACITY',
                        reason: '2 workers running (limit 2)',
                        queuePosition: 1,
                        numbers: { availableMb: 400, requiredMb: 1500 },
                      }
                    : null,
              },
            ],
          }
        }
        if (method === 'events.next') {
          if (poll < 2) return { event: null }
          return {
            event: {
              seq: 1,
              executionId: 'agex_wait_adm',
              parentExecutionId: 'agex_p',
              runtimeStatus: 'exited',
              endReason: 'completed',
              reportId: 'rep_adm',
            },
          }
        }
        return {}
      }),
    } as unknown as DaemonClient

    const initialAdmission = {
      machineLabel: 'hz-main',
      decision: 'queued' as const,
      reasonCode: 'MACHINE_AT_CAPACITY',
      reason: '2 workers running (limit 2)',
      queuePosition: 1,
      numbers: { availableMb: 400, requiredMb: 1500 },
    }
    const textCode = await commandWait(
      host(),
      out,
      ['agex_wait_adm', '--timeout', '5000'],
      { client: fakeClient, api: null, pollMs: 20, admission: initialAdmission }
    )
    expect(textCode).toBe(0)
    expect(lines.some((line) => line.includes('Admitted agex_wait_adm'))).toBe(
      true
    )

    lines = []
    const timeoutClient = {
      call: vi.fn(async (method: string) => {
        if (method === 'status') {
          return {
            processes: [
              {
                executionId: 'agex_wait_timeout',
                phase: 'queued',
                managed: true,
                queuedReason: '2 workers running (limit 2)',
                admission: initialAdmission,
              },
            ],
          }
        }
        return { event: null }
      }),
    } as unknown as DaemonClient
    const timeoutCode = await commandWait(
      host(),
      out,
      ['agex_wait_timeout', '--timeout', '0', '--json'],
      {
        client: timeoutClient,
        api: null,
        pollMs: 20,
        admission: initialAdmission,
      }
    )
    expect(timeoutCode).toBe(2)
    expect(JSON.parse(lines[0]!)).toMatchObject({
      timedOut: true,
      admission: {
        decision: 'queued',
        reasonCode: 'MACHINE_AT_CAPACITY',
        numbers: { availableMb: 400, requiredMb: 1500 },
      },
    })
  })
})
