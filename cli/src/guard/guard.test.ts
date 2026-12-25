import { spawn, spawnSync } from 'node:child_process'
import {
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises'
import { createServer, type Server } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'tsup'
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest'
import {
  createFrameReader,
  encodeFrame,
  type DaemonClient,
  type DaemonRequest,
  type HeavyCheckResult,
  type HeavyStatus,
} from '@876/projects/agent-daemon'
import { isHolderAlive } from '../daemon/proc-scan.js'
import {
  GuardToolNotFoundError,
  parseGuardWaitMs,
  resolveRealTool,
} from './resolve.js'
import { runGuard, type SpawnToolFn } from './runner.js'

const GUARD_SRC_DIR = dirname(fileURLToPath(import.meta.url))
const CLI_ROOT = resolve(GUARD_SRC_DIR, '../..')
const ENTRY_SH_PATH = join(GUARD_SRC_DIR, 'entry.sh')

let bundleDir = ''
let bundledGuardJs = ''
let bundledEntrySh = ''

const tempDirs: string[] = []
const servers: Server[] = []

async function makeTempDir(prefix = 'eight76-guard-test-'): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

async function createExecutable(
  filePath: string,
  content: string
): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })
  await writeFile(filePath, content, 'utf8')
  await chmod(filePath, 0o755)
}

async function writeSyntheticProcStat(
  procRoot: string,
  pid: number,
  startTime: string,
  rssPages = 0
): Promise<void> {
  const procDir = join(procRoot, String(pid))
  await mkdir(procDir, { recursive: true })
  // /proc/<pid>/stat fields: 1:pid 2:(comm) 3:state 4:ppid 5..21:... 22:starttime 23:vsize 24:rss
  const fields = Array.from({ length: 24 }, () => '0')
  fields[0] = String(pid)
  fields[1] = '(node)'
  fields[2] = 'S'
  fields[3] = '1'
  fields[21] = startTime
  fields[23] = String(rssPages)
  await writeFile(join(procDir, 'stat'), `${fields.join(' ')}\n`, 'utf8')
}

async function startMockDaemonSocket(
  socketPath: string,
  handler: (req: DaemonRequest) => unknown
): Promise<Server> {
  await mkdir(dirname(socketPath), { recursive: true })
  const server = createServer((socket) => {
    socket.on(
      'data',
      createFrameReader(async (line) => {
        const req = JSON.parse(line) as DaemonRequest
        try {
          const result = await handler(req)
          socket.write(encodeFrame({ id: req.id, result }))
        } catch (error) {
          socket.write(
            encodeFrame({
              id: req.id,
              error: {
                code: 'error',
                message: error instanceof Error ? error.message : String(error),
              },
            })
          )
        }
      })
    )
  })
  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen)
    server.listen(socketPath, () => resolveListen())
  })
  servers.push(server)
  return server
}

function runCommandAsync(
  command: string,
  args: string[],
  options: { env: Record<string, string | undefined>; cwd?: string }
): Promise<{ status: number; stdout: string; stderr: string }> {
  return new Promise((resolveRun) => {
    const cleanEnv: Record<string, string> = {}
    for (const [k, v] of Object.entries(options.env)) {
      if (v !== undefined) cleanEnv[k] = v
    }
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: cleanEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => {
      stdout += String(chunk)
    })
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk)
    })
    child.once('close', (code) => {
      resolveRun({ status: code ?? 1, stdout, stderr })
    })
  })
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? (sorted[mid - 1]! + sorted[mid]!) / 2
    : sorted[mid]!
}

beforeAll(async () => {
  bundleDir = await mkdtemp(join(tmpdir(), 'eight76-guard-bundle-'))
  await build({
    config: false,
    entry: { guard: join(GUARD_SRC_DIR, 'main.ts') },
    outDir: bundleDir,
    format: ['esm'],
    target: 'node22',
    platform: 'node',
    splitting: false,
    dts: false,
    clean: false,
    silent: true,
    noExternal: ['@876/projects'],
    tsconfig: join(CLI_ROOT, 'tsconfig.json'),
    esbuildOptions(options) {
      options.conditions = [...(options.conditions ?? []), 'projects-source']
    },
    banner: {
      js: [
        '#!/usr/bin/env node',
        "import { createRequire as __createRequire } from 'node:module'",
        'const require = __createRequire(import.meta.url)',
      ].join('\n'),
    },
  })
  bundledGuardJs = join(bundleDir, 'guard.js')
  bundledEntrySh = join(bundleDir, 'guard.sh')
  // The bundle is outside the package, so Node can still resolve its dependencies.
  await symlink(
    join(CLI_ROOT, 'node_modules'),
    join(bundleDir, 'node_modules'),
    'dir'
  )
  await copyFile(ENTRY_SH_PATH, bundledEntrySh)
  await chmod(bundledEntrySh, 0o755)
}, 30_000)

