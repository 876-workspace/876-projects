import { execFileSync, spawn, type ChildProcess } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AgentSessionStatus } from '@876/projects'
import {
  createDaemonClient,
  daemonPaths,
  type DaemonClient,
} from '@876/projects/agent-daemon'
import { processStartTime } from '@876/projects/agent-lineage'

import type { DaemonApi } from './api.js'
import { runDaemon, type RunningDaemon, type RunDaemonOptions } from './index.js'
import type { Delivery, QueuedOp } from './outbox.js'
import { writeInstalls } from './test-installs.js'
import { ADMISSION_RECHECK_MS } from './queue.js'
import { UsageLedger, normalizeLedgerRow } from './usage-ledger.js'
import { LAUNCH_SETTLE_MS } from './exit-reasons.js'
import type { HostEnvironment } from '../env.js'
import { RexClient } from '../runtimes/rex-client.js'
import { withWholeSession } from './api-fake.js'

// The daemon under test must not discover the Rex workers of the machine
// running it: they count against its worker limit and hold launches queued.
vi.mock('../runtimes/rex-client.js', async (original) => {
  const actual = await original<typeof import('../runtimes/rex-client.js')>()
  return {
    ...actual,
    RexClient: class extends actual.RexClient {
      constructor() {
        super('rex-absent-in-tests')
      }
    },
  }
})

const TIMING = {
  pollMs: 40,
  scanMs: 200,
  heartbeatMs: 60_000,
  admissionMs: 100,
  startupWindowMs: 60_000,
  startupPollMs: 60_000,
  reportWaitMs: 100,
  reportPollMs: 20,
  killGraceMs: 200,
  // The fake workers here end at once; the short-life rule has its own test.
  failedLaunchMs: 0,
}

type FakeApi = DaemonApi & {
  delivered: QueuedOp[]
  failNext: number
  sessionState: Partial<AgentSessionStatus>
}
function fakeApi(): FakeApi {
  const api: FakeApi = withWholeSession({
    delivered: [],
    failNext: 0,
    sessionState: {
      processStatus: 'connected',
      endedAt: null,
      state: 'active',
    },
    async session() {
      return {
        children: [],
        currentTask: null,
        note: null,
        lastActivityAt: null,
        ...api.sessionState,
      } as unknown as AgentSessionStatus
    },
    async reports() {
      return []
    },
    async briefScope() {
      return { scopePaths: ['src'], forbiddenPaths: ['secrets'] }
    },
    async deliver(op): Promise<Delivery> {
      if (api.failNext > 0) {
        api.failNext -= 1
        return { ok: false, retry: true, message: 'network/offline' }
      }
      api.delivered.push(op)
      return op.kind === 'report'
        ? { ok: true, reportId: 'rpt_1' }
        : { ok: true }
    },
  })
  return api
}

let home: string
let repo: string
let api: FakeApi
let meminfo: string
let daemons: RunningDaemon[] = []
let children: ChildProcess[] = []
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), '876-daemon-'))
  repo = await mkdtemp(join(tmpdir(), '876-daemon-repo-'))
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: repo, stdio: 'ignore' })
  git('init', '-q')
  git('config', 'user.email', 't@example.com')
  git('config', 'user.name', 't')
  await writeFile(join(repo, 'a.txt'), 'a\n')
  git('add', '.')
  git('commit', '-qm', 'init')
  api = fakeApi()
  meminfo = 'MemAvailable: 8388608 kB'
})
afterEach(async () => {
  for (const child of children) child.kill('SIGKILL')
  for (const daemon of daemons) await daemon.stop()
  daemons = []
  children = []
  // Finalization journals its last event after the daemon stops.
  await new Promise((resolve) => setTimeout(resolve, 300))
  await rm(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 20 })
  await rm(repo, { recursive: true, force: true })
})

