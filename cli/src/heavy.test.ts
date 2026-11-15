import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { DaemonClient, DaemonHttpApi, HeavyCheckResult, HeavyStatus } from '@876/projects/agent-daemon'
import { commandHeavy, formatHeavyCheck, parseHeavyArgs, runHeavyCommand } from './heavy.js'
import { managedCommand } from './daemon/processes.js'
import { OperationLease } from './daemon/operation-lock.js'
import * as operationLock from './daemon/operation-lock.js'
import { systemdUnit } from './daemon/service.js'
import { isProcessAlive } from './daemon/watcher.js'

const env = { homeDir: '/synthetic-home', pathDirs: [], platform: 'linux' as const, pathSeparator: ':' }
const args = ['--class', 'test', '--key', 'projects:test', '--', 'node', '-e', 'process.exit(0)']
beforeEach(() => { vi.clearAllMocks() })
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllEnvs() })

describe('heavy CLI', () => {
  it('parses durations, install class, check mode, stats mode, and preserves command arguments', () => {
    expect(parseHeavyArgs(['--class', 'check', '--max-wait', '2m', '--', 'node', '-e', 'a b'])).toMatchObject({ mode: 'run', maxWaitMs: 120000, command: ['node', '-e', 'a b'] })
    expect(parseHeavyArgs(['--class', 'install', '--', 'pnpm', 'install'])).toMatchObject({ mode: 'run', jobClass: 'install', command: ['pnpm', 'install'] })
    expect(parseHeavyArgs(['--check', '--json'])).toEqual({ mode: 'check', json: true })
    expect(parseHeavyArgs(['stats', '--since', '7d', '--json'])).toEqual({ mode: 'stats', args: ['--since', '7d', '--json'] })
  })
  it.each([
    ['--class', 'test', '--on', 'main', '--', 'node'],
    ['--class', 'deploy', '--', 'node'],
    ['--class', 'test', '--max-wait', 'NaNm', '--', 'node'],
    ['--class', 'test', '--max-wait', '0m', '--', 'node'],
    ['--class', 'test', '--key', 'token=secret', '--', 'node'],
    ['--check', '--', 'node'],
  ])('rejects invalid input %j', (...input) => { expect(() => parseHeavyArgs(input)).toThrow() })
  it.each(['check', 'test', 'build'])('fails open for %s with one warning', async (jobClass) => {
    const out = { log: vi.fn() }
    const run = vi.fn(async () => 7)
    const client = { call: vi.fn().mockRejectedValue(new Error('offline')) } as DaemonClient
    expect(await commandHeavy(env, out, ['--class', jobClass, '--', 'node'], { client, run })).toBe(7)
    expect(out.log).toHaveBeenCalledExactlyOnceWith('Warning: daemon unavailable; running heavy command directly.')
    expect(run).toHaveBeenCalledOnce()
  })
  it.each(['deploy', 'migrate'])('fails closed for %s', async (jobClass) => {
    const run = vi.fn(async () => 0)
    const client = { call: vi.fn().mockRejectedValue(new Error('offline')) } as DaemonClient
    expect(await commandHeavy(env, { log: vi.fn() }, ['--class', jobClass, '--lock', 'deploy:projects', '--', 'node'], { client, run })).toBe(75)
    expect(run).not.toHaveBeenCalled()
  })
  it.each([false, true])('holds an API lock around the command (acquisition refused: %s)', async (refused) => {
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'exec_orchestrator')
    const post = vi.fn(async (path: string) => {
      if (path.endsWith('/acquire')) return refused
        ? { data: null, error: { code: 'projects/operation-lock-held', message: 'Held' } }
        : { data: { fencingToken: '12' }, error: null }
      return { data: { released: true }, error: null }
    })
    vi.spyOn(operationLock, 'resolveLockHttp').mockResolvedValue({ post } as unknown as DaemonHttpApi)
    const call = vi.fn(async (method: string) => {
      if (method === 'heavy.enqueue') return { id: 'job', state: 'admitted' }
      if (method === 'heavy.started') return { accepted: true }
      return {}
    })
    const run = vi.fn(async () => 17)
    const result = await commandHeavy(env, { log: vi.fn() }, ['--class', 'deploy', '--lock', 'deploy:projects', '--', 'node'], {
      client: { call } as DaemonClient, run,
    })
    expect(result).toBe(refused ? 75 : 17)
    if (refused) expect(run).not.toHaveBeenCalled()
    else {
      expect(run).toHaveBeenCalledOnce()
      expect(post).toHaveBeenLastCalledWith('/delivery/operation-locks/release', expect.objectContaining({
        scope: 'deploy:projects', holderExecutionId: 'exec_orchestrator', fencingToken: '12',
      }), expect.any(AbortSignal))
    }
    expect(call).toHaveBeenCalledWith('heavy.finish', { id: 'job' })
  })
  it('prints queued and admitted once and returns the command exit code', async () => {
    vi.useFakeTimers()
    let status: HeavyStatus = { id: 'job', state: 'queued', reason: 'memory pressure' }
    const call = vi.fn(async (method: string) => {
      if (method === 'heavy.enqueue') return status
      if (method === 'heavy.status') return { id: 'job', state: 'admitted' }
      if (method === 'heavy.started') return { accepted: true }
      return {}
    })
    const out = { log: vi.fn() }
    const run = vi.fn(async () => 9)
    const result = commandHeavy(env, out, args, { client: { call } as DaemonClient, run })
    await vi.waitFor(() => expect(call).toHaveBeenCalledWith('heavy.enqueue', expect.anything(), 15000))
    await vi.advanceTimersByTimeAsync(1000)
    expect(await result).toBe(9)
    expect(out.log.mock.calls.map(([line]) => line)).toEqual(['Queued projects:test: memory pressure', 'Admitted projects:test'])
    expect(call).toHaveBeenCalledWith('heavy.finish', { id: 'job' })
  })
  it('writes the 5-line host-busy block to stderr and returns 75 after maximum wait', async () => {
    const expiredStatus: HeavyStatus = {
      id: 'job',
      state: 'expired',
      machine: 'agents-1',
      reason: '1 heavy jobs running (limit 1)',
      retryAfterSec: 90,
      holder: {
        pid: 4242,
        startTime: '111',
        key: 'repo:build',
        provenance: 'observed',
        command: 'cargo build',
        rssMb: 2048,
        peakMb: 2048,
        startedAt: Date.now() - 30_000,
        who: 'codex-2',
      },
    }
    const call = vi.fn(async (method: string) => method === 'heavy.enqueue' ? expiredStatus : {})
    const out = { log: vi.fn() }
    const stderr = vi.fn()
    const run = vi.fn(async () => 0)
    expect(await commandHeavy(env, out, args, { client: { call } as DaemonClient, run, stderr })).toBe(75)
    expect(stderr).toHaveBeenCalledOnce()
    const block = String(stderr.mock.calls[0]?.[0])
    expect(block).toContain('876-host-busy: machine=agents-1 class=test key=projects:test waited=0s retry-after=90s')
    expect(block).toContain('holder: cargo build (pid 4242, 2.0 GB, running 30s, codex-2)')
    expect(block).toContain('This command did NOT run.')
    expect(block).toContain('could-not-run-here: host busy.')
    expect(call).toHaveBeenCalledWith('heavy.finish', { id: 'job', expired: true })
    expect(run).not.toHaveBeenCalled()
  })

  it('supports heavy --check over socket and identical offline fallback formatting (exit 0 free / 75 busy)', async () => {
    const freeSnapshot: HeavyCheckResult = {
      machine: 'box-1',
      busy: false,
      concurrencyCap: 2,
      memAvailableMb: 4500,
      totalMemoryMb: 8192,
      reserveMb: 1536,
      memoryPressure: 2,
      admitted: [],
      queued: [],
      observed: [],
      holders: [],
    }
    const busySnapshot: HeavyCheckResult = {
      ...freeSnapshot,
      busy: true,
      busyReason: '1 heavy jobs running (limit 1)',
      retryAfterSec: 60,
      queued: [
        {
          id: 'queued-check',
          key: 'projects:check',
          jobClass: 'check',
          provenance: 'guarded',
          position: 1,
          costMb: 1536,
          who: 'exec_waiter',
          waitedMs: 5000,
          behindKey: 'observed:cargo:test',
        },
      ],
      observed: [
        {
          pid: 555,
          startTime: '999',
          key: 'observed:cargo:test',
          command: 'cargo test',
          argv: ['cargo', 'test'],
          rssMb: 2048,
          cpuCores: 1.2,
          startedAt: Date.now() - 10_000,
          who: 'exec_x',
        },
      ],
      holders: [
        {
          pid: 555,
          startTime: '999',
          key: 'observed:cargo:test',
          provenance: 'observed',
          command: 'cargo test',
          rssMb: 2048,
          peakMb: 2048,
          startedAt: Date.now() - 10_000,
          who: 'exec_x',
        },
      ],
    }

    const socketOut = { log: vi.fn() }
    const onlineClient = {
      call: vi.fn(async (method: string) =>
        method === 'heavy.check' ? busySnapshot : {}
      ),
    } as DaemonClient
    expect(await commandHeavy(env, socketOut, ['--check'], { client: onlineClient })).toBe(75)

    const offlineOut = { log: vi.fn() }
    const offlineClient = {
      call: vi.fn().mockRejectedValue(new Error('offline')),
    } as DaemonClient
    const localCheck = vi.fn(async () => busySnapshot)
    expect(await commandHeavy(env, offlineOut, ['--check'], { client: offlineClient, localCheck })).toBe(75)
    expect(offlineOut.log.mock.calls[0]?.[0]).toBe(socketOut.log.mock.calls[0]?.[0])
    expect(socketOut.log.mock.calls[0]?.[0]).toContain('busy (box-1): 1 heavy jobs running (limit 1)')
    expect(socketOut.log.mock.calls[0]?.[0]).toContain('retry-after: 60s')
    expect(socketOut.log.mock.calls[0]?.[0]).toContain('queued #1: projects:check (check, 5s, exec_waiter, behind observed:cargo:test)')

    const freeOut = { log: vi.fn() }
    localCheck.mockResolvedValueOnce(freeSnapshot)
    expect(await commandHeavy(env, freeOut, ['--check'], { client: offlineClient, localCheck })).toBe(0)
    expect(freeOut.log.mock.calls[0]?.[0]).toBe(formatHeavyCheck(freeSnapshot))

    localCheck.mockResolvedValueOnce(freeSnapshot)
    expect(
      await commandHeavy(env, { log: vi.fn() }, ['--check', '--class', 'build', '--key', 'projects:build'], {
        client: offlineClient,
        localCheck,
      })
    ).toBe(0)
    expect(localCheck).toHaveBeenLastCalledWith({
      homeDir: env.homeDir,
      jobClass: 'build',
      key: 'projects:build',
    })
  })

  it('dispatches heavy stats to stats command handler', async () => {
    const out = { log: vi.fn() }
    const stats = vi.fn(async () => 0)
    expect(await commandHeavy(env, out, ['stats', '--since', '7d'], { stats })).toBe(0)
    expect(stats).toHaveBeenCalledWith(env, out, ['--since', '7d'])
  })
  it('preserves real exit codes and OOM inheritance', async () => {
    const out = { log: vi.fn() }
    const script = process.platform === 'linux'
      ? 'if (require("node:fs").readFileSync("/proc/self/oom_score_adj", "utf8").trim() !== "500") process.exit(99); process.exit(17)'
      : 'process.exit(17)'
    expect(await runHeavyCommand([process.execPath, '-e', script], { out })).toBe(17)
    expect(managedCommand(['node', 'a b'], 'linux')).toEqual(['/bin/sh', '-c', 'echo 500 > /proc/self/oom_score_adj || exit 75; exec "$@"', 'eight76-job', 'node', 'a b'])
    expect(systemdUnit({ node: '/node', daemonEntry: '/daemon', path: '/bin' })).toContain('OOMScoreAdjust=-500')
  })
  it('stops a running command when its daemon admission disappears', async () => {
    const out = { log: vi.fn() }
    expect(await runHeavyCommand([process.execPath, '-e', 'setInterval(() => {}, 1000)'], {
      out, verify: async () => false,
    })).toBe(75)
    expect(out.log).toHaveBeenCalledExactlyOnceWith('Operation lease or daemon connection lost; stopping command.')
  })
  it.runIf(process.platform === 'linux')('preserves a killed command as exit 137', async () => {
    expect(await runHeavyCommand([process.execPath, '-e', 'process.kill(process.pid, "SIGKILL")'], {
      out: { log: vi.fn() },
    })).toBe(137)
  })
  it.runIf(process.platform === 'linux')('waits for surviving command children before returning', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'eight76-heavy-children-'))
    try {
      const pidFile = join(dir, 'child.pid')
      const script = 'const child = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" }); require("node:fs").writeFileSync(process.argv[1], String(child.pid)); process.exit(0)'
      expect(await runHeavyCommand([process.execPath, '-e', script, pidFile], { out: { log: vi.fn() } })).toBe(0)
      expect(await isProcessAlive(Number(await readFile(pidFile, 'utf8')), null)).toBe(false)
    } finally { await rm(dir, { recursive: true, force: true }) }
  })
})

describe('operation lease', () => {
  it('renews every TTL/3, reports a lost lease and releases the exact fencing token', async () => {
    vi.useFakeTimers()
    const post = vi.fn().mockResolvedValue({ data: { fencingToken: '42' }, error: null })
    const lease = await OperationLease.acquire({ post } as unknown as DaemonHttpApi, {
      scope: 'deploy:projects', holderExecutionId: 'exec_orchestrator', machineId: 'agents', ttlSeconds: 90,
    })
    expect(lease.error).toBeNull()
    const lost = vi.fn()
    lease.data!.start(lost)
    await vi.advanceTimersByTimeAsync(29999)
    expect(post).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(post).toHaveBeenCalledTimes(2)
    post.mockResolvedValueOnce({ data: null, error: { code: 'projects/operation-lock-lost' } })
    await vi.advanceTimersByTimeAsync(30000)
    expect(lost).toHaveBeenCalledOnce()
    await lease.data!.release()
    expect(post).toHaveBeenLastCalledWith('/delivery/operation-locks/release', expect.objectContaining({ fencingToken: '42', machineId: 'agents' }), expect.any(AbortSignal))
    await vi.advanceTimersByTimeAsync(90000)
    expect(post).toHaveBeenCalledTimes(4)
  })
})