afterAll(async () => {
  if (bundleDir) await rm(bundleDir, { recursive: true, force: true })
})

afterEach(async () => {
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolveClose) => {
          server.close(() => resolveClose())
        })
    )
  )
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))
  )
})

describe('resolveRealTool and wait duration parsing', () => {
  it('skips guard directory aliases, duplicate entries, and symlinks pointing to self', async () => {
    const root = await makeTempDir()
    const guardDir = join(root, 'guard')
    const guardAlias = join(root, 'guard-alias')
    const loopDir = join(root, 'loop')
    const realDir = join(root, 'real')
    await mkdir(guardDir, { recursive: true })
    await mkdir(loopDir, { recursive: true })
    await mkdir(realDir, { recursive: true })

    await symlink(bundledEntrySh, join(guardDir, 'pnpm'))
    await symlink(guardDir, guardAlias)
    await symlink(bundledEntrySh, join(loopDir, 'pnpm'))
    await createExecutable(join(realDir, 'pnpm'), '#!/bin/sh\necho real\n')

    const pathEnv = `${guardAlias}:${guardDir}/:${loopDir}:${realDir}`
    expect(
      resolveRealTool('pnpm', { pathEnv, selfPath: join(guardDir, 'pnpm') })
    ).toBe(join(realDir, 'pnpm'))
    expect(
      resolveRealTool('pnpm', { pathEnv, selfPath: join(guardAlias, 'pnpm') })
    ).toBe(join(realDir, 'pnpm'))
  })

  it('throws exit 127 when only the guard exists on PATH or tool is absent', async () => {
    const root = await makeTempDir()
    const guardDir = join(root, 'guard')
    await mkdir(guardDir, { recursive: true })
    await symlink(bundledEntrySh, join(guardDir, 'tsc'))

    expect(() =>
      resolveRealTool('tsc', {
        pathEnv: guardDir,
        selfPath: join(guardDir, 'tsc'),
      })
    ).toThrow(GuardToolNotFoundError)

    try {
      resolveRealTool('tsc', {
        pathEnv: guardDir,
        selfPath: join(guardDir, 'tsc'),
      })
    } catch (error) {
      expect(error).toBeInstanceOf(GuardToolNotFoundError)
      expect((error as GuardToolNotFoundError).exitCode).toBe(127)
      expect((error as GuardToolNotFoundError).sawSelfOnly).toBe(true)
    }

    try {
      resolveRealTool('tsc', { pathEnv: '' })
    } catch (error) {
      expect(error).toBeInstanceOf(GuardToolNotFoundError)
      expect((error as GuardToolNotFoundError).exitCode).toBe(127)
      expect((error as GuardToolNotFoundError).sawSelfOnly).toBe(false)
    }
  })

  it('parses EIGHT76_GUARD_WAIT durations in seconds and explicit units', () => {
    expect(parseGuardWaitMs(undefined)).toBe(90_000)
    expect(parseGuardWaitMs('')).toBe(90_000)
    expect(parseGuardWaitMs('0')).toBe(0)
    expect(parseGuardWaitMs('15')).toBe(15_000)
    expect(parseGuardWaitMs('250ms')).toBe(250)
    expect(parseGuardWaitMs('2s')).toBe(2_000)
    expect(parseGuardWaitMs('1.5m')).toBe(90_000)
    expect(parseGuardWaitMs('1h')).toBe(3_600_000)
    expect(() => parseGuardWaitMs('soon')).toThrow(/Invalid EIGHT76_GUARD_WAIT/)
    expect(() => parseGuardWaitMs('25h')).toThrow(/out of range/)
  })
})