const env = () => ({ PROJECTS_DAEMON_DIR: join(home, 'daemon') })
async function start(extra: Partial<RunDaemonOptions> = {}): Promise<{
  client: DaemonClient
  daemon: RunningDaemon
}> {
  const daemon = await runDaemon({
    homeDir: home,
    env: env(),
    version: 'test',
    api: () => api,
    timing: TIMING,
    readMeminfo: async () => meminfo,
    readPressure: async () => 'some avg10=0.00',
    ...extra,
  })
  if (!daemon) throw new Error('daemon did not start')
  daemons.push(daemon)
  return {
    daemon,
    client: createDaemonClient(daemonPaths(home, env()).socket),
  }
}
async function until<T>(
  read: () => T | undefined | false | Promise<T | undefined | false>,
  ms = 4000
) {
  const deadline = Date.now() + ms
  for (;;) {
    const value = await read()
    if (value) return value
    if (Date.now() > deadline) throw new Error('condition not met in time')
    await new Promise((resolve) => setTimeout(resolve, 25))
  }
}
const updates = (status: string) =>
  api.delivered.filter(
    (op) =>
      op.kind === 'runtime-update' &&
      (op.body as { runtimeStatus?: string }).runtimeStatus === status
  )
const reports = () => api.delivered.filter((op) => op.kind === 'report')

async function sleeper() {
  const child = spawn('sleep', ['30'], { stdio: 'ignore' })
  children.push(child)
  const startTime = (await processStartTime(child.pid!))!
  return { child, pid: child.pid!, startTime }
}

