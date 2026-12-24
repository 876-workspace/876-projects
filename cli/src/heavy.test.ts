import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type {
  DaemonClient,
  DaemonHttpApi,
  HeavyCheckResult,
  HeavyStatus,
} from '@876/projects/agent-daemon'
import {
  MAX_VERIFY_OUTPUT_BYTES,
  TailByteBuffer,
  commandHeavy,
  formatHeavyCheck,
  formatHeavyQueue,
  parseHeavyArgs,
  parseVitestCounts,
  runHeavyCommand,
  stripAnsi,
} from './heavy.js'
import type { HeavyVerificationApi } from './daemon/api.js'
import type { VerificationFingerprintResult } from './daemon/fingerprint.js'
import { managedCommand } from './daemon/processes.js'
import { OperationLease } from './daemon/operation-lock.js'
import * as operationLock from './daemon/operation-lock.js'
import { systemdUnit } from './daemon/service.js'
import { isProcessAlive } from './daemon/watcher.js'

const env = {
  homeDir: '/synthetic-home',
  pathDirs: [],
  platform: 'linux' as const,
  pathSeparator: ':',
}
const args = [
  '--class',
  'test',
  '--key',
  'projects:test',
  '--',
  'node',
  '-e',
  'process.exit(0)',
]
beforeEach(() => {
  vi.clearAllMocks()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('heavy CLI', () => {
  it('parses install class, check mode, stats mode, remote --on, and preserves command arguments', () => {
    expect(
      parseHeavyArgs(['--class', 'check', '--', 'node', '-e', 'a b'])
    ).toMatchObject({ mode: 'run', command: ['node', '-e', 'a b'] })
    expect(
      parseHeavyArgs([
        '--class',
        'build',
        '--memory',
        '4g',
        '--',
        'pnpm',
        'build',
      ])
    ).toMatchObject({
      mode: 'run',
      jobClass: 'build',
      memoryMb: 4096,
      command: ['pnpm', 'build'],
    })
    expect(
      parseHeavyArgs([
        '--class',
        'test',
        '--memory-mb',
        '2048',
        '--',
        'pnpm',
        'test',
      ])
    ).toMatchObject({
      mode: 'run',
      jobClass: 'test',
      memoryMb: 2048,
      command: ['pnpm', 'test'],
    })
    expect(parseHeavyArgs(['--check', '--class', 'deploy', '--json'])).toEqual({
      mode: 'check',
      json: true,
      jobClass: 'deploy',
    })
    expect(
      parseHeavyArgs(['--class', 'install', '--', 'pnpm', 'install'])
    ).toMatchObject({
      mode: 'run',
      jobClass: 'install',
      command: ['pnpm', 'install'],
    })
    expect(parseHeavyArgs(['--check', '--json'])).toEqual({
      mode: 'check',
      json: true,
    })
    expect(parseHeavyArgs(['stats', '--since', '7d', '--json'])).toEqual({
      mode: 'stats',
      args: ['--since', '7d', '--json'],
    })
    expect(
      parseHeavyArgs(['--on', 'gpu-box', '--', 'pnpm', 'typecheck'])
    ).toEqual({
      mode: 'remote',
      machine: 'gpu-box',
      jobClass: 'check',
      script: 'typecheck',
      targets: [],
      key: expect.stringMatching(/:check$/),
    })
    expect(
      parseHeavyArgs([
        '--class',
        'test',
        '--on',
        'gpu-box',
        '--commit',
        'a'.repeat(40),
        '--',
        'pnpm',
        '--filter',
        './cli',
        'test',
        '--',
        'heavy',
      ])
    ).toMatchObject({
      mode: 'remote',
      machine: 'gpu-box',
      commit: 'a'.repeat(40),
      jobClass: 'test',
      script: 'test',
      workspaceFilter: './cli',
      targets: ['heavy'],
    })
  })
  it.each([
    ['--class', 'test', '--on', 'main', '--', 'node'],
    [
      '--class',
      'test',
      '--on',
      'main',
      '--lock',
      'scope:a',
      '--',
      'pnpm',
      'test',
    ],
    ['--class', 'deploy', '--on', 'main', '--', 'pnpm', 'build'],
    ['--class', 'migrate', '--on', 'main', '--', 'pnpm', 'build'],
    ['--class', 'install', '--on', 'main', '--', 'pnpm', 'test'],
    ['--on', 'main', '--', 'pnpm', 'install'],
    ['--on', 'main', '--', 'pnpm', 'deploy'],
    ['--on', 'main', '--', 'sh', '-c', 'pnpm test'],
    ['--on', 'main', '--', 'pnpm', '--filter', '../etc', 'test'],
    ['--on', 'main', '--', 'pnpm', 'test', '--config', 'evil.mjs'],
    ['--on', 'main', '--max-wait', '2h', '--', 'pnpm', 'test'],
    ['--class', 'test', '--commit', 'abcdef1', '--', 'pnpm', 'test'],
    ['--class', 'deploy', '--', 'node'],
    ['--class', 'test', '--max-wait', 'NaNm', '--', 'node'],
    ['--class', 'test', '--max-wait', '0m', '--', 'node'],
    ['--class', 'test', '--key', 'token=secret', '--', 'node'],
    ['--class', 'test', '--memory', '0', '--', 'node'],
    ['--class', 'test', '--memory', 'nope', '--', 'node'],
    ['--check', '--', 'node'],
  ])('rejects invalid input %j', (...input) => {
    expect(() => parseHeavyArgs(input)).toThrow()
  })
  it.each(['check', 'test', 'build'])(
    'fails open for %s with one warning',
    async (jobClass) => {
      const out = { log: vi.fn() }
      const run = vi.fn(async () => 7)
      const client = {
        call: vi.fn().mockRejectedValue(new Error('offline')),
      } as DaemonClient
      expect(
        await commandHeavy(env, out, ['--class', jobClass, '--', 'node'], {
          client,
          run,
        })
      ).toBe(7)
      expect(out.log).toHaveBeenCalledExactlyOnceWith(
        'Warning: daemon unavailable; running heavy command directly.'
      )
      expect(run).toHaveBeenCalledOnce()
    }
  )
  it.each(['deploy', 'migrate'])('fails closed for %s', async (jobClass) => {
    const run = vi.fn(async () => 0)
    const client = {
      call: vi.fn().mockRejectedValue(new Error('offline')),
    } as DaemonClient
    expect(
      await commandHeavy(
        env,
        { log: vi.fn() },
        ['--class', jobClass, '--lock', 'deploy:projects', '--', 'node'],
        { client, run }
      )
    ).toBe(75)
    expect(run).not.toHaveBeenCalled()
  })
  it.each([false, true])(
    'holds an API lock around the command (acquisition refused: %s)',
    async (refused) => {
      const homeDir = await mkdtemp(join(tmpdir(), '876-heavy-lock-'))
      try {
        vi.stubEnv('PROJECTS_EXECUTION_ID', 'exec_orchestrator')
        const post = vi.fn(async (path: string) => {
          if (path.endsWith('/acquire'))
            return refused
              ? {
                  data: null,
                  error: {
                    code: 'projects/operation-lock-held',
                    message: 'Held',
                  },
                }
              : { data: { fencingToken: '12' }, error: null }
          return { data: { released: true }, error: null }
        })
        vi.spyOn(operationLock, 'resolveLockHttp').mockResolvedValue({
          post,
        } as unknown as DaemonHttpApi)
        const call = vi.fn(async (method: string) => {
          if (method === 'heavy.enqueue')
            return { id: 'job', state: 'admitted' }
          if (method === 'heavy.started') return { accepted: true }
          return {}
        })
        const run = vi.fn(async () => 17)
        const result = await commandHeavy(
          { ...env, homeDir },
          { log: vi.fn() },
          ['--class', 'deploy', '--lock', 'deploy:projects', '--', 'node'],
          {
            client: { call } as DaemonClient,
            run,
          }
        )
        const persistedMachineId = (
          await readFile(join(homeDir, '.876', 'machine-id'), 'utf8')
        ).trim()
        expect(persistedMachineId).toMatch(/^[0-9a-f-]{36}$/i)
        expect(post).toHaveBeenCalledWith(
          '/delivery/operation-locks/acquire',
          expect.objectContaining({
            scope: 'deploy:projects',
            holderExecutionId: 'exec_orchestrator',
            machineId: persistedMachineId,
            ttlSeconds: 90,
          }),
          expect.any(AbortSignal)
        )
        expect(result).toBe(refused ? 75 : 17)
        if (refused) expect(run).not.toHaveBeenCalled()
        else {
          expect(run).toHaveBeenCalledOnce()
          expect(post).toHaveBeenLastCalledWith(
            '/delivery/operation-locks/release',
            expect.objectContaining({
              scope: 'deploy:projects',
              holderExecutionId: 'exec_orchestrator',
              fencingToken: '12',
            }),
            expect.any(AbortSignal)
          )
        }
        expect(call).toHaveBeenCalledWith('heavy.finish', { id: 'job' })
      } finally {
        await rm(homeDir, { recursive: true, force: true })
      }
    }
  )
  it('forwards --memory to heavy.enqueue as memoryMb (PROJ-251)', async () => {
    const call = vi.fn(async (method: string) => {
      if (method === 'heavy.enqueue')
        return { id: 'job_mem', state: 'admitted' }
      if (method === 'heavy.started') return { accepted: true }
      return {}
    })
    const run = vi.fn(async () => 0)
    expect(
      await commandHeavy(
        env,
        { log: vi.fn() },
        [
          '--class',
          'build',
          '--memory',
          '4g',
          '--key',
          'big:build',
          '--',
          'node',
        ],
        { client: { call } as DaemonClient, run }
      )
    ).toBe(0)
    expect(call).toHaveBeenCalledWith(
      'heavy.enqueue',
      expect.objectContaining({ jobClass: 'build', memoryMb: 4096 }),
      15000
    )
  })
  it('writes the 5-line host-busy block to stderr and returns 75 when the daemon defers the job', async () => {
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
    const call = vi.fn(async (method: string) =>
      method === 'heavy.enqueue' ? expiredStatus : {}
    )
    const out = { log: vi.fn() }
    const stderr = vi.fn()
    const run = vi.fn(async () => 0)
    expect(
      await commandHeavy(env, out, args, {
        client: { call } as DaemonClient,
        run,
        stderr,
      })
    ).toBe(75)
    expect(stderr).toHaveBeenCalledOnce()
    const block = String(stderr.mock.calls[0]?.[0])
    expect(block).toContain(
      '876-host-busy: machine=agents-1 class=test key=projects:test waited=0s retry-after=90s'
    )
    expect(block).toContain(
      'holder: cargo build (pid 4242, 2.0 GB, running 30s, codex-2)'
    )
    expect(block).toContain('This command did NOT run.')
    expect(block).toContain('could-not-run-here: host busy.')
    expect(call).toHaveBeenCalledWith('heavy.finish', {
      id: 'job',
      expired: true,
    })
    expect(run).not.toHaveBeenCalled()
  })

  it('supports heavy --check over socket and identical offline fallback formatting (exit 0 free / 75 busy)', async () => {
    const freeSnapshot: HeavyCheckResult = {
      machine: 'box-1',
      busy: false,
      concurrencyCap: 2,
      memAvailableMb: 4500,
      totalMemoryMb: 8192,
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
    expect(
      await commandHeavy(env, socketOut, ['--check'], { client: onlineClient })
    ).toBe(75)

    const offlineOut = { log: vi.fn() }
    const offlineClient = {
      call: vi.fn().mockRejectedValue(new Error('offline')),
    } as DaemonClient
    const localCheck = vi.fn(async () => busySnapshot)
    expect(
      await commandHeavy(env, offlineOut, ['--check'], {
        client: offlineClient,
        localCheck,
      })
    ).toBe(75)
    expect(offlineOut.log.mock.calls[0]?.[0]).toBe(
      socketOut.log.mock.calls[0]?.[0]
    )
    expect(socketOut.log.mock.calls[0]?.[0]).toContain(
      'busy (box-1): 1 heavy jobs running (limit 1)'
    )
    expect(socketOut.log.mock.calls[0]?.[0]).toContain('retry-after: 60s')
    expect(socketOut.log.mock.calls[0]?.[0]).toContain(
      'queued #1: projects:check (check, 5s, exec_waiter, behind observed:cargo:test)'
    )

    const freeOut = { log: vi.fn() }
    localCheck.mockResolvedValueOnce(freeSnapshot)
    expect(
      await commandHeavy(env, freeOut, ['--check'], {
        client: offlineClient,
        localCheck,
      })
    ).toBe(0)
    expect(freeOut.log.mock.calls[0]?.[0]).toBe(formatHeavyCheck(freeSnapshot))

    localCheck.mockResolvedValueOnce(freeSnapshot)
    expect(
      await commandHeavy(
        env,
        { log: vi.fn() },
        ['--check', '--class', 'build'],
        {
          client: offlineClient,
          localCheck,
        }
      )
    ).toBe(0)
    expect(localCheck).toHaveBeenLastCalledWith({
      homeDir: env.homeDir,
      jobClass: 'build',
    })
  })
  it('preserves real exit codes and OOM inheritance', async () => {
    const out = { log: vi.fn() }
    const script =
      process.platform === 'linux'
        ? 'if (require("node:fs").readFileSync("/proc/self/oom_score_adj", "utf8").trim() !== "500") process.exit(99); process.exit(17)'
        : 'process.exit(17)'
    expect(
      await runHeavyCommand([process.execPath, '-e', script], { out })
    ).toBe(17)
    expect(managedCommand(['node', 'a b'], 'linux')).toEqual([
      '/bin/sh',
      '-c',
      'echo 500 > /proc/self/oom_score_adj || exit 75; exec "$@"',
      'eight76-job',
      'node',
      'a b',
    ])
    expect(
      systemdUnit({ node: '/node', daemonEntry: '/daemon', path: '/bin' })
    ).toContain('OOMScoreAdjust=-500')
  })
  it('stops a running command when its daemon admission disappears', async () => {
    const out = { log: vi.fn() }
    expect(
      await runHeavyCommand(
        [process.execPath, '-e', 'setInterval(() => {}, 1000)'],
        {
          out,
          verify: async () => false,
        }
      )
    ).toBe(75)
    expect(out.log).toHaveBeenCalledExactlyOnceWith(
      'Operation lease or daemon connection lost; stopping command.'
    )
  })
  it.runIf(process.platform === 'linux')(
    'preserves a killed command as exit 137',
    async () => {
      expect(
        await runHeavyCommand(
          [process.execPath, '-e', 'process.kill(process.pid, "SIGKILL")'],
          {
            out: { log: vi.fn() },
          }
        )
      ).toBe(137)
    }
  )
  it.runIf(process.platform === 'linux')(
    'waits for surviving command children before returning',
    async () => {
      const dir = await mkdtemp(join(tmpdir(), 'eight76-heavy-children-'))
      try {
        const pidFile = join(dir, 'child.pid')
        const script =
          'const child = require("node:child_process").spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" }); require("node:fs").writeFileSync(process.argv[1], String(child.pid)); process.exit(0)'
        expect(
          await runHeavyCommand([process.execPath, '-e', script, pidFile], {
            out: { log: vi.fn() },
          })
        ).toBe(0)
        expect(
          await isProcessAlive(Number(await readFile(pidFile, 'utf8')), null)
        ).toBe(false)
      } finally {
        await rm(dir, { recursive: true, force: true })
      }
    }
  )
  it('submits remote heavy jobs with --on, polls to completion, prints output, and returns remote exit code', async () => {
    const commitSha = 'b'.repeat(40)
    const inspectRepo = vi.fn(async () => ({
      repoRoot: '/repo',
      repositoryUrl: 'https://github.com/876/projects.git',
      commitSha,
    }))
    let polls = 0
    const get = vi.fn(async (path: string) => {
      if (path.startsWith('/delivery/fleet')) {
        return {
          data: {
            object: 'fleet',
            machines: [
              {
                id: 'mach_gpu',
                label: 'gpu-worker',
                role: 'worker',
                online: true,
                draining: false,
              },
            ],
            suspendedRoutes: [],
          },
          error: null,
        }
      }
      polls += 1
      return {
        data: {
          object: 'daemon-command',
          id: 'dcmd_remote_1',
          kind: 'heavy_job',
          machineId: 'mach_gpu',
          machineLabel: 'gpu-worker',
          status: polls >= 2 ? 'succeeded' : 'running',
          requestedByExecutionId: null,
          createdAt: 100,
          acknowledgedAt: 101,
          startedAt: 102,
          finishedAt: polls >= 2 ? 110 : null,
          expiresAt: 1000,
          payload: {
            repositoryId: null,
            repositoryUrl: 'https://github.com/876/projects.git',
            commitSha,
            script: 'test',
            jobClass: 'test',
            workspaceFilter: './cli',
            targets: ['heavy'],
            key: 'projects:test',
            maxWaitMs: 1200000,
          },
          result:
            polls >= 2
              ? {
                  exitCode: 0,
                  busy: false,
                  outputTail: 'remote tests passed',
                  worktreeRemoved: true,
                  error: null,
                }
              : null,
        },
        error: null,
      }
    })
    const post = vi.fn(async () => ({
      data: {
        object: 'daemon-command',
        id: 'dcmd_remote_1',
        kind: 'heavy_job',
        machineId: 'mach_gpu',
        machineLabel: 'gpu-worker',
        status: 'pending',
        requestedByExecutionId: null,
        createdAt: 100,
        acknowledgedAt: null,
        startedAt: null,
        finishedAt: null,
        expiresAt: 1000,
        payload: {
          repositoryId: null,
          repositoryUrl: 'https://github.com/876/projects.git',
          commitSha,
          script: 'test',
          jobClass: 'test',
          workspaceFilter: './cli',
          targets: ['heavy'],
          key: 'projects:test',
          maxWaitMs: 1200000,
        },
        result: null,
      },
      error: null,
    }))
    const out = { log: vi.fn() }
    const exitCode = await commandHeavy(
      env,
      out,
      [
        '--on',
        'gpu-worker',
        '--key',
        'projects:test',
        '--',
        'pnpm',
        '--filter',
        './cli',
        'test',
        '--',
        'heavy',
      ],
      {
        http: { get, post } as unknown as DaemonHttpApi,
        inspectRepo,
        pollIntervalMs: 10,
      }
    )
    expect(exitCode).toBe(0)
    expect(post).toHaveBeenCalledWith(
      '/delivery/daemon/commands',
      expect.objectContaining({
        kind: 'heavy_job',
        machine: 'mach_gpu',
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha,
        script: 'test',
        jobClass: 'test',
        workspaceFilter: './cli',
        targets: ['heavy'],
        key: 'projects:test',
      }),
      expect.any(AbortSignal)
    )
    expect(out.log.mock.calls.map(([line]) => line)).toContain(
      'remote tests passed'
    )
  })
  it('returns exit 75 with busy info when target machine is busy or offline, and fails before submit on unpushed commit', async () => {
    const commitSha = 'c'.repeat(40)
    const getBusy = vi.fn(async (path: string) => {
      if (path.startsWith('/delivery/fleet')) {
        return {
          data: {
            object: 'fleet',
            machines: [
              {
                id: 'mach_busy',
                label: 'busy-host',
                role: 'worker',
                online: true,
                draining: false,
              },
            ],
            suspendedRoutes: [],
          },
          error: null,
        }
      }
      return {
        data: {
          object: 'daemon-command',
          id: 'dcmd_busy',
          kind: 'heavy_job',
          machineId: 'mach_busy',
          machineLabel: 'busy-host',
          status: 'busy',
          requestedByExecutionId: null,
          createdAt: 100,
          acknowledgedAt: 101,
          startedAt: null,
          finishedAt: 110,
          expiresAt: 1000,
          payload: {
            repositoryId: null,
            repositoryUrl: 'https://github.com/876/projects.git',
            commitSha,
            script: 'build',
            jobClass: 'build',
            workspaceFilter: null,
            targets: [],
            key: 'projects:build',
            maxWaitMs: 1200000,
          },
          result: {
            exitCode: 75,
            busy: true,
            outputTail: null,
            worktreeRemoved: true,
            error: 'Remote host busy: heavy slot unavailable',
          },
        },
        error: null,
      }
    })
    const postBusy = vi.fn(async () => ({
      data: {
        object: 'daemon-command',
        id: 'dcmd_busy',
        kind: 'heavy_job',
        machineId: 'mach_busy',
        machineLabel: 'busy-host',
        status: 'pending',
        requestedByExecutionId: null,
        createdAt: 100,
        acknowledgedAt: null,
        startedAt: null,
        finishedAt: null,
        expiresAt: 1000,
        payload: {
          repositoryId: null,
          repositoryUrl: 'https://github.com/876/projects.git',
          commitSha,
          script: 'build',
          jobClass: 'build',
          workspaceFilter: null,
          targets: [],
          key: 'projects:build',
          maxWaitMs: 1200000,
        },
        result: null,
      },
      error: null,
    }))
    const busyOut = { log: vi.fn() }
    const busyExit = await commandHeavy(
      env,
      busyOut,
      ['--on', 'busy-host', '--key', 'projects:build', '--', 'pnpm', 'build'],
      {
        http: { get: getBusy, post: postBusy } as unknown as DaemonHttpApi,
        inspectRepo: async () => ({
          repoRoot: '/repo',
          repositoryUrl: 'https://github.com/876/projects.git',
          commitSha,
        }),
        pollIntervalMs: 10,
      }
    )
    expect(busyExit).toBe(75)
    expect(busyOut.log.mock.calls.map(([line]) => line)).toContain(
      'Remote host busy: heavy slot unavailable'
    )

    const offlineOut = { log: vi.fn() }
    const offlinePost = vi.fn()
    const offlineExit = await commandHeavy(
      env,
      offlineOut,
      ['--on', 'offline-host', '--', 'pnpm', 'typecheck'],
      {
        http: {
          get: async () => ({
            data: {
              object: 'fleet',
              machines: [
                {
                  id: 'mach_off',
                  label: 'offline-host',
                  role: 'worker',
                  online: false,
                  draining: false,
                },
              ],
              suspendedRoutes: [],
            },
            error: null,
          }),
          post: offlinePost,
        } as unknown as DaemonHttpApi,
        inspectRepo: async () => ({
          repoRoot: '/repo',
          repositoryUrl: 'https://github.com/876/projects.git',
          commitSha,
        }),
      }
    )
    expect(offlineExit).toBe(75)
    expect(offlinePost).not.toHaveBeenCalled()

    const unpushedPost = vi.fn()
    const unpushedOut = { log: vi.fn() }
    const unpushedExit = await commandHeavy(
      env,
      unpushedOut,
      ['--on', 'busy-host', '--', 'pnpm', 'test'],
      {
        http: { get: getBusy, post: unpushedPost } as unknown as DaemonHttpApi,
        inspectRepo: async () => {
          throw new Error(`Commit ${commitSha} does not exist on remote origin`)
        },
      }
    )
    expect(unpushedExit).toBe(1)
    expect(unpushedPost).not.toHaveBeenCalled()
    expect(unpushedOut.log).toHaveBeenCalledWith(
      `Commit ${commitSha} does not exist on remote origin`
    )
  })
  it('authorizes --on via delegation env vars without host credentials and refuses host fallback if incomplete', async () => {
    const homeDir = await mkdtemp(join(tmpdir(), '876-heavy-delegation-'))
    try {
      await mkdir(join(homeDir, '.876'), { recursive: true })
      await writeFile(
        join(homeDir, '.876', 'credentials.json'),
        JSON.stringify({
          projectsApiUrl: 'https://host-creds.invalid',
          organizationId: 'org_host',
          apiKey: '876_sk_host_should_not_use',
        })
      )

      vi.stubEnv('PROJECTS_DELEGATION_TOKEN', 'pjdt_worker_only')
      vi.stubEnv('PROJECTS_API_URL', '')
      vi.stubEnv('PROJECTS_ORGANIZATION_ID', '')
      expect(await operationLock.resolveLockHttp(homeDir)).toBeNull()

      const commitSha = 'd'.repeat(40)
      vi.stubEnv('PROJECTS_API_URL', 'https://projects.delegation.test')
      vi.stubEnv('PROJECTS_ORGANIZATION_ID', 'org_worker')
      const fetchCalls: Array<{ url: string; auth: string | null }> = []
      const fetchMock = vi.fn(
        async (input: string | URL | Request, init?: RequestInit) => {
          const url =
            typeof input === 'string'
              ? input
              : input instanceof URL
                ? input.toString()
                : input.url
          const headers = new Headers(init?.headers)
          fetchCalls.push({ url, auth: headers.get('authorization') })
          if (url.includes('/delivery/fleet')) {
            return new Response(
              JSON.stringify({
                data: {
                  object: 'fleet',
                  machines: [
                    {
                      id: 'mach_worker',
                      label: 'worker-1',
                      role: 'worker',
                      online: true,
                      draining: false,
                    },
                  ],
                  suspendedRoutes: [],
                },
                error: null,
              }),
              { status: 200, headers: { 'content-type': 'application/json' } }
            )
          }
          if (
            init?.method === 'POST' &&
            url.endsWith('/delivery/daemon/commands')
          ) {
            return new Response(
              JSON.stringify({
                data: {
                  object: 'daemon-command',
                  id: 'dcmd_delegated',
                  kind: 'heavy_job',
                  machineId: 'mach_worker',
                  machineLabel: 'worker-1',
                  status: 'pending',
                  requestedByExecutionId: 'exec_worker',
                  createdAt: 100,
                  acknowledgedAt: null,
                  startedAt: null,
                  finishedAt: null,
                  expiresAt: 1000,
                  payload: {
                    repositoryId: null,
                    repositoryUrl: 'https://github.com/876/projects.git',
                    commitSha,
                    script: 'typecheck',
                    jobClass: 'check',
                    workspaceFilter: null,
                    targets: [],
                    key: 'projects:check',
                    maxWaitMs: 1200000,
                  },
                  result: null,
                },
                error: null,
              }),
              { status: 201, headers: { 'content-type': 'application/json' } }
            )
          }
          return new Response(
            JSON.stringify({
              data: {
                object: 'daemon-command',
                id: 'dcmd_delegated',
                kind: 'heavy_job',
                machineId: 'mach_worker',
                machineLabel: 'worker-1',
                status: 'succeeded',
                requestedByExecutionId: 'exec_worker',
                createdAt: 100,
                acknowledgedAt: 101,
                startedAt: 102,
                finishedAt: 105,
                expiresAt: 1000,
                payload: {
                  repositoryId: null,
                  repositoryUrl: 'https://github.com/876/projects.git',
                  commitSha,
                  script: 'typecheck',
                  jobClass: 'check',
                  workspaceFilter: null,
                  targets: [],
                  key: 'projects:check',
                  maxWaitMs: 1200000,
                },
                result: {
                  exitCode: 0,
                  busy: false,
                  outputTail: 'delegated typecheck ok',
                  worktreeRemoved: true,
                  error: null,
                },
              },
              error: null,
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          )
        }
      )
      vi.stubGlobal('fetch', fetchMock)

      const out = { log: vi.fn() }
      const exitCode = await commandHeavy(
        { ...env, homeDir },
        out,
        [
          '--on',
          'worker-1',
          '--key',
          'projects:check',
          '--',
          'pnpm',
          'typecheck',
        ],
        {
          inspectRepo: async () => ({
            repoRoot: '/repo',
            repositoryUrl: 'https://github.com/876/projects.git',
            commitSha,
          }),
          pollIntervalMs: 10,
        }
      )

      expect(exitCode).toBe(0)
      expect(fetchCalls).toEqual([
        {
          url: 'https://projects.delegation.test/v1/organizations/org_worker/delivery/fleet?machine=worker-1',
          auth: 'Bearer pjdt_worker_only',
        },
        {
          url: 'https://projects.delegation.test/v1/organizations/org_worker/delivery/daemon/commands',
          auth: 'Bearer pjdt_worker_only',
        },
        {
          url: 'https://projects.delegation.test/v1/organizations/org_worker/delivery/daemon/commands/dcmd_delegated',
          auth: 'Bearer pjdt_worker_only',
        },
      ])
      expect(out.log.mock.calls.map(([line]) => line)).toContain(
        'delegated typecheck ok'
      )
    } finally {
      await rm(homeDir, { recursive: true, force: true })
    }
  })
})

describe('operation lease', () => {
  it('renews every TTL/3, reports a lost lease and releases the exact fencing token', async () => {
    vi.useFakeTimers()
    const post = vi
      .fn()
      .mockResolvedValue({ data: { fencingToken: '42' }, error: null })
    const lease = await OperationLease.acquire(
      { post } as unknown as DaemonHttpApi,
      {
        scope: 'deploy:projects',
        holderExecutionId: 'exec_orchestrator',
        machineId: 'agents',
        ttlSeconds: 90,
      }
    )
    expect(lease.error).toBeNull()
    const lost = vi.fn()
    lease.data!.start(lost)
    await vi.advanceTimersByTimeAsync(29999)
    expect(post).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(post).toHaveBeenCalledTimes(2)
    post.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/operation-lock-lost' },
    })
    await vi.advanceTimersByTimeAsync(30000)
    expect(lost).toHaveBeenCalledOnce()
    await lease.data!.release()
    expect(post).toHaveBeenLastCalledWith(
      '/delivery/operation-locks/release',
      expect.objectContaining({ fencingToken: '42', machineId: 'agents' }),
      expect.any(AbortSignal)
    )
    await vi.advanceTimersByTimeAsync(90000)
    expect(post).toHaveBeenCalledTimes(4)
  })

  it('renews the lease past its TTL through separate bursts of status failures', async () => {
    vi.useFakeTimers()
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'exec_orchestrator')
    const homeDir = await mkdtemp(join(tmpdir(), '876-heavy-long-lease-'))
    try {
      const post = vi.fn(async (path: string) =>
        path.endsWith('/acquire')
          ? { data: { fencingToken: '77' }, error: null }
          : { data: { renewed: true }, error: null }
      )
      vi.spyOn(operationLock, 'resolveLockHttp').mockResolvedValue({
        post,
      } as unknown as DaemonHttpApi)
      let statusChecks = 0
      const call = vi.fn(
        async (method: string, _params: unknown, timeoutMs?: number) => {
          if (method === 'heavy.enqueue')
            return { id: 'job', state: 'admitted' }
          if (method === 'heavy.started') return { accepted: true }
          if (method === 'heavy.status') {
            statusChecks++
            expect(timeoutMs).toBe(10_000)
            if ([2, 3, 100, 101].includes(statusChecks)) {
              throw new Error('heavy.status timed out')
            }
            return { id: 'job', state: 'admitted' }
          }
          return {}
        }
      )
      const out = { log: vi.fn() }
      const result = commandHeavy(
        { ...env, homeDir },
        out,
        [
          '--class',
          'deploy',
          '--lock',
          'deploy:projects',
          '--',
          process.execPath,
          '-e',
          'setTimeout(() => {}, 300)',
        ],
        { client: { call } as unknown as DaemonClient }
      )
      await vi.waitFor(() =>
        expect(call).toHaveBeenCalledWith('heavy.started', expect.anything())
      )
      await vi.advanceTimersByTimeAsync(120_000)
      expect(await result).toBe(0)
      expect(statusChecks).toBe(120)
      expect(out.log).not.toHaveBeenCalledWith(
        'Operation lease or daemon connection lost; stopping command.'
      )
      const renewals = post.mock.calls.filter(
        ([path]) => path === '/delivery/operation-locks/renew'
      )
      expect(renewals).toEqual(
        Array.from({ length: 4 }, () => [
          '/delivery/operation-locks/renew',
          expect.objectContaining({ fencingToken: '77', ttlSeconds: 90 }),
          expect.any(AbortSignal),
        ])
      )
      expect(post).toHaveBeenLastCalledWith(
        '/delivery/operation-locks/release',
        expect.objectContaining({ fencingToken: '77' }),
        expect.any(AbortSignal)
      )
    } finally {
      await rm(homeDir, { recursive: true, force: true })
    }
  })

  it('stops a command when status keeps failing after two consecutive failures are tolerated', async () => {
    vi.useFakeTimers()
    let statusChecks = 0
    const call = vi.fn(
      async (method: string, _params: unknown, timeoutMs?: number) => {
        if (method === 'heavy.enqueue') return { id: 'job', state: 'admitted' }
        if (method === 'heavy.started') return { accepted: true }
        if (method === 'heavy.status') {
          statusChecks++
          expect(timeoutMs).toBe(10_000)
          throw new Error('heavy.status timed out')
        }
        return {}
      }
    )
    const out = { log: vi.fn() }
    const result = commandHeavy(
      env,
      out,
      [
        '--class',
        'test',
        '--',
        process.execPath,
        '-e',
        'setInterval(() => {}, 1000)',
      ],
      { client: { call } as unknown as DaemonClient }
    )
    await vi.waitFor(() =>
      expect(call).toHaveBeenCalledWith('heavy.started', expect.anything())
    )
    await vi.advanceTimersByTimeAsync(2_000)
    expect(statusChecks).toBe(2)
    expect(out.log).not.toHaveBeenCalledWith(
      'Operation lease or daemon connection lost; stopping command.'
    )
    await vi.advanceTimersByTimeAsync(1_000)
    expect(statusChecks).toBe(3)
    expect(await result).toBe(75)
    expect(out.log).toHaveBeenCalledWith(
      'Operation lease or daemon connection lost; stopping command.'
    )
  })
})

describe('heavy queued status polling', () => {
  const queuedArgs = [
    '--class',
    'build',
    '--key',
    'agent-tools-main:build',
    '--',
    'pnpm',
    'agent-tools:build',
  ]
  const transportError = (message: string, code = 'timeout') =>
    Object.assign(new Error(message), { code })

  it('retries a timed-out status call while queued and runs once admitted', async () => {
    vi.useFakeTimers()
    let polls = 0
    const call = vi.fn(
      async (method: string, _p?: unknown, timeoutMs?: number) => {
        if (method === 'heavy.enqueue')
          return { id: 'job', state: 'queued', reason: 'behind cli:test' }
        if (method === 'heavy.status') {
          polls++
          expect(timeoutMs).toBe(10_000)
          if (polls <= 3) throw transportError('heavy.status timed out')
          return { id: 'job', state: 'admitted' }
        }
        if (method === 'heavy.started') return { accepted: true }
        return {}
      }
    )
    const out = { log: vi.fn() }
    const run = vi.fn(async () => 0)
    const result = commandHeavy(env, out, queuedArgs, {
      client: { call } as unknown as DaemonClient,
      run,
    })
    await vi.waitFor(() =>
      expect(call).toHaveBeenCalledWith(
        'heavy.enqueue',
        expect.anything(),
        15000
      )
    )
    await vi.advanceTimersByTimeAsync(10_000)
    expect(await result).toBe(0)
    expect(polls).toBe(4)
    expect(run).toHaveBeenCalledOnce()
    expect(out.log).toHaveBeenCalledWith('Admitted agent-tools-main:build')
    expect(
      out.log.mock.calls.some(([line]) =>
        String(line).startsWith('Heavy work stopped')
      )
    ).toBe(false)
  })

  it('keeps waiting beyond the old timeout and runs when admitted', async () => {
    vi.useFakeTimers()
    let admitted = false
    const call = vi.fn(async (method: string) => {
      if (method === 'heavy.enqueue' || method === 'heavy.status')
        return {
          id: 'job',
          state: admitted ? 'admitted' : 'queued',
          reason: 'behind cli:test',
        }
      if (method === 'heavy.started') return { accepted: true }
      return {}
    })
    const out = { log: vi.fn() }
    const run = vi.fn(async () => 0)
    const result = commandHeavy(env, out, queuedArgs, {
      client: { call } as unknown as DaemonClient,
      run,
    })
    await vi.waitFor(() =>
      expect(call).toHaveBeenCalledWith(
        'heavy.enqueue',
        expect.anything(),
        15000
      )
    )
    await vi.advanceTimersByTimeAsync(21 * 60_000)
    expect(run).not.toHaveBeenCalled()
    expect(
      call.mock.calls.filter(([method]) => method === 'heavy.status').length
    ).toBeGreaterThan(1200)
    admitted = true
    await vi.advanceTimersByTimeAsync(1000)
    expect(await result).toBe(0)
    expect(run).toHaveBeenCalledOnce()
  })

  it('stops at once on a definite daemon refusal and names the command not run', async () => {
    vi.useFakeTimers()
    const call = vi.fn(async (method: string) => {
      if (method === 'heavy.enqueue')
        return { id: 'job', state: 'queued', reason: 'behind cli:test' }
      if (method === 'heavy.status')
        throw transportError('unknown job', 'heavy/unknown-job')
      return {}
    })
    const out = { log: vi.fn() }
    const run = vi.fn(async () => 0)
    const result = commandHeavy(env, out, queuedArgs, {
      client: { call } as unknown as DaemonClient,
      run,
    })
    await vi.waitFor(() =>
      expect(call).toHaveBeenCalledWith(
        'heavy.enqueue',
        expect.anything(),
        15000
      )
    )
    await vi.advanceTimersByTimeAsync(1_000)
    expect(await result).toBe(75)
    expect(run).not.toHaveBeenCalled()
    const message = out.log.mock.calls
      .map(([line]) => String(line))
      .find((line) => line.startsWith('Heavy work stopped'))
    expect(message).toContain('refused the queue status check')
    expect(message).toContain('unknown job')
    expect(message).toContain('not run: pnpm agent-tools:build')
  })
})

describe('heavy wait reasons (PROJ-225)', () => {
  it('repeats why a queued job waits at least once a minute', async () => {
    vi.useFakeTimers()
    let polls = 0
    const call = vi.fn(async (method: string) => {
      if (method === 'heavy.enqueue')
        return {
          id: 'job',
          state: 'queued',
          position: 1,
          reason: '2 heavy jobs running (limit 2)',
        }
      if (method === 'heavy.status') {
        polls++
        return polls < 130
          ? {
              id: 'job',
              state: 'queued',
              position: 1,
              reason: '1 heavy jobs running (limit 1)',
            }
          : { id: 'job', state: 'admitted' }
      }
      if (method === 'heavy.started') return { accepted: true }
      return {}
    })
    const out = { log: vi.fn() }
    const run = vi.fn(async () => 0)
    const result = commandHeavy(
      env,
      out,
      ['--class', 'test', '--key', 'projects:test', '--', 'node'],
      { client: { call } as unknown as DaemonClient, run }
    )
    await vi.waitFor(() =>
      expect(call).toHaveBeenCalledWith(
        'heavy.enqueue',
        expect.anything(),
        15000
      )
    )
    await vi.advanceTimersByTimeAsync(135_000)
    expect(await result).toBe(0)
    const still = out.log.mock.calls
      .map(([line]) => String(line))
      .filter((line) => line.startsWith('Still queued'))
    expect(still).toHaveLength(2)
    expect(still[0]).toContain('limit 1')
    expect(still[0]).toContain('#1')
  })

  it('lists the queue with each wait reason', async () => {
    const check: HeavyCheckResult = {
      machine: 'dev-host',
      busy: true,
      busyReason: '1 heavy job(s) queued',
      concurrencyCap: 2,
      memAvailableMb: 650,
      totalMemoryMb: 16_384,
      memoryPressure: 0,
      admitted: [],
      queued: [
        {
          id: 'a',
          key: 'projects:test',
          jobClass: 'test',
          provenance: 'queued',
          position: 1,
          costMb: 1536,
          who: 'exec_a',
          waitedMs: 125_000,
          reason: '1 heavy jobs running (limit 1)',
        },
        {
          id: 'b',
          key: 'cli:build',
          jobClass: 'build',
          provenance: 'queued',
          position: 2,
          costMb: 3072,
          who: 'exec_b',
          waitedMs: 5_000,
          reason: 'behind projects:test',
        },
      ],
      observed: [],
      holders: [],
    }
    const call = vi.fn(async (method: string) =>
      method === 'heavy.check' ? check : {}
    )
    const out = { log: vi.fn() }
    const http = {
      get: vi.fn(async () => ({
        data: null,
        error: { code: 'network/offline' },
      })),
    }
    expect(
      await commandHeavy(env, out, ['queue'], {
        client: { call } as unknown as DaemonClient,
        http: http as unknown as DaemonHttpApi,
      })
    ).toBe(0)
    const text = String(out.log.mock.calls[0]?.[0])
    expect(text).toBe(formatHeavyQueue(check))
    expect(text).toContain('#1 projects:test (test, exec_a, waited 2m')
    expect(text).toContain('limit 1')
    expect(text).toContain(
      '#2 cli:build (build, exec_b, waited 5s): behind projects:test'
    )
    expect(parseHeavyArgs(['queue', '--json'])).toEqual({
      mode: 'queue',
      json: true,
    })
    expect(() => parseHeavyArgs(['queue', '--bogus'])).toThrow('heavy queue')
  })
})

describe('heavy --verify', () => {
  const sampleFp = (
    fingerprint = 'f'.repeat(64)
  ): VerificationFingerprintResult => ({
    fingerprint,
    relCwd: '.',
    repoRoot: '/repo',
    toolchain: {
      node: 'v22.23.2',
      pnpm: '10.1.0',
      tsc: '5.9.3',
      vitest: '4.1.11',
      platform: 'linux',
    },
  })

  it('infers jobClass and default kind/level from --verify and validates options', () => {
    expect(
      parseHeavyArgs([
        '--verify',
        'cli-tests',
        '--',
        'pnpm',
        'exec',
        'vitest',
        'run',
      ])
    ).toMatchObject({
      mode: 'run',
      jobClass: 'test',
      verify: { name: 'cli-tests', kind: 'unit-test', level: 'worker' },
    })
    expect(
      parseHeavyArgs(['--verify', 'typecheck', '--', 'tsc', '--noEmit'])
    ).toMatchObject({
      mode: 'run',
      jobClass: 'check',
      verify: { name: 'typecheck', kind: 'typecheck', level: 'worker' },
    })
    expect(
      parseHeavyArgs(['--verify', 'web-build', '--', 'pnpm', 'vite', 'build'])
    ).toMatchObject({
      mode: 'run',
      jobClass: 'check',
      verify: { name: 'web-build', kind: 'build', level: 'worker' },
    })
    expect(
      parseHeavyArgs([
        '--class',
        'build',
        '--verify',
        'custom',
        '--kind',
        'integration-test',
        '--level',
        'orchestrator',
        '--',
        'node',
        'check.js',
      ])
    ).toMatchObject({
      mode: 'run',
      jobClass: 'build',
      verify: {
        name: 'custom',
        kind: 'integration-test',
        level: 'orchestrator',
      },
    })

    expect(() =>
      parseHeavyArgs(['--class', 'check', '--kind', 'typecheck', '--', 'tsc'])
    ).toThrow(/require --verify/i)
    expect(() =>
      parseHeavyArgs(['--verify', 'bad-kind', '--kind', 'bogus', '--', 'tsc'])
    ).toThrow(/Invalid --kind/)
    expect(() =>
      parseHeavyArgs([
        '--verify',
        'bad-level',
        '--level',
        'global',
        '--',
        'tsc',
      ])
    ).toThrow(/Invalid --level/)
  })

  it('strips ANSI escapes, parses vitest counts, and hashes exact last 64 KB output', async () => {
    const ansiLog = [
      '\x1b[32m ✓ \x1b[39m src/a.test.ts (3 tests)',
      ' Test Files  1 failed | 1 passed (2)',
      '      Tests  \x1b[31m2 failed\x1b[39m | \x1b[32m10 passed\x1b[39m | \x1b[33m1 skipped\x1b[39m (13)',
    ].join('\n')
    expect(stripAnsi(ansiLog)).not.toContain('\x1b[')
    expect(parseVitestCounts(ansiLog)).toEqual({
      testCount: 13,
      failureCount: 2,
    })
    expect(parseVitestCounts('     Tests  8 passed (8)\n')).toEqual({
      testCount: 8,
      failureCount: 0,
    })
    expect(parseVitestCounts('plain compiler success\n')).toEqual({
      testCount: null,
      failureCount: null,
    })

    const tail = new TailByteBuffer()
    tail.append(Buffer.alloc(10_000, 'a'))
    tail.append(Buffer.alloc(MAX_VERIFY_OUTPUT_BYTES + 123, 'b'))
    expect(tail.toBuffer().byteLength).toBe(MAX_VERIFY_OUTPUT_BYTES)
    expect(tail.digestHex()).toBe(
      createHash('sha256')
        .update(Buffer.alloc(MAX_VERIFY_OUTPUT_BYTES, 'b'))
        .digest('hex')
    )

    // Real runHeavyCommand capturing >64KB output while forwarding live stdout/stderr + parsing vitest line
    const stdoutChunks: Buffer[] = []
    const stderrChunks: Buffer[] = []
    let captured:
      | {
          outputDigest: string
          testCount: number | null
          failureCount: number | null
        }
      | undefined
    const script = [
      'process.stdout.write("X".repeat(70000));',
      'const summary = "\\n      Tests  \\x1b[32m4 passed\\x1b[39m (4)\\n";',
      'process.stdout.write(summary);',
      'process.stderr.write("warn\\n");',
      'process.exit(0);',
    ].join('')
    const code = await runHeavyCommand([process.execPath, '-e', script], {
      out: { log: vi.fn() },
      captureOutput: true,
      stdoutStream: {
        write: (chunk) => {
          stdoutChunks.push(Buffer.from(chunk))
          return true
        },
      },
      stderrStream: {
        write: (chunk) => {
          stderrChunks.push(Buffer.from(chunk))
          return true
        },
      },
      onOutputCapture: (cap) => {
        captured = cap
      },
    })
    expect(code).toBe(0)
    const combinedAll = Buffer.concat([
      Buffer.from('X'.repeat(70000)),
      Buffer.from('\n      Tests  \x1b[32m4 passed\x1b[39m (4)\n'),
      Buffer.from('warn\n'),
    ])
    const expectedTail = combinedAll.subarray(
      combinedAll.length - MAX_VERIFY_OUTPUT_BYTES
    )
    expect(Buffer.concat(stdoutChunks).toString('utf8')).toContain('Tests')
    expect(Buffer.concat(stderrChunks).toString('utf8')).toBe('warn\n')
    expect(captured).toEqual({
      outputDigest: createHash('sha256').update(expectedTail).digest('hex'),
      testCount: 4,
      failureCount: 0,
    })
  })

  it('creates running then passed Verification records with Unix seconds and passes verificationId + verifyResult to daemon', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_700_000_010_250)
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'exec_verify_1')
    const fp = sampleFp('a'.repeat(64))
    const computeFingerprint = vi.fn(async () => fp)
    const verificationApi: HeavyVerificationApi = {
      resolveRunId: vi.fn(async () => 'run_77'),
      createVerification: vi.fn(async () => ({ id: 'verif_running_1' })),
      updateVerification: vi.fn(async () => true),
    }
    const call = vi.fn(async (method: string) => {
      if (method === 'heavy.enqueue') return { id: 'job_v1', state: 'admitted' }
      if (method === 'heavy.started') return { accepted: true }
      return {}
    })
    const run = vi.fn<typeof runHeavyCommand>(async (_cmd, opts) => {
      vi.setSystemTime(1_700_000_015_750)
      opts.onOutputCapture?.({
        outputDigest: 'd'.repeat(64),
        testCount: 15,
        failureCount: 0,
      })
      return 0
    })

    const code = await commandHeavy(
      env,
      { log: vi.fn() },
      ['--verify', 'cli-unit', '--', 'pnpm', 'exec', 'vitest', 'run'],
      {
        client: { call } as DaemonClient,
        run,
        computeFingerprint,
        verificationApi,
        machineId: async () => 'mach_1',
        cwd: '/repo/cli',
      }
    )

    expect(code).toBe(0)
    expect(verificationApi.resolveRunId).toHaveBeenCalledWith('exec_verify_1')
    expect(verificationApi.createVerification).toHaveBeenCalledWith(
      'run_77',
      expect.objectContaining({
        name: 'cli-unit',
        kind: 'unit-test',
        level: 'worker',
        status: 'running',
        fingerprint: fp.fingerprint,
        machineId: 'mach_1',
        toolchain: fp.toolchain,
        command: 'pnpm exec vitest run',
        executionId: 'exec_verify_1',
        startedAt: 1_700_000_010,
      })
    )
    expect(call).toHaveBeenCalledWith(
      'heavy.enqueue',
      expect.objectContaining({
        jobClass: 'test',
        fingerprint: fp.fingerprint,
        verify: {
          name: 'cli-unit',
          kind: 'unit-test',
          level: 'worker',
          cwd: '.',
        },
      }),
      15000
    )
    expect(call).toHaveBeenCalledWith(
      'heavy.started',
      expect.objectContaining({
        id: 'job_v1',
        verificationId: 'verif_running_1',
      })
    )
    expect(verificationApi.updateVerification).toHaveBeenCalledWith(
      'verif_running_1',
      expect.objectContaining({
        status: 'passed',
        exitCode: 0,
        durationMs: 5500,
        startedAt: 1_700_000_010,
        finishedAt: 1_700_000_015,
        verifiedAt: 1_700_000_015,
        testCount: 15,
        failureCount: 0,
        outputDigest: 'd'.repeat(64),
      })
    )
    expect(call).toHaveBeenCalledWith('heavy.finish', {
      id: 'job_v1',
      verifyResult: expect.objectContaining({
        exitCode: 0,
        durationMs: 5500,
        startedAt: 1_700_000_010,
        finishedAt: 1_700_000_015,
        testCount: 15,
        failureCount: 0,
        outputDigest: 'd'.repeat(64),
        verificationId: 'verif_running_1',
        status: 'passed',
      }),
    })
  })

  it('records could-not-run Verification when the daemon defers a job with Unix seconds and busy reason', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(1_700_000_100_200)
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'exec_busy_1')
    const fp = sampleFp('b'.repeat(64))
    const verificationApi: HeavyVerificationApi = {
      resolveRunId: vi.fn(async () => 'run_88'),
      createVerification: vi.fn(async () => ({ id: 'verif_busy_1' })),
      updateVerification: vi.fn(async () => true),
    }
    const call = vi.fn(async (method: string) => {
      if (method === 'heavy.enqueue') {
        vi.setSystemTime(1_700_000_103_450)
        return {
          id: 'job_busy',
          state: 'expired',
          reason: '1 heavy jobs running (limit 1)',
          machine: 'dev-host',
          retryAfterSec: 45,
        }
      }
      return {}
    })
    const stderr = vi.fn()
    const run = vi.fn(async () => 0)

    const code = await commandHeavy(
      env,
      { log: vi.fn() },
      ['--verify', 'typecheck', '--', 'tsc', '--noEmit'],
      {
        client: { call } as DaemonClient,
        run,
        stderr,
        computeFingerprint: async () => fp,
        verificationApi,
        machineId: async () => 'mach_busy',
      }
    )

    expect(code).toBe(75)
    expect(run).not.toHaveBeenCalled()
    expect(stderr).toHaveBeenCalledOnce()
    expect(verificationApi.createVerification).toHaveBeenCalledWith(
      'run_88',
      expect.objectContaining({
        status: 'could-not-run',
        exitCode: 75,
        fingerprint: fp.fingerprint,
        machineId: 'mach_busy',
        toolchain: fp.toolchain,
        startedAt: 1_700_000_100,
        finishedAt: 1_700_000_103,
        durationMs: 3250,
        summary: expect.stringContaining('1 heavy jobs running'),
      })
    )
    expect(call).toHaveBeenCalledWith('heavy.finish', {
      id: 'job_busy',
      expired: true,
      verifyResult: expect.objectContaining({
        exitCode: 75,
        durationMs: 3250,
        startedAt: 1_700_000_100,
        finishedAt: 1_700_000_103,
        status: 'could-not-run',
        verificationId: 'verif_busy_1',
      }),
    })
  })

  it('waits without spawning when heavy.status settles as shared with verifyResult and returns shared exitCode', async () => {
    vi.useFakeTimers()
    const out = { log: vi.fn() }
    const call = vi.fn(async (method: string) => {
      if (method === 'heavy.enqueue') {
        return {
          id: 'waiter_1',
          state: 'queued',
          shared: true,
          verificationId: 'verif_shared_99',
        }
      }
      if (method === 'heavy.status') {
        return {
          id: 'waiter_1',
          state: 'completed',
          shared: true,
          verificationId: 'verif_shared_99',
          verifyResult: {
            exitCode: 1,
            durationMs: 200,
            testCount: 5,
            failureCount: 2,
            outputDigest: 'e'.repeat(64),
            verificationId: 'verif_shared_99',
            status: 'failed',
            summary: '2 of 5 failed',
            startedAt: 1000,
            finishedAt: 1200,
          },
        }
      }
      return {}
    })
    const run = vi.fn(async () => 0)
    const result = commandHeavy(
      env,
      out,
      ['--verify', 'cli-tests', '--', 'vitest', 'run'],
      {
        client: { call } as DaemonClient,
        run,
        computeFingerprint: async () => sampleFp(),
      }
    )
    await vi.waitFor(() =>
      expect(call).toHaveBeenCalledWith(
        'heavy.enqueue',
        expect.anything(),
        15000
      )
    )
    await vi.advanceTimersByTimeAsync(250)

    expect(await result).toBe(1)
    expect(run).not.toHaveBeenCalled()
    expect(out.log.mock.calls.map(([line]) => line)).toEqual([
      'Sharing in-flight verification cli-tests (verif_shared_99)',
      'Shared verification cli-tests (verif_shared_99): failed (exit 1)',
    ])
  })

  it('fails gracefully when Verification API throws or is unreachable without breaking command exit code', async () => {
    vi.stubEnv('PROJECTS_EXECUTION_ID', 'exec_api_down')
    const call = vi.fn(async (method: string) => {
      if (method === 'heavy.enqueue') return { id: 'job_ok', state: 'admitted' }
      if (method === 'heavy.started') return { accepted: true }
      return {}
    })
    const run = vi.fn<typeof runHeavyCommand>(async () => 0)
    const code = await commandHeavy(
      env,
      { log: vi.fn() },
      ['--verify', 'cli-tests', '--', 'vitest', 'run'],
      {
        client: { call } as DaemonClient,
        run,
        computeFingerprint: async () => sampleFp(),
        verificationApi: {
          resolveRunId: async () => {
            throw new Error('ECONNREFUSED')
          },
          createVerification: async () => {
            throw new Error('ECONNREFUSED')
          },
          updateVerification: async () => {
            throw new Error('ECONNREFUSED')
          },
        },
      }
    )

    expect(code).toBe(0)
    expect(run).toHaveBeenCalledOnce()
  })
})