describe('runGuard waiting, wakeup, PID reuse, and fail-open behavior', () => {
  it('passes through non-heavy commands, EIGHT76_HEAVY_ACTIVE=1, and EIGHT76_GUARD=off', async () => {
    const root = await makeTempDir()
    const realDir = join(root, 'real')
    await createExecutable(join(realDir, 'pnpm'), '#!/bin/sh\necho ok\n')
    const client: DaemonClient = {
      call: vi.fn(async () => ({ ok: true })),
    } as unknown as DaemonClient
    const spawned: Array<{
      cmd: string
      args: readonly string[]
      env: Record<string, string>
    }> = []
    const spawnTool = async (
      cmd: string,
      args: readonly string[],
      env: Record<string, string>
    ) => {
      spawned.push({ cmd, args, env })
      return 0
    }

    await runGuard('pnpm', ['--version'], {
      homeDir: root,
      env: { PATH: realDir, HOME: root },
      client,
      spawnTool,
    })
    await runGuard('pnpm', ['check'], {
      homeDir: root,
      env: { PATH: realDir, HOME: root, EIGHT76_HEAVY_ACTIVE: '1' },
      client,
      spawnTool,
    })
    await runGuard('pnpm', ['check'], {
      homeDir: root,
      env: { PATH: realDir, HOME: root, EIGHT76_GUARD: 'off' },
      client,
      spawnTool,
    })

    expect(client.call).not.toHaveBeenCalled()
    expect(spawned).toHaveLength(3)
    expect(spawned[0]!.env.EIGHT76_HEAVY_ACTIVE).toBeUndefined()
    expect(spawned[1]!.env.EIGHT76_HEAVY_ACTIVE).toBe('1')
    expect(spawned[2]!.env.EIGHT76_GUARD).toBe('off')
    expect(spawned[2]!.env.EIGHT76_HEAVY_ACTIVE).toBeUndefined()
  })

  it('fails open with a one-line warning on bad signature config or free unreachable daemon', async () => {
    const root = await makeTempDir()
    const realDir = join(root, 'real')
    await createExecutable(join(realDir, 'tsc'), '#!/bin/sh\nexit 0\n')
    await mkdir(join(root, '.876'), { recursive: true })
    await writeFile(join(root, '.876', 'heavy-signatures.json'), '{not-json')

    const warningsA: string[] = []
    const spawnTool = vi.fn<SpawnToolFn>(async () => 4)
    const codeA = await runGuard('tsc', ['--noEmit'], {
      homeDir: root,
      env: { PATH: realDir, HOME: root, PROJECTS_DAEMON: 'off' },
      spawnTool,
      stderr: (line) => warningsA.push(line),
    })
    expect(codeA).toBe(4)
    expect(warningsA).toHaveLength(1)
    expect(warningsA[0]).toMatch(
      /warning:.*Invalid signature|warning:.*Invalid JSON/i
    )

    await rm(join(root, '.876', 'heavy-signatures.json'))
    const warningsB: string[] = []
    const freeCheck: HeavyCheckResult = {
      machine: 'worker-1',
      busy: false,
      concurrencyCap: 1,
      memAvailableMb: 4096,
      totalMemoryMb: 8192,
      memoryPressure: 0,
      admitted: [],
      queued: [],
      observed: [],
      holders: [],
    }
    const codeB = await runGuard('tsc', ['--noEmit'], {
      homeDir: root,
      env: { PATH: realDir, HOME: root, PROJECTS_DAEMON: 'off' },
      readLocalHeavyCheckFn: async () => freeCheck,
      spawnTool,
      stderr: (line) => warningsB.push(line),
    })
    expect(codeB).toBe(4)
    expect(warningsB).toHaveLength(1)
    expect(warningsB[0]).toMatch(/warning:.*daemon unavailable/i)
    expect(spawnTool.mock.calls[1]![2].EIGHT76_HEAVY_ACTIVE).toBe('1')
  })

  it('waits on local /proc fallback when daemon is down, waking on holder exit or exiting 75 on timeout', async () => {
    const root = await makeTempDir()
    const realDir = join(root, 'real')
    const fakeProc = join(root, 'proc')
    await createExecutable(join(realDir, 'tsc'), '#!/bin/sh\nexit 0\n')
    await writeSyntheticProcStat(fakeProc, 9911, '100', 2000)

    let fakeNow = 2_000_000
    const busyStderr: string[] = []
    const busyCheck: HeavyCheckResult = {
      machine: 'worker-1',
      busy: true,
      busyReason: 'observed heavy holder',
      concurrencyCap: 1,
      memAvailableMb: 1800,
      totalMemoryMb: 8192,
      memoryPressure: 0,
      admitted: [],
      queued: [],
      observed: [],
      retryAfterSec: 120,
      holders: [
        {
          pid: 9911,
          startTime: '100',
          key: 'observed:cargo:build',
          provenance: 'observed',
          command: 'cargo build',
          rssMb: 2048,
          peakMb: 2048,
          startedAt: fakeNow - 30_000,
          who: 'unattributed',
        },
      ],
    }

    const spawnA = vi.fn(async () => 0)
    const timeoutCode = await runGuard('tsc', [], {
      homeDir: root,
      env: {
        PATH: realDir,
        HOME: root,
        PROJECTS_DAEMON: 'off',
        EIGHT76_GUARD_WAIT: '20s',
      },
      proc: fakeProc,
      now: () => fakeNow,
      sleep: async (ms) => {
        fakeNow += ms
      },
      resolveMachineNameFn: async () => 'worker-1',
      readLocalHeavyCheckFn: async () => busyCheck,
      spawnTool: spawnA,
      stderr: (line) => busyStderr.push(line),
    })

    expect(timeoutCode).toBe(75)
    expect(spawnA).not.toHaveBeenCalled()
    expect(
      busyStderr.some((l) => l.startsWith('876-guard: waiting for capacity'))
    ).toBe(true)
    expect(busyStderr[busyStderr.length - 1]).toContain(
      '876-host-busy: machine=worker-1 class=check key=tsc:'
    )
    expect(busyStderr[busyStderr.length - 1]).toContain('retry-after=120s')

    let checks = 0
    const wakeStderr: string[] = []
    const spawnB = vi.fn(async () => 0)
    const freedCode = await runGuard('tsc', [], {
      homeDir: root,
      env: {
        PATH: realDir,
        HOME: root,
        PROJECTS_DAEMON: 'off',
        EIGHT76_GUARD_WAIT: '20s',
      },
      proc: fakeProc,
      now: () => fakeNow,
      sleep: async (ms) => {
        fakeNow += ms
        await rm(join(fakeProc, '9911'), { recursive: true, force: true })
      },
      resolveMachineNameFn: async () => 'worker-1',
      readLocalHeavyCheckFn: async () => {
        checks++
        return checks === 1
          ? busyCheck
          : { ...busyCheck, busy: false, holders: [] }
      },
      spawnTool: spawnB,
      stderr: (line) => wakeStderr.push(line),
    })

    expect(freedCode).toBe(0)
    expect(spawnB).toHaveBeenCalledTimes(1)
    expect(wakeStderr.some((l) => l.includes('daemon unavailable'))).toBe(true)
  })

  it('prints 15s status lines, exits 75 with the exact block on timeout, and notifies daemon', async () => {
    const root = await makeTempDir()
    const realDir = join(root, 'real')
    await createExecutable(join(realDir, 'tsc'), '#!/bin/sh\nexit 0\n')

    let fakeNow = 1_000_000
    const statusCalls: string[] = []
    const finishCalls: Array<{ id: string; expired?: boolean }> = []
    const stderrLines: string[] = []
    const spawnTool = vi.fn(async () => 0)

    const queuedStatus: HeavyStatus = {
      id: 'job-1',
      state: 'queued',
      position: 1,
      machine: 'worker-1',
      reason: 'behind tsc:apps-api',
      retryAfterSec: 240,
      holder: {
        pid: 41822,
        startTime: '777',
        key: 'tsc:apps-api',
        jobClass: 'check',
        provenance: 'guarded',
        command: 'tsc --noEmit -p apps/api',
        rssMb: Math.round(2.9 * 1024),
        peakMb: Math.round(2.9 * 1024),
        startedAt: fakeNow - 180_000,
        who: 'orchestrator in 876-projects',
      },
    }

    const client: DaemonClient = {
      call: vi.fn(async (method, params) => {
        if (method === 'ping') return { ok: true }
        if (method === 'heavy.enqueue') return queuedStatus
        if (method === 'heavy.status') {
          statusCalls.push((params as { id: string }).id)
          return queuedStatus
        }
        if (method === 'heavy.finish') {
          finishCalls.push(params as { id: string; expired?: boolean })
          return { released: true }
        }
        throw new Error(`unexpected ${method}`)
      }),
    } as unknown as DaemonClient

    const code = await runGuard('tsc', ['-p', 'apps/api'], {
      homeDir: root,
      cwd: '/repo',
      env: { PATH: realDir, HOME: root, EIGHT76_GUARD_WAIT: '90s' },
      client,
      now: () => fakeNow,
      sleep: async (ms) => {
        fakeNow += ms
      },
      resolveOwnerStartTime: async () => '555',
      resolveExecutionId: async () => 'exe_2',
      resolveMachineNameFn: async () => 'worker-1',
      isHolderAliveFn: async () => true,
      spawnTool,
      stderr: (line) => stderrLines.push(line),
    })

    expect(code).toBe(75)
    expect(spawnTool).not.toHaveBeenCalled()
    expect(finishCalls).toEqual([{ id: 'job-1', expired: true }])
    expect(statusCalls.length).toBeGreaterThan(0)

    const waitStatusLines = stderrLines.filter((line) =>
      line.startsWith('876-guard: waiting for capacity')
    )
    // Status lines emitted at 15s, 30s, 45s, 60s, 75s before timeout at 90s.
    expect(waitStatusLines).toHaveLength(5)

    const busyBlock = stderrLines[stderrLines.length - 1]!
    expect(busyBlock.split('\n')).toEqual([
      '876-host-busy: machine=worker-1 class=check key=tsc:apps-api waited=90s retry-after=240s',
      'holder: tsc --noEmit -p apps/api (pid 41822, 2.9 GB, running 4m, orchestrator in 876-projects)',
      'This command did NOT run. Do not retry it right away and do not start another heavy command.',
      'Do other work that does not compile, test or build, then run the same command again after retry-after.',
      'If you have nothing else to do, stop and report this check as: could-not-run-here: host busy.',
    ])
  })

  it('wakes immediately when holder PID is reused with a different startTime', async () => {
    const root = await makeTempDir()
    const realDir = join(root, 'real')
    const fakeProc = join(root, 'proc')
    await createExecutable(join(realDir, 'vitest'), '#!/bin/sh\nexit 0\n')

    const holderPid = 4242
    await writeSyntheticProcStat(fakeProc, holderPid, '100', 1000)

    let fakeNow = 500_000
    let sleepCount = 0
    let startedCalled = false
    const finishedCalls: Array<{ id: string; expired?: boolean }> = []
    const spawnTool = vi.fn(async () => 0)

    const client: DaemonClient = {
      call: vi.fn(async (method, params) => {
        if (method === 'ping') return { ok: true }
        if (method === 'heavy.enqueue') {
          return {
            id: 'job-reuse',
            state: 'queued',
            machine: 'worker-1',
            holder: {
              pid: holderPid,
              startTime: '100',
              key: 'tsc:apps-api',
              provenance: 'observed',
              command: 'tsc --noEmit',
              rssMb: 2048,
              peakMb: 2048,
              startedAt: fakeNow - 20_000,
              who: 'unattributed',
            },
          }
        }
        if (method === 'heavy.status') {
          const alive = await isHolderAlive(holderPid, '100', fakeProc)
          return alive
            ? { id: 'job-reuse', state: 'queued', machine: 'worker-1' }
            : { id: 'job-reuse', state: 'admitted', machine: 'worker-1' }
        }
        if (method === 'heavy.started') {
          startedCalled = true
          return { accepted: true }
        }
        if (method === 'heavy.finish') {
          finishedCalls.push(params as { id: string; expired?: boolean })
          return { released: true }
        }
        throw new Error(`unexpected ${method}`)
      }),
    } as unknown as DaemonClient

    const code = await runGuard('vitest', ['run'], {
      homeDir: root,
      cwd: '/repo/cli',
      env: { PATH: realDir, HOME: root, EIGHT76_GUARD_WAIT: '90s' },
      client,
      proc: fakeProc,
      now: () => fakeNow,
      sleep: async (ms) => {
        fakeNow += ms
        sleepCount++
        // PID stays alive in /proc but its startTime changes, simulating PID reuse.
        if (sleepCount === 1) {
          await writeSyntheticProcStat(fakeProc, holderPid, '200', 50)
        }
      },
      resolveOwnerStartTime: async () => '555',
      resolveExecutionId: async () => undefined,
      resolveMachineNameFn: async () => 'worker-1',
      spawnTool,
      stderr: () => undefined,
    })

    expect(code).toBe(0)
    expect(startedCalled).toBe(true)
    expect(spawnTool).toHaveBeenCalledTimes(1)
    expect(finishedCalls).toEqual([{ id: 'job-reuse' }])
    // Woke after first watch slice instead of sleeping the 1s poll interval or 90s timeout.
    expect(sleepCount).toBe(1)
    expect(fakeNow - 500_000).toBeLessThan(1_000)
  })

  it('handles EIGHT76_GUARD_WAIT=0 immediately without a daemon queue deadline', async () => {
    const root = await makeTempDir()
    const realDir = join(root, 'real')
    await createExecutable(join(realDir, 'tsc'), '#!/bin/sh\nexit 0\n')

    const finished: Array<{ id: string; expired?: boolean }> = []
    const client: DaemonClient = {
      call: vi.fn(async (method, params) => {
        if (method === 'ping') return { ok: true }
        if (method === 'heavy.enqueue') {
          expect(params).not.toHaveProperty('maxWaitMs')
          return {
            id: 'job-zero',
            state: 'queued',
            machine: 'worker-1',
            reason: 'capacity busy',
          }
        }
        if (method === 'heavy.finish') {
          finished.push(params as { id: string; expired?: boolean })
          return { released: true }
        }
        return {}
      }),
    } as unknown as DaemonClient

    const stderrLines: string[] = []
    const code = await runGuard('tsc', [], {
      homeDir: root,
      env: { PATH: realDir, HOME: root, EIGHT76_GUARD_WAIT: '0' },
      client,
      resolveOwnerStartTime: async () => '555',
      resolveExecutionId: async () => undefined,
      resolveMachineNameFn: async () => 'worker-1',
      stderr: (line) => stderrLines.push(line),
    })

    expect(code).toBe(75)
    expect(finished).toEqual([{ id: 'job-zero', expired: true }])
    expect(stderrLines[0]).toMatch(/^876-host-busy: /)
  })
})