describe('daemon', () => {
  it('finalizes a killed watched child with a recovery report', async () => {
    const { client } = await start()
    const { child, pid, startTime } = await sleeper()
    await client.call('watch.register', {
      pid,
      startTime,
      executionId: 'agex_a',
      parentExecutionId: 'agex_p',
      briefId: 'brf_1',
      nativeRef: 'codex:abc',
      cwd: repo,
    })
    await writeFile(join(repo, 'src.txt'), 'edited\n')
    const killedAt = Date.now()
    child.kill('SIGKILL')
    await until(() => updates('exited').length > 0)
    expect(Date.now() - killedAt).toBeLessThan(4000)
    const [report] = reports()
    expect(report!.body).toMatchObject({
      kind: 'recovery',
      status: 'partial',
      sourceRef: 'daemon:recovery:agex_a',
    })
    expect((report!.body as { bodyMarkdown: string }).bodyMarkdown).toContain(
      'unknown (876 did not start this process)'
    )
    expect(updates('exited')[0]!.body).toMatchObject({
      endReason: 'exited-without-report',
      exitCode: null,
      scopeViolations: ['src.txt'],
    })
    const { event } = await client.call('events.next', {
      executionId: 'agex_a',
      timeoutMs: 1000,
    })
    expect(event).toMatchObject({
      runtimeStatus: 'exited',
      reportId: 'rpt_1',
      endReason: 'exited-without-report',
    })
  })

  it('binds an observed process and marks it running', async () => {
    api.sessionState = { processStatus: undefined }
    const { client } = await start()
    const { pid, startTime } = await sleeper()
    await client.call('watch.register', {
      pid,
      startTime,
      executionId: 'agex_b',
      nativeRef: 'codex:b',
      cwd: repo,
    })
    await until(() => updates('running').length > 0)
    expect(api.delivered.find((op) => op.kind === 'bind')?.body).toMatchObject({
      provider: '876-daemon',
      authority: 'observed',
      pid,
    })
  })

  it('runs a managed fake worker that exits 0 without a report', async () => {
    const { client } = await start()
    await client.call('launch', {
      executionId: 'agex_m',
      command: [process.execPath, '-e', 'console.log("done")'],
      env: { PROJECTS_EXECUTION_ID: 'agex_m' },
      cwd: repo,
      parentExecutionId: 'agex_p',
      harness: 'agy',
    })
    await until(() => updates('exited').length > 0)
    expect(updates('starting')[0]!.body).toMatchObject({
      runtimeStatus: 'starting',
      harness: 'antigravity',
    })
    expect(updates('exited')[0]!.body).toMatchObject({
      exitCode: 0,
      endReason: 'exited-without-report',
    })
    const body = (reports()[0]!.body as { bodyMarkdown: string }).bodyMarkdown
    expect(body).toContain('- Exit: exit code 0')
    expect(body).toContain('done')
  })

  it('fails the launch of a tool that ends at once, with its own message and no secret', async () => {
    const tool = join(repo, 'fake-tool')
    await writeFile(
      tool,
      '#!/bin/sh\necho "Not signed in. Key sk-ant-abcdefghijklmnop was rejected." >&2\nexit 0\n',
      { mode: 0o755 }
    )
    const { client } = await start({
      timing: { ...TIMING, failedLaunchMs: LAUNCH_SETTLE_MS },
    })
    await client.call('launch', {
      executionId: 'agex_short',
      command: [tool],
      env: {},
      cwd: repo,
      parentExecutionId: 'agex_p',
    })
    await until(() => updates('startup_failed').length > 0)
    expect(updates('startup_failed')[0]!.body).toMatchObject({
      exitCode: 0,
      endReason: 'startup-failed',
      endDetail: 'Not signed in. Key [redacted] was rejected.',
    })
    expect(updates('exited')).toHaveLength(0)
  })

  it('marks a managed worker that never connected as startup_failed', async () => {
    api.sessionState = {
      processStatus: 'starting',
      endedAt: null,
      state: 'active',
    }
    const { client } = await start()
    await client.call('launch', {
      executionId: 'agex_n',
      command: [process.execPath, '-e', 'process.exit(3)'],
      env: {},
      cwd: repo,
    })
    await until(() => updates('startup_failed').length > 0)
  })

  it('kills a managed worker at maxRuntimeMs', async () => {
    const { client } = await start()
    await client.call('launch', {
      executionId: 'agex_t',
      command: ['sleep', '30'],
      env: {},
      cwd: repo,
      maxRuntimeMs: 200,
    })
    await until(() => updates('exited').length > 0)
    expect(updates('exited')[0]!.body).toMatchObject({
      endReason: 'max-runtime',
      endDetail: 'killed by maxRuntimeMs after 200 ms',
    })
  })

  it('cancels a managed worker', async () => {
    const { client } = await start()
    await client.call('launch', {
      executionId: 'agex_c',
      command: ['sleep', '30'],
      env: {},
      cwd: repo,
    })
    await until(() => updates('starting').length > 0)
    expect(
      await client.call('cancel', { executionId: 'agex_c', reason: 'stop' })
    ).toEqual({ cancelled: true })
    await until(() => updates('cancelled').length > 0)
    expect(updates('cancelled')[0]!.body).toMatchObject({
      endReason: 'canceled',
      endDetail: 'cancelled by orchestrator: stop',
    })
  })

  it.each(['RPC', 'server command'])('routes %s cancellation of a tracked Rex worker through the forwarder', async (route) => {
    const ref = 'block:1111-2222'
    const paths = daemonPaths(home, env())
    await mkdir(paths.dir, { recursive: true })
    await writeFile(
      join(paths.dir, 'rex-forwarder.json'),
      JSON.stringify({
        tracked: {
          [ref]: {
            executionId: 'agex_rex',
            label: 'agex_rex',
            pid: 123,
            terminal: false,
          },
        },
        registrations: {},
      })
    )
    const version = vi.spyOn(RexClient.prototype, 'version').mockRejectedValue(
      Object.assign(new Error('Rex unavailable'), { code: 'ENOENT' })
    )
    const close = vi
      .spyOn(RexClient.prototype, 'close')
      .mockResolvedValue(undefined)
    const reportCommandResult = vi.fn(async () => true)
    if (route === 'server command') {
      api.commands = vi.fn<NonNullable<DaemonApi['commands']>>().mockResolvedValue([{
        object: 'daemon-command',
        id: 'dcmd_rex_cancel',
        kind: 'cancel',
        machineId: 'machine',
        machineLabel: null,
        status: 'pending',
        executionId: 'agex_rex',
        runId: 'run_rex',
        requestedByExecutionId: 'agex_parent',
        payload: { executionId: 'agex_rex', reason: 'stop' },
        result: null,
        createdAt: 100,
        acknowledgedAt: null,
        startedAt: null,
        finishedAt: null,
        expiresAt: 400,
      }])
      api.ackCommand = vi.fn(async () => true)
      api.reportCommandResult = reportCommandResult
    }
    try {
      const { client } = await start()
      if (route === 'RPC') {
        expect(await client.call('cancel', { executionId: 'agex_unknown' })).toEqual({
          cancelled: false,
        })
        expect(await client.call('cancel', { executionId: 'agex_rex', reason: 'stop' })).toEqual({
          cancelled: true,
        })
      } else {
        await until(() => reportCommandResult.mock.calls.length > 0, 20_000)
        expect(reportCommandResult).toHaveBeenCalledWith(
          'dcmd_rex_cancel',
          expect.objectContaining({
            status: 'succeeded',
            delegation: { cancelled: true, executionId: 'agex_rex' },
          })
        )
      }
      await until(() => updates('exited').length > 0)
      expect(updates('exited')[0]).toMatchObject({
        executionId: 'agex_rex',
        body: {
          terminationReason: 'cancelled',
          metadata: { cancelReason: 'stop' },
        },
      })
      expect(close).toHaveBeenCalledExactlyOnceWith(ref)
      expect(await client.call('cancel', { executionId: 'agex_rex' })).toEqual({ cancelled: false })
    } finally {
      version.mockRestore()
      close.mockRestore()
    }
  }, 30_000)

  // Regression: PROJ-1506, a start from another machine never ran the recipe path.
  it('answers a start from another machine with the refusal of a launch here', async () => {
    const reportCommandResult = vi.fn(async () => true)
    let taken = false
    api.commands = vi.fn<NonNullable<DaemonApi['commands']>>(async () => taken ? [] : [{
      object: 'daemon-command',
      id: 'dcmd_start',
      kind: 'delegate_start',
      machineId: 'machine',
      machineLabel: null,
      status: 'pending',
      executionId: 'agex_child',
      runId: 'run_child',
      requestedByExecutionId: 'agex_parent',
      payload: { executionId: 'agex_child', cwd: join(home, 'missing') },
      result: null,
      createdAt: 100,
      acknowledgedAt: null,
      startedAt: null,
      finishedAt: null,
      expiresAt: 400,
    }])
    api.ackCommand = vi.fn(async () => (taken = true))
    api.reportCommandResult = reportCommandResult
    await start({ delegationApi: { organizationId: 'org' } as never })
    await until(() => reportCommandResult.mock.calls.length > 0, 20_000)
    expect(reportCommandResult).toHaveBeenCalledExactlyOnceWith(
      'dcmd_start',
      expect.objectContaining({
        status: 'failed',
        delegation: expect.objectContaining({
          ok: false,
          executionId: 'agex_child',
          kind: 'workspace-missing',
        }),
      })
    )
  }, 30_000)

  it('starts a launch and logs a warning while memory is short', async () => {
    meminfo = 'MemAvailable: 102400 kB'
    const { client } = await start()
    const launched = await client.call('launch', {
      executionId: 'agex_mem',
      command: ['sleep', '30'],
      env: {},
      cwd: repo,
    })
    expect(launched.state).toBe('running')
    await until(async () =>
      (await readFile(daemonPaths(home, env()).log, 'utf8')).includes(
        'low memory: 100 MB free; the kernel may end a worker'
      )
    )
  })

  it('queues a launch until its dependency has finished', async () => {
    const { client } = await start()
    await client.call('launch', {
      executionId: 'agex_first',
      command: ['sleep', '30'],
      env: {},
      cwd: repo,
    })
    const second = await client.call('launch', {
      executionId: 'agex_second',
      command: [process.execPath, '-e', ''],
      env: {},
      cwd: repo,
      after: ['agex_first'],
    })
    expect(second.state).toBe('queued')
    await client.call('cancel', { executionId: 'agex_first' })
    await until(() =>
      api.delivered.some(
        (op) =>
          op.executionId === 'agex_second' &&
          (op.body as { runtimeStatus?: string }).runtimeStatus === 'starting'
      )
    )
  })

  it.each(['change', 'remove'])('picks up a worker limit override %s while running', async (operation) => {
    await mkdir(join(home, '.876'), { recursive: true })
    const config = join(home, '.876', 'machine.json')
    await writeFile(config, JSON.stringify({ maxWorkers: 1 }))
    const { client } = await start({ maxWorkers: 2 })
    try {
      await client.call('launch', {
        executionId: 'agex_cap1',
        command: ['sleep', '30'],
        env: {},
        cwd: repo,
      })
      const second = await client.call('launch', {
        executionId: 'agex_cap2',
        command: ['sleep', '30'],
        env: {},
        cwd: repo,
      })
      expect(second).toMatchObject({
        state: 'queued',
        admission: {
          decision: 'queued',
          reasonCode: 'MACHINE_AT_CAPACITY',
          numbers: { maxWorkers: 1 },
        },
      })
      expect((await client.call('status', {})).headroom?.maxWorkers).toBe(1)
      if (operation === 'remove') await rm(config)
      else await writeFile(config, JSON.stringify({ maxWorkers: 2 }))
      expect((await client.call('status', {})).headroom?.maxWorkers).toBe(2)
      await until(async () => (await client.call('status', {})).headroom?.workers === 2)
    } finally {
      await client.call('cancel', { executionId: 'agex_cap1' }).catch(() => {})
      await client.call('cancel', { executionId: 'agex_cap2' }).catch(() => {})
    }
  })

  it('applies a lower worker limit before spawning a launch already in admission', async () => {
    await mkdir(join(home, '.876'), { recursive: true })
    const config = join(home, '.876', 'machine.json')
    const { client } = await start({
      maxWorkers: 2,
      timing: {
        ...TIMING,
        admissionMs: ADMISSION_RECHECK_MS,
        scanMs: ADMISSION_RECHECK_MS,
      },
    })
    await client.call('launch', {
      executionId: 'agex_running',
      command: ['sleep', '30'],
      env: {},
      cwd: repo,
    })
    const session = api.session
    api.session = async (executionId) => {
      if (executionId === 'agex_waiting')
        await writeFile(config, JSON.stringify({ maxWorkers: 1 }))
      return session(executionId)
    }
    try {
      expect(
        await client.call('launch', {
          executionId: 'agex_waiting',
          command: ['sleep', '30'],
          env: {},
          cwd: repo,
        })
      ).toMatchObject({
        state: 'queued',
        admission: {
          decision: 'queued',
          reasonCode: 'MACHINE_AT_CAPACITY',
          numbers: { maxWorkers: 1 },
        },
      })
      expect((await client.call('status', {})).headroom?.maxWorkers).toBe(1)
    } finally {
      await client.call('cancel', { executionId: 'agex_waiting' }).catch(() => {})
      await client.call('cancel', { executionId: 'agex_running' }).catch(() => {})
    }
  })

  it('keeps a queued launch across a daemon restart and starts it', async () => {
    const first = await start({ maxWorkers: 1 })
    await first.client.call('launch', {
      executionId: 'agex_dependency',
      command: ['sleep', '30'],
      env: {},
      cwd: repo,
    })
    const queued = await first.client.call('launch', {
      executionId: 'agex_persist',
      briefId: 'impbrf_persist',
      command: [process.execPath, '-e', 'console.log(process.env.PROJECTS_BRIEF_ID)'],
      env: { PROJECTS_BRIEF_ID: 'impbrf_persist' },
      cwd: repo,
      after: ['agex_dependency'],
    })
    expect(queued.state).toBe('queued')
    await first.daemon.stop()
    daemons = []
    const restarted = await start({
      maxWorkers: 1,
      timing: { ...TIMING, admissionMs: ADMISSION_RECHECK_MS },
    })
    await restarted.client.call('cancel', { executionId: 'agex_dependency' })
    await until(() =>
      api.delivered.some(
        (op) =>
          op.executionId === 'agex_persist' &&
          (op.body as { runtimeStatus?: string }).runtimeStatus === 'starting'
      )
    )
    const log = join(daemonPaths(home, env()).runs, 'agex_persist.log')
    await until(async () =>
      (await readFile(log, 'utf8').catch(() => '')).includes('impbrf_persist')
    )
    expect(updates('lost')).toHaveLength(0)
  })

  it('finalizes a process that died while the daemon was down as lost', async () => {
    const first = await start()
    const { child, pid, startTime } = await sleeper()
    await first.client.call('watch.register', {
      pid,
      startTime,
      executionId: 'agex_l',
      parentExecutionId: 'agex_p',
      nativeRef: 'codex:l',
      cwd: repo,
    })
    await first.daemon.stop()
    daemons = []
    child.kill('SIGKILL')
    await new Promise((resolve) => setTimeout(resolve, 100))
    await start()
    await until(() => updates('lost').length > 0)
    expect(updates('lost')[0]!.body).toMatchObject({ endReason: 'lost' })
    expect((reports()[0]!.body as { title: string }).title).toBe(
      'Recovery report (synthetic): process ended while the daemon was not running'
    )
  })

  it('lets only one instance run', async () => {
    await start()
    expect(
      await runDaemon({
        homeDir: home,
        env: env(),
        version: 'test',
        api: () => api,
        timing: TIMING,
        readMeminfo: async () => meminfo,
        readPressure: async () => 'some avg10=0.00',
      })
    ).toBeNull()
  })

  it('retries API mutations until they are delivered', async () => {
    api.failNext = 1
    const { client } = await start()
    const { child, pid, startTime } = await sleeper()
    await client.call('watch.register', {
      pid,
      startTime,
      executionId: 'agex_o',
      parentExecutionId: 'agex_p',
      nativeRef: 'codex:o',
      cwd: repo,
    })
    child.kill('SIGKILL')
    await until(() => updates('exited').length > 0, 10_000)
    const status = await client.call('status', {})
    expect(status.outboxDepth).toBe(0)
  }, 15_000)

  it('warns when a launch shares a working tree', async () => {
    const { client } = await start()
    await client.call('launch', {
      executionId: 'agex_s1',
      command: ['sleep', '30'],
      env: {},
      cwd: repo,
    })
    await until(() => updates('starting').length > 0)
    const second = await client.call('launch', {
      executionId: 'agex_s2',
      command: ['sleep', '30'],
      env: {},
      cwd: repo,
    })
    expect(second.warnings).toEqual([
      expect.stringContaining('Another worker is active in'),
    ])
  })

  it('refreshes quota snapshots into the ledger on daemon startup without spending tokens', async () => {
    const host: HostEnvironment = {
      homeDir: home,
      pathDirs: [],
      platform: process.platform,
      pathSeparator: ':',
    }
    await writeInstalls(host, {
      profiles: {
        gemini: {
          harness: 'agy',
          account: 'agy2',
          model: 'gemini-3.8-flash-high',
        },
      },
    })
    const ledger = new UsageLedger({ homeDir: home })
    const row = normalizeLedgerRow({
      harnessKey: 'agy',
      accountRef: 'agy2',
      bucket: 'gemini',
      windowKind: 'five_hour',
      windowMinutes: 300,
      scopeModel: null,
      state: 'available',
      provenance: 'reported',
      usedPercent: 12,
      resetsAt: 9_999_999_999,
      observedAt: Math.floor(Date.now() / 1000),
    })
    let readerCalls = 0
    const daemon = await runDaemon({
      homeDir: home,
      env: env(),
      version: 'test',
      api: () => api,
      timing: TIMING,
      readMeminfo: async () => meminfo,
      readPressure: async () => 'some avg10=0.00',
      usage: {
        host,
        ledger,
        run: async () => {
          throw new Error('run should not be invoked when reader stub handles snapshot')
        },
        reader: async () => {
          readerCalls += 1
          return { status: 'read', rows: [row] }
        },
      },
    })
    if (!daemon) throw new Error('daemon did not start')
    daemons.push(daemon)
    const deadline = Date.now() + 4000
    let cached = await ledger.cached()
    while (cached.length === 0 && Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 25))
      cached = await ledger.cached()
    }
    expect(readerCalls).toBe(1)
    expect(cached).toEqual([row])
  })
})