describe('heavy queue on other machines (PROJ-249)', () => {
  const gb = 1024 ** 3
  const machine = (
    id: string,
    label: string,
    over: Record<string, unknown> = {},
    availableGb = 12
  ) => ({
    id,
    label,
    online: true,
    draining: false,
    snapshot: {
      availableMemoryBytes: availableGb * gb,
      totalMemoryBytes: 16 * gb,
      memoryPressure: 0,
      heavy: { entries: [], waiters: [] },
    },
    ...over,
  })
  const queued = {
    id: 'job',
    key: 'web:typecheck',
    jobClass: 'check',
    provenance: 'queued',
    position: 1,
    costMb: 2560,
    who: 'worker',
    waitedMs: 5000,
    reason: '2 heavy jobs running (limit 2)',
  }
  const check = {
    machine: 'box-a',
    memAvailableMb: 859,
    admitted: [],
    observed: [],
    holders: [],
    queued: [queued],
  } as unknown as HeavyCheckResult
  const httpFor = (machines: unknown[]) =>
    ({
      get: vi.fn(async () => ({ data: { machines }, error: null })),
    }) as unknown as DaemonHttpApi
  const client = {
    call: vi.fn(async (method: string) =>
      method === 'heavy.check' ? check : {}
    ),
  } as unknown as DaemonClient

  it('names the other machines that could run a queued job now', async () => {
    const out = { log: vi.fn() }
    const http = httpFor([
      machine('own', 'box-a'),
      machine('b', 'box-b'),
      machine('c', 'box-offline', { online: false }),
      machine('d', 'box-draining', { draining: true }),
      machine('e', 'box-low-memory', {}, 0),
      machine('f', 'box-busy', {
        snapshot: {
          availableMemoryBytes: 12 * gb,
          totalMemoryBytes: 16 * gb,
          memoryPressure: 0,
          heavy: { entries: [{}], waiters: [] },
        },
      }),
    ])
    expect(
      await commandHeavy(env, out, ['queue'], {
        client,
        http,
        machineId: async () => 'own',
      })
    ).toBe(0)
    expect(out.log.mock.calls[0]![0]).toContain(
      '2 heavy jobs running (limit 2); could run now on box-b, box-low-memory'
    )
    expect(out.log.mock.calls[0]![0]).not.toMatch(/box-(offline|draining|busy)/)
  })

  it('says when no other machine can take it', async () => {
    const out = { log: vi.fn() }
    await commandHeavy(env, out, ['queue'], {
      client,
      http: httpFor([machine('own', 'box-a')]),
      machineId: async () => 'own',
    })
    expect(out.log.mock.calls[0]![0]).toContain(
      'no other machine can take it now'
    )
  })

  it('tells a waiting command which machine could run it now', async () => {
    let polls = 0
    const call = vi.fn(async (method: string) => {
      if (method === 'heavy.enqueue')
        return { id: 'job', state: 'queued', reason: 'waiting' }
      if (method === 'heavy.check') return check
      if (method === 'heavy.status')
        return ++polls < 2
          ? { id: 'job', state: 'queued', reason: 'waiting' }
          : { id: 'job', state: 'admitted' }
      if (method === 'heavy.started') return { accepted: true }
      return {}
    })
    const out = { log: vi.fn() }
    const run = vi.fn(async () => 0)
    await commandHeavy(
      env,
      out,
      ['--class', 'check', '--key', 'web:typecheck', '--', 'node'],
      {
        client: { call } as unknown as DaemonClient,
        run,
        http: httpFor([machine('b', 'box-b')]),
        machineId: async () => 'own',
      }
    )
    expect(out.log).toHaveBeenCalledWith('web:typecheck could run now on box-b')
  })

  it('asks the daemon for the fleet while waiting and starts nothing until admitted', async () => {
    const run = vi.fn(async () => 0)
    let polls = 0
    const call = vi.fn(async (method: string) => {
      if (method === 'heavy.enqueue')
        return { id: 'job', state: 'queued', reason: 'waiting' }
      if (method === 'heavy.check') return check
      if (method === 'heavy.fleet')
        return {
          fleet: { machines: [machine('b', 'box-b')] },
          machineId: 'own',
        }
      if (method === 'heavy.status') {
        expect(run).not.toHaveBeenCalled()
        return ++polls < 2
          ? { id: 'job', state: 'queued', reason: 'waiting' }
          : { id: 'job', state: 'admitted' }
      }
      if (method === 'heavy.started') return { accepted: true }
      return {}
    })
    const out = { log: vi.fn() }
    expect(
      await commandHeavy(
        env,
        out,
        ['--class', 'check', '--key', 'web:typecheck', '--', 'node'],
        {
          client: { call } as unknown as DaemonClient,
          run,
        }
      )
    ).toBe(0)
    expect(out.log).toHaveBeenCalledWith('web:typecheck could run now on box-b')
    expect(run).toHaveBeenCalledOnce()
  })
})