describe('entry.sh + bundled guard.js end-to-end execution', () => {
  it('routes real tools cleanly, avoids PATH loops, prevents nested deadlocks, and preserves EIGHT76_GUARD=off', async () => {
    const root = await makeTempDir()
    const repoDir = join(root, 'repo')
    const guardDir = join(root, 'guard')
    const guardAlias = join(root, 'guard-alias')
    const realDir = join(root, 'real')
    const daemonDir = join(root, 'daemon')
    const socketPath = join(daemonDir, 'daemon.sock')
    await mkdir(repoDir, { recursive: true })
    await mkdir(guardDir, { recursive: true })
    await mkdir(realDir, { recursive: true })

    await symlink(bundledEntrySh, join(guardDir, 'pnpm'))
    await symlink(bundledEntrySh, join(guardDir, 'turbo'))
    await symlink(bundledEntrySh, join(guardDir, 'tsc'))
    await symlink(guardDir, guardAlias)

    // Nested chain: pnpm check -> turbo check -> tsc --noEmit
    await createExecutable(
      join(realDir, 'pnpm'),
      [
        '#!/bin/sh',
        'if [ "$1" = "check" ]; then',
        '  echo "pnpm:active=${EIGHT76_HEAVY_ACTIVE:-}:off=${EIGHT76_GUARD:-}"',
        '  exec turbo check',
        'fi',
        'echo "pnpm:$*"',
        'exit 0',
      ].join('\n')
    )
    await createExecutable(
      join(realDir, 'turbo'),
      [
        '#!/bin/sh',
        'echo "turbo:active=${EIGHT76_HEAVY_ACTIVE:-}:off=${EIGHT76_GUARD:-}"',
        'exec tsc --noEmit',
      ].join('\n')
    )
    await createExecutable(
      join(realDir, 'tsc'),
      [
        '#!/bin/sh',
        'echo "tsc:active=${EIGHT76_HEAVY_ACTIVE:-}:off=${EIGHT76_GUARD:-}"',
        'exit 3',
      ].join('\n')
    )

    const enqueuedKeys: string[] = []
    let startedCount = 0
    const finishedCalls: Array<{ id: string; expired?: boolean }> = []

    await startMockDaemonSocket(socketPath, (req) => {
      if (req.method === 'ping') return { ok: true }
      if (req.method === 'heavy.enqueue') {
        const key = String(req.params.key)
        enqueuedKeys.push(key)
        return {
          id: `job-${enqueuedKeys.length}`,
          state: 'admitted',
          machine: 'test-box',
        }
      }
      if (req.method === 'heavy.started') {
        startedCount++
        return { accepted: true }
      }
      if (req.method === 'heavy.finish') {
        finishedCalls.push(req.params as { id: string; expired?: boolean })
        return { released: true }
      }
      throw new Error(`unexpected ${req.method}`)
    })

    const env: NodeJS.ProcessEnv = {
      ...process.env,
      HOME: root,
      PATH: `${guardAlias}:${guardDir}:${realDir}:${process.env.PATH ?? ''}`,
      PROJECTS_DAEMON_DIR: daemonDir,
      PROJECTS_DAEMON: undefined,
      EIGHT76_GUARD_RUNNER: bundledGuardJs,
      EIGHT76_GUARD_NODE: process.execPath,
      EIGHT76_HEAVY_ACTIVE: undefined,
      EIGHT76_GUARD: undefined,
    }
    delete env.NO_COLOR
    delete env.FORCE_COLOR

    // 1) Guarded nested heavy chain: pnpm check -> turbo check -> tsc --noEmit.
    const nested = await runCommandAsync(join(guardDir, 'pnpm'), ['check'], {
      cwd: repoDir,
      env,
    })
    expect(nested.status).toBe(3)
    expect(nested.stderr).toBe('')
    expect(nested.stdout.trim().split('\n')).toEqual([
      'pnpm:active=1:off=',
      'turbo:active=1:off=',
      'tsc:active=1:off=',
    ])
    expect(enqueuedKeys).toEqual(['pnpm-check:repo'])
    expect(startedCount).toBe(1)
    expect(finishedCalls).toEqual([{ id: 'job-1' }])

    // 2) EIGHT76_GUARD=off bypasses daemon and stays set across nested calls.
    const bypass = await runCommandAsync(join(guardDir, 'pnpm'), ['check'], {
      cwd: repoDir,
      env: { ...env, EIGHT76_GUARD: 'off' },
    })
    expect(bypass.status).toBe(3)
    expect(bypass.stdout.trim().split('\n')).toEqual([
      'pnpm:active=:off=off',
      'turbo:active=:off=off',
      'tsc:active=:off=off',
    ])
    expect(enqueuedKeys).toEqual(['pnpm-check:repo'])

    // 3) PATH containing only guard directory exits 127 cleanly.
    const selfOnly = await runCommandAsync(
      join(guardDir, 'pnpm'),
      ['--version'],
      {
        cwd: repoDir,
        env: { ...env, PATH: `${guardAlias}:${guardDir}` },
      }
    )
    expect(selfOnly.status).toBe(127)
    expect(selfOnly.stderr).toMatch(/found only inside guard directory/)

    // 4) Bad user signatures file fails open through entry.sh + guard.js with 1-line warning.
    await mkdir(join(root, '.876'), { recursive: true })
    await writeFile(join(root, '.876', 'heavy-signatures.json'), '{invalid')
    const badSigs = await runCommandAsync(join(guardDir, 'tsc'), ['--noEmit'], {
      cwd: repoDir,
      env,
    })
    expect(badSigs.status).toBe(3)
    expect(badSigs.stderr.trim().split('\n')).toHaveLength(1)
    expect(badSigs.stderr).toMatch(/warning:.*Invalid JSON/i)

    // 5) Missing guard JS runner fails open in entry.sh with 1-line warning.
    const missingRunner = await runCommandAsync(
      join(guardDir, 'tsc'),
      ['--noEmit'],
      {
        cwd: repoDir,
        env: { ...env, EIGHT76_GUARD_RUNNER: join(root, 'missing-guard.js') },
      }
    )
    expect(missingRunner.status).toBe(3)
    expect(missingRunner.stderr.trim().split('\n')).toHaveLength(1)
    expect(missingRunner.stderr).toMatch(/warning:.*guard runner unavailable/)
  })

  it('exits 75 over real socket timeout via entry.sh and keeps stdout empty', async () => {
    const root = await makeTempDir()
    const repoDir = join(root, 'repo')
    const guardDir = join(root, 'guard')
    const realDir = join(root, 'real')
    const daemonDir = join(root, 'daemon')
    const socketPath = join(daemonDir, 'daemon.sock')
    await mkdir(repoDir, { recursive: true })
    await mkdir(guardDir, { recursive: true })
    await mkdir(realDir, { recursive: true })

    await symlink(bundledEntrySh, join(guardDir, 'tsc'))
    await createExecutable(
      join(realDir, 'tsc'),
      '#!/bin/sh\necho should-not-run\nexit 0\n'
    )

    const finished: Array<{ id: string; expired?: boolean }> = []
    await startMockDaemonSocket(socketPath, (req) => {
      if (req.method === 'ping') return { ok: true }
      if (req.method === 'heavy.enqueue' || req.method === 'heavy.status') {
        return {
          id: 'job-timeout',
          state: 'queued',
          machine: 'worker-1',
          reason: 'behind vitest:cli',
          retryAfterSec: 75,
        }
      }
      if (req.method === 'heavy.finish') {
        finished.push(req.params as { id: string; expired?: boolean })
        return { released: true }
      }
      throw new Error(`unexpected ${req.method}`)
    })

    const result = await runCommandAsync(join(guardDir, 'tsc'), ['--noEmit'], {
      cwd: repoDir,
      env: {
        ...process.env,
        HOME: root,
        PATH: `${guardDir}:${realDir}:${process.env.PATH ?? ''}`,
        PROJECTS_DAEMON_DIR: daemonDir,
        PROJECTS_DAEMON: undefined,
        EIGHT76_HEAVY_ACTIVE: undefined,
        EIGHT76_GUARD: undefined,
        EIGHT76_GUARD_WAIT: '200ms',
        EIGHT76_GUARD_RUNNER: bundledGuardJs,
        EIGHT76_GUARD_NODE: process.execPath,
      },
    })

    expect(result.status).toBe(75)
    expect(result.stdout).toBe('')
    expect(finished).toEqual([{ id: 'job-timeout', expired: true }])
    expect(result.stderr).toContain(
      '876-host-busy: machine=worker-1 class=check key=tsc:repo'
    )
    expect(result.stderr).toContain('retry-after=75s')
    expect(result.stderr).toContain('could-not-run-here: host busy.')
  })

  it('bypasses Node on non-heavy pnpm --version and stays under 60 ms median overhead', async () => {
    const root = await makeTempDir()
    const guardDir = join(root, 'guard')
    const realDir = join(root, 'real')
    await mkdir(guardDir, { recursive: true })
    await mkdir(realDir, { recursive: true })

    await symlink(bundledEntrySh, join(guardDir, 'pnpm'))
    await createExecutable(join(realDir, 'pnpm'), '#!/bin/sh\necho "10.0.0"\n')

    const env: Record<string, string> = {
      ...process.env,
      HOME: root,
      PATH: `${guardDir}:${realDir}:${process.env.PATH ?? ''}`,
      // Setting an invalid Node path proves the POSIX fast-path never launches Node.
      EIGHT76_GUARD_NODE: join(root, 'must-not-run-node'),
      EIGHT76_GUARD_RUNNER: bundledGuardJs,
    }
    delete env.EIGHT76_HEAVY_ACTIVE
    delete env.EIGHT76_GUARD
    delete env.NO_COLOR
    delete env.FORCE_COLOR

    const guardedSamples: number[] = []
    const directSamples: number[] = []

    // Warmup one call first.
    const check = spawnSync(join(guardDir, 'pnpm'), ['--version'], {
      env,
      encoding: 'utf8',
    })
    expect(check.status).toBe(0)
    expect(check.stdout.trim()).toBe('10.0.0')
    expect(check.stderr).toBe('')

    for (let i = 0; i < 20; i++) {
      const t0 = performance.now()
      const g = spawnSync(join(guardDir, 'pnpm'), ['--version'], { env })
      guardedSamples.push(performance.now() - t0)
      expect(g.status).toBe(0)

      const t1 = performance.now()
      const d = spawnSync(join(realDir, 'pnpm'), ['--version'], { env })
      directSamples.push(performance.now() - t1)
      expect(d.status).toBe(0)
    }

    const addedMedianMs = median(guardedSamples) - median(directSamples)
    expect(addedMedianMs).toBeLessThan(60)
  })
})
