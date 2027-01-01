import type { RecordUsageInput } from '@876/projects'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
  utimes,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AgentSessionStatus, ExecutionReport } from '@876/projects'
import { daemonPaths, type DaemonHttpApi } from '@876/projects/agent-daemon'
import { processStartTime } from '@876/projects/agent-lineage'

import { createDaemonApi, type DaemonApi } from './api.js'
import type { OomTarget } from './classify.js'
import {
  Engine,
  isRecoveryReportKey,
  serverCancellationReason,
  type EngineOptions,
} from './engine.js'
import { Journal } from './journal.js'
import type { ProcessTable } from './observer.js'
import { Outbox, type QueuedOp } from './outbox.js'
import * as processes from './processes.js'
import {
  resolveModelCacheAccountKey,
  validateHarnessModel,
} from './preflight.js'
import { emptyState, type Entry } from './state.js'
import { ObserverTokens } from './taps/observer-tokens.js'
import { isProcessAlive } from './watcher.js'
import { withWholeSession, type FakeDaemonApi } from './api-fake.js'

const TIMING = {
  pollMs: 20,
  scanMs: 60_000,
  heartbeatMs: 60_000,
  admissionMs: 60_000,
  startupWindowMs: 60_000,
  // The fake workers here end within a second; the short-life rule has its own test.
  failedLaunchMs: 0,
  startupPollMs: 60_000,
  reportWaitMs: 20,
  reportPollMs: 5,
  killGraceMs: 200,
  reportStableMs: 150,
}

let home: string
let cwd: string
let delivered: QueuedOp[]
let engines: Engine[]

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), '876-engine-'))
  cwd = await mkdtemp(join(tmpdir(), '876-engine-cwd-'))
  delivered = []
  engines = []
})
afterEach(async () => {
  for (const engine of engines) engine.stop()
  // Finalization writes its journal entry after the terminal update is out.
  await pause(600)
  await rm(home, { recursive: true, force: true })
  await rm(cwd, { recursive: true, force: true })
})

const api = (): DaemonApi =>
  ({
    async session() {
      return {
        children: [],
        currentTask: null,
        note: null,
        lastActivityAt: null,
        processStatus: 'connected',
        endedAt: null,
        state: 'active',
      } as unknown as AgentSessionStatus
    },
    async reports() {
      return []
    },
    async briefScope() {
      return { scopePaths: [], forbiddenPaths: [] }
    },
  }) as unknown as DaemonApi

async function createEngine(
  extra: Partial<Omit<EngineOptions, 'api'>> & {
    api?: () => FakeDaemonApi | null
  } = {},
  state = emptyState()
) {
  const paths = daemonPaths(home)
  await mkdir(paths.runs, { recursive: true })
  await writeFile(
    join(home, '.876', 'machine-credential.json'),
    JSON.stringify({ machineId: 'machine_test', credential: 'cred_test' })
  )
  const journal = new Journal(paths)
  const sink = delivered
  const outbox = new Outbox(
    paths.outbox,
    async (op) => {
      sink.push(op)
      return { ok: true }
    },
    {
      now: Date.now,
      warn: () => {},
      onError: () => {},
      onDelivered: () => {},
    }
  )
  const engine = new Engine({
    homeDir: home,
    paths,
    machineId: 'machine_test',
    state,
    journal,
    outbox,
    log: () => {},
    timing: TIMING,
    readMeminfo: async () => 'MemAvailable: 8388608 kB',
    readPressure: async () => 'some avg10=0.00',
    oomKilled: async () => false,
    ...extra,
    api: () => {
      const fake = (extra.api ?? api)()
      return fake && withWholeSession(fake)
    },
  })
  engines.push(engine)
  return { engine, outbox }
}

const runtimeUpdates = () =>
  delivered
    .filter((op) => op.kind === 'runtime-update')
    .map((op) => op.body as Record<string, unknown>)
const ended = () =>
  runtimeUpdates().find((body) =>
    ['exited', 'startup_failed', 'cancelled', 'lost'].includes(
      String(body.runtimeStatus)
    )
  )
async function until<T>(read: () => T | undefined | false, ms = 5000) {
  const deadline = Date.now() + ms
  for (;;) {
    const value = read()
    if (value) return value
    if (Date.now() > deadline) throw new Error('condition not met in time')
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function launch(
  engine: Engine,
  outbox: Outbox,
  command: string[],
  extra: Record<string, unknown> = {}
) {
  await engine.launch({
    executionId: 'exe_1',
    parentExecutionId: 'exe_parent',
    command,
    env: {},
    cwd,
    ...extra,
  })
  await engine.start()
  void outbox
}

/** Cancels the worker and waits until the daemon has finished with it. */
async function stop(engine: Engine, executionId = 'exe_1') {
  await engine.cancel(executionId)
  await until(ended)
  await pause(50)
}

const sh = (script: string) => ['sh', '-c', script]

describe('hasActiveStarts', () => {
  it.each([
    ['runs in its own scope', () => 'user' as const, false],
    ['is a direct child of the daemon', () => null, true],
  ])('for a running worker that %s', async (_name, scopeSupport, busy) => {
    const { engine, outbox } = await createEngine({
      workerScopes: true,
      scopeSupport,
    })
    expect(engine.hasActiveStarts()).toBe(false)
    // A scoped launch creates a real systemd unit named after the Execution,
    // so a fixed id collides with any other run or a unit left behind.
    const executionId = `exe_starts_${basename(cwd)}`
    const launching = launch(engine, outbox, sh('sleep 30'), { executionId })
    expect(engine.hasActiveStarts()).toBe(true)
    await launching
    await until(() => engine.processes()[0]?.phase === 'running')
    await until(() => engine.hasActiveStarts() === busy)
    await stop(engine, executionId)
    expect(engine.hasActiveStarts()).toBe(false)
  })
})

describe('supervised launches', () => {
  it('records pid, start time, machine, account and model on the binding at start', async () => {
    const { engine, outbox } = await createEngine()
    await launch(engine, outbox, sh('sleep 30'), {
      harness: 'claude',
      model: 'claude-sonnet-5-5',
      account: '~/.claude-account2',
      accountRef: 'acct_ref_1',
    })
    await outbox.flush()
    const starting = runtimeUpdates().find(
      (body) => body.runtimeStatus === 'starting'
    )
    const pid = starting?.pid as number
    expect(pid).toBeGreaterThan(0)
    expect(starting).toMatchObject({
      machineId: 'machine_test',
      pidStartTime: await processStartTime(pid),
      account: '~/.claude-account2',
      accountRef: 'acct_ref_1',
      model: 'claude-sonnet-5-5',
    })
    expect(starting?.pidStartTime).toEqual(expect.any(String))
    await stop(engine)
  })

  it.runIf(process.platform === 'linux')(
    'starts the worker with oom_score_adj 500',
    async () => {
      const { engine, outbox } = await createEngine()
      await launch(engine, outbox, sh('sleep 30'))
      await outbox.flush()
      const pid = runtimeUpdates().find(
        (body) => body.runtimeStatus === 'starting'
      )?.pid
      expect(
        (await readFile(`/proc/${pid}/oom_score_adj`, 'utf8')).trim()
      ).toBe('500')
      await stop(engine)
    }
  )

  it('classifies a clean exit as ok', async () => {
    const { engine, outbox } = await createEngine()
    await launch(engine, outbox, sh('exit 0'))
    expect(await until(ended)).toMatchObject({ endClass: 'ok', exitCode: 0 })
    void outbox
  })

  it('sends the terminal updates before acknowledging a queued cancellation', async () => {
    const daemonApi = api()
    const reports = vi.spyOn(daemonApi, 'reports')
    const { engine } = await createEngine({
      api: () => daemonApi,
    })
    const launch = await engine.launch({
      executionId: 'exe_queued',
      parentExecutionId: 'exe_parent',
      command: sh('exit 0'),
      env: {},
      cwd,
      after: ['exe_dep'],
    })
    expect(launch.state).toBe('queued')

    expect(await engine.cancel('exe_queued', 'retargeting')).toBe(true)

    expect(delivered.map((op) => op.kind)).toEqual(['end-session'])
    expect(delivered[0]).toMatchObject({
      executionId: 'exe_queued',
      kind: 'end-session',
      body: {
        outcome: 'cancelled',
        endReason: 'canceled',
        endDetail: 'cancelled by orchestrator: retargeting',
      },
    })
    expect(engine.state.entries['exec:exe_queued']).toMatchObject({
      phase: 'finalized',
      runtimeStatus: 'cancelled',
      endReason: 'canceled',
      reportId: null,
    })
    expect(reports).not.toHaveBeenCalled()
  })

  it('keeps launches beyond the worker limit in the queue', async () => {
    const { engine } = await createEngine({
      maxWorkers: 1,
    })
    await engine.start()
    await engine.launch({
      executionId: 'exe_1',
      parentExecutionId: 'exe_parent',
      command: sh('sleep 30'),
      env: {},
      cwd,
    })
    const second = await engine.launch({
      executionId: 'exe_2',
      parentExecutionId: 'exe_parent',
      command: sh('sleep 30'),
      env: {},
      cwd,
    })
    expect(second).toMatchObject({
      state: 'queued',
      admission: { decision: 'queued', reasonCode: 'MACHINE_AT_CAPACITY' },
    })
    await engine.cancel('exe_1')
    await engine.cancel('exe_2')
  })

  it('re-reads the worker cap on each admission pass', async () => {
    let cap: number | undefined = 1
    const { engine } = await createEngine({
      maxWorkers: cap,
      maxWorkersProvider: async () => cap,
    })
    await engine.start()
    await engine.launch({
      executionId: 'exe_1',
      parentExecutionId: 'exe_parent',
      command: sh('sleep 30'),
      env: {},
      cwd,
    })
    const second = await engine.launch({
      executionId: 'exe_2',
      parentExecutionId: 'exe_parent',
      command: sh('sleep 30'),
      env: {},
      cwd,
    })
    expect(second).toMatchObject({
      state: 'queued',
      admission: { decision: 'queued', reasonCode: 'MACHINE_AT_CAPACITY' },
    })
    cap = 2
    expect(await engine.headroom()).toMatchObject({ workers: 1, maxWorkers: 2 })
    expect(await engine.previewAdmission({})).toMatchObject({
      numbers: { workers: 1, maxWorkers: 2 },
    })
    expect(await engine.admissionContext()).toMatchObject({
      capacity: { maxWorkers: 2, workers: 1 },
      live: [expect.objectContaining({ key: 'exe_1' })],
    })
    await engine.admitQueued()
    expect(engine.state.entries['exec:exe_2']?.phase).toBe('running')
    await engine.cancel('exe_1')
    await engine.cancel('exe_2')
    await stop(engine)
  })

  it('starts the next worker as soon as a slot is released', async () => {
    const { engine } = await createEngine({
      maxWorkers: 1,
      timing: {
        ...TIMING,
        admissionMs: 60_000,
        scanMs: 60_000,
        reportWaitMs: 3000,
      },
    })
    await engine.start()
    await engine.launch({
      executionId: 'exe_1',
      parentExecutionId: 'exe_parent',
      command: sh('sleep 30'),
      env: {},
      cwd,
    })
    const second = await engine.launch({
      executionId: 'exe_2',
      parentExecutionId: 'exe_parent',
      command: sh('sleep 30'),
      env: {},
      cwd,
    })
    expect(second).toMatchObject({
      state: 'queued',
      admission: { decision: 'queued', reasonCode: 'MACHINE_AT_CAPACITY' },
    })
    await engine.cancel('exe_1')
    await vi.waitFor(
      async () => {
        await engine.admitQueued()
        expect(engine.state.entries['exec:exe_2']?.phase).toBe('running')
      },
      { timeout: 3000 }
    )
    await engine.cancel('exe_2')
  })

  it('classifies a failing exit as error', async () => {
    const { engine, outbox } = await createEngine()
    await launch(engine, outbox, sh('echo boom; exit 3'))
    expect(await until(ended)).toMatchObject({
      endClass: 'crash',
      exitCode: 3,
    })
  })

  it('classifies a signal death as killed', async () => {
    const { engine, outbox } = await createEngine({
      oomKilled: async () => false,
    })
    await launch(engine, outbox, sh('sleep 30'))
    await outbox.flush()
    const pid = runtimeUpdates().find(
      (body) => body.runtimeStatus === 'starting'
    )?.pid as number
    process.kill(pid, 'SIGKILL')
    expect(await until(ended)).toMatchObject({
      endClass: 'killed',
      signal: 'SIGKILL',
    })
  })

  it('marks a managed worker lost when its PID disappears without an exit callback', async () => {
    const spawnManaged = processes.spawnManaged
    const spawnWithoutExit = vi
      .spyOn(processes, 'spawnManaged')
      .mockImplementationOnce(async (input) => ({
        ...(await spawnManaged(input)),
        exited: new Promise(() => {}),
      }))
    const { engine, outbox } = await createEngine()
    let pid: number | null = null
    try {
      await launch(engine, outbox, sh('exec sleep 30'))
      pid = engine.processes()[0]!.pid!
      expect(await isProcessAlive(pid, null)).toBe(true)

      process.kill(pid, 'SIGKILL')

      await until(() =>
        engine.processes().find((entry) => entry.phase === 'finalized')
      )
      expect(
        (await engine.childrenOf({ parentExecutionId: 'exe_parent' }))[0]
      ).toMatchObject({
        phase: 'finalized',
        runtimeStatus: 'lost',
        endReason: 'lost',
      })
      expect(ended()).toMatchObject({
        runtimeStatus: 'lost',
        endReason: 'lost',
      })
      expect(delivered.filter((op) => op.kind === 'report')).toEqual([
        expect.objectContaining({
          executionId: 'exe_1',
          body: expect.objectContaining({
            kind: 'recovery',
            status: 'final',
            result: 'failed',
            title:
              'Recovery report (synthetic): worker process disappeared before the daemon saw its exit status',
            bodyMarkdown: expect.stringContaining(
              'unknown (876 did not observe an exit status)'
            ),
          }),
        }),
      ])
    } finally {
      spawnWithoutExit.mockRestore()
      if (pid && (await isProcessAlive(pid, null))) process.kill(pid, 'SIGKILL')
    }
  })

  it('classifies a kernel-attributed kill as oom, asking about that pid', async () => {
    const asked: number[] = []
    const { engine, outbox } = await createEngine({
      oomKilled: async ({ pids, unit }) => {
        asked.push(...pids)
        expect(unit).toBeNull()
        return true
      },
    })
    await launch(engine, outbox, sh('sleep 30'))
    await outbox.flush()
    const pid = runtimeUpdates().find(
      (body) => body.runtimeStatus === 'starting'
    )?.pid as number
    process.kill(pid, 'SIGKILL')
    expect(await until(ended)).toMatchObject({
      endClass: 'oom',
      endReason: 'oom',
    })
    expect(asked[0]).toBe(pid)
  })

  it('reports oom when a build inside the worker was OOM-killed and the worker then got SIGTERM (PROJ-216)', async () => {
    const asked: OomTarget[] = []
    const { engine, outbox } = await createEngine({
      oomKilled: async (target) => {
        asked.push(target)
        return true
      },
    })
    await launch(engine, outbox, sh('sleep 30 & wait'))
    await outbox.flush()
    const pid = runtimeUpdates().find(
      (body) => body.runtimeStatus === 'starting'
    )?.pid as number
    // Let the daemon see the descendant before the worker ends.
    await pause(300)
    process.kill(-pid, 'SIGTERM')
    expect(await until(ended)).toMatchObject({
      endClass: 'oom',
      endReason: 'oom',
    })
    expect(asked).toHaveLength(1)
    expect(asked[0]!.pids[0]).toBe(pid)
    expect(asked[0]!.pids.length).toBeGreaterThan(1)
  })

  it('does not ask the kernel log about a clean exit', async () => {
    let asked = false
    const { engine, outbox } = await createEngine({
      oomKilled: async () => {
        asked = true
        return true
      },
    })
    await launch(engine, outbox, sh('exit 0'))
    expect(await until(ended)).not.toMatchObject({ endClass: 'oom' })
    expect(asked).toBe(false)
  })

  it('puts the heavy-command guard first on the worker PATH unless the launch turns it off (PROJ-216)', async () => {
    const guardBin = join(home, 'guard-bin')
    const out = join(cwd, 'path.txt')
    const { engine, outbox } = await createEngine({ guardBinDir: guardBin })
    await launch(engine, outbox, sh(`printf %s "$PATH" > ${out}`))
    await until(ended)
    const path = await readFile(out, 'utf8')
    expect(path.split(':')[0]).toBe(guardBin)
    expect(path.split(':').filter((entry) => entry === guardBin)).toHaveLength(
      1
    )
  })

  it('classifies a usage limit as quota with its limit text and reset time', async () => {
    const { engine, outbox } = await createEngine()
    await launch(
      engine,
      outbox,
      sh('echo "Claude AI usage limit reached. Resets in 2h"; exit 1')
    )
    const end = (await until(ended)) as Record<string, unknown>
    expect(end).toMatchObject({
      endClass: 'quota',
      endReason: 'usage-limit',
      endDetail: 'Claude AI usage limit reached. Resets in 2h',
    })
    const expected = Math.floor(Date.now() / 1000) + 7200
    expect(Math.abs((end.quotaResetAt as number) - expected)).toBeLessThan(30)
    expect(delivered.filter((op) => op.kind === 'report')).toEqual([
      expect.objectContaining({
        executionId: 'exe_1',
        body: expect.objectContaining({
          kind: 'recovery',
          status: 'partial',
          title: 'Recovery report (synthetic): quota reached',
        }),
      }),
    ])
  })

  it('does not terminate a live codex worker during startup watch when stderr has a prefixed auth/401 line alongside normal JSON events', async () => {
    const onStartupEvidence = vi.fn(async () => {})
    const { engine, outbox } = await createEngine({ onStartupEvidence })
    const liveLines = [
      JSON.stringify({ type: 'thread.started', thread_id: 'th_startup_1' }),
      JSON.stringify({ type: 'turn.started' }),
      'ERROR: {"error":{"message":"unexpected status 401 Unauthorized"}}',
      JSON.stringify({
        type: 'item.completed',
        item: {
          id: 'item_1',
          type: 'mcp_tool_call',
          server: '876-projects',
          tool: 'projects_context',
          status: 'completed',
        },
      }),
    ]
    const script = [
      `for (const line of ${JSON.stringify(liveLines)}) process.stdout.write(line + '\\n');`,
      `setTimeout(() => process.exit(0), 180);`,
    ].join(' ')

    await launch(engine, outbox, [process.execPath, '-e', script], {
      harness: 'codex',
      model: 'gpt-6.2-sol',
      usageAccount: 'codex-sol',
    })

    await pause(TIMING.pollMs * 4)
    await outbox.flush()
    expect(onStartupEvidence).not.toHaveBeenCalled()
    expect(engine.state.entries['exec:exe_1']?.phase).toBe('running')
    expect(ended()).toBeUndefined()

    const end = await until(ended)
    expect(end).toMatchObject({
      endClass: 'ok',
      exitCode: 0,
    })
    expect(onStartupEvidence).not.toHaveBeenCalled()
  })

  it('does not terminate a live codex worker when MCP client warnings follow JSON events on stderr', async () => {
    const onStartupEvidence = vi.fn(async () => {})
    const { engine, outbox } = await createEngine({ onStartupEvidence })
    const stdoutLines = [
      JSON.stringify({ type: 'thread.started', thread_id: 'th_startup_2' }),
      JSON.stringify({ type: 'turn.started' }),
    ]
    const stderrLines = [
      '2026-11-22T19:31:05.123Z ERROR rmcp::transport::worker: worker quit with fatal: Transport channel closed, when Client(reqwest::Error { kind: Status(401), url: "https://mcp.vercel.com/" })',
      'ERROR codex_core::mcp_connection_manager: MCP client for vercel failed to start: handshaking with MCP server failed: Auth required, when send initialize request',
    ]
    const script = [
      `for (const line of ${JSON.stringify(stdoutLines)}) process.stdout.write(line + '\\n');`,
      `for (const line of ${JSON.stringify(stderrLines)}) process.stderr.write(line + '\\n');`,
      `setTimeout(() => process.exit(0), 180);`,
    ].join(' ')

    await launch(engine, outbox, [process.execPath, '-e', script], {
      harness: 'codex',
      model: 'gpt-6.2-sol',
      usageAccount: 'codex-sol',
    })

    await pause(TIMING.pollMs * 4)
    await outbox.flush()
    expect(onStartupEvidence).not.toHaveBeenCalled()
    expect(engine.state.entries['exec:exe_1']?.phase).toBe('running')
    expect(ended()).toBeUndefined()

    const end = await until(ended)
    expect(end).toMatchObject({ endClass: 'ok', exitCode: 0 })
    expect(onStartupEvidence).not.toHaveBeenCalled()
  })

  const RMCP_401 =
    '2026-11-22T19:31:05.123Z ERROR rmcp::transport::worker: worker quit with fatal: Transport channel closed, when Client(reqwest::Error { kind: Status(401), url: "https://mcp.vercel.com/" })'
  const LONG_EVENT = JSON.stringify({
    type: 'item.completed',
    item: {
      id: 'item_1',
      type: 'command_execution',
      aggregated_output: `not logged in ${'x'.repeat(20_000)}`,
    },
  })

  it.each([
    ['a tracing 401 warning before the first JSON event', [RMCP_401]],
    ['a truncated tail of one long event line', [LONG_EVENT]],
    [
      'a cut event line followed by a tracing 401 warning',
      [LONG_EVENT, RMCP_401],
    ],
  ])('does not terminate a live codex worker with %s', async (_name, lines) => {
    const onStartupEvidence = vi.fn(async () => {})
    const { engine, outbox } = await createEngine({ onStartupEvidence })
    const script = [
      `for (const line of ${JSON.stringify(lines)}) process.stdout.write(line + '\\n');`,
      `setTimeout(() => process.exit(0), 180);`,
    ].join(' ')

    await launch(engine, outbox, [process.execPath, '-e', script], {
      harness: 'codex',
      model: 'gpt-6.2-sol',
      usageAccount: 'codex-sol',
    })

    await pause(TIMING.pollMs * 4)
    await outbox.flush()
    expect(onStartupEvidence).not.toHaveBeenCalled()
    expect(engine.state.entries['exec:exe_1']?.phase).toBe('running')

    const end = await until(ended)
    expect(end).toMatchObject({ endClass: 'ok', exitCode: 0 })
    expect(onStartupEvidence).not.toHaveBeenCalled()
  })

  it.each([
    ['live', false],
    ['after a daemon restart', true],
  ])(
    'does not terminate a live codex worker whose first event follows a stderr line and precedes a long event and a login warning (%s)',
    async (_name, restart) => {
      const onStartupEvidence = vi.fn(async () => {})
      const { engine, outbox } = await createEngine({ onStartupEvidence })
      const lines = [
        RMCP_401,
        JSON.stringify({ type: 'thread.started' }),
        LONG_EVENT,
        'warning: MCP server vercel is not logged in',
      ]
      const script = [
        `for (const line of ${JSON.stringify(lines)}) process.stdout.write(line + '\\n');`,
        `setTimeout(() => process.exit(0), 180);`,
      ].join(' ')

      await launch(engine, outbox, [process.execPath, '-e', script], {
        harness: 'codex',
        model: 'gpt-6.2-sol',
        usageAccount: 'codex-sol',
      })
      // A restarted daemon has an empty in-memory set of seen events.
      if (restart)
        (
          engine as unknown as { sawHarnessEvent: Set<string> }
        ).sawHarnessEvent.clear()

      await pause(TIMING.pollMs * 4)
      await outbox.flush()
      expect(onStartupEvidence).not.toHaveBeenCalled()
      expect(engine.state.entries['exec:exe_1']?.phase).toBe('running')

      const end = await until(ended)
      expect(end).toMatchObject({ endClass: 'ok', exitCode: 0 })
      expect(onStartupEvidence).not.toHaveBeenCalled()
    }
  )
})

describe('report ready', () => {
  const tableOf = (children: number): ProcessTable => {
    const table: ProcessTable = new Map()
    for (let index = 0; index < children; index++)
      table.set(900 + index, {
        pid: 900 + index,
        ppid: process.pid,
        startTime: '1',
        name: 'child',
        args: [],
        cpuSeconds: null,
        cpuPercent: null,
        rssBytes: null,
        elapsedSeconds: null,
        cwd: null,
        env: {},
      })
    return table
  }
  const reportReady = () =>
    runtimeUpdates().find((body) => body.reportReady !== undefined)

  it('is sent when the report has been unchanged for the window and no children are alive, never earlier', async () => {
    let children = 1
    const { engine, outbox } = await createEngine({
      processTable: async () => {
        const table = tableOf(children)
        // The test's children hang below the worker's pid, whatever it is.
        const pid = runtimeUpdates().find(
          (body) => body.runtimeStatus === 'starting'
        )?.pid as number
        for (const process of table.values()) process.ppid = pid
        return table
      },
    })
    const report = join(cwd, 'report.md')
    await launch(engine, outbox, sh('sleep 30'), { reportPath: report })
    await outbox.flush()
    // No file yet: nothing to announce.
    await pause(TIMING.reportStableMs * 2)
    await outbox.flush()
    expect(reportReady()).toBeUndefined()

    const wroteAt = Date.now()
    await writeFile(report, 'first draft')
    // The file is stable but a child is alive: still not ready.
    await pause(TIMING.reportStableMs * 3)
    await outbox.flush()
    expect(reportReady()).toBeUndefined()

    // A rewrite restarts the window.
    await writeFile(report, 'final text')
    const rewrittenAt = Date.now()
    children = 0
    const ready = await until(() => {
      void outbox.flush()
      return reportReady()
    })
    expect(Date.now() - rewrittenAt).toBeGreaterThanOrEqual(
      TIMING.reportStableMs - 30
    )
    expect(Date.now()).toBeGreaterThan(wroteAt + TIMING.reportStableMs)
    expect(ready.reportReady).toEqual({ path: report, exited: false })
    await stop(engine)
  })

  it('is sent with the exit when the process ends with the report on disk', async () => {
    const { engine, outbox } = await createEngine()
    const report = join(cwd, 'report.md')
    await launch(engine, outbox, sh(`echo done > '${report}'`), {
      reportPath: report,
    })
    expect(await until(ended)).toMatchObject({
      endClass: 'ok',
      reportReady: { path: report, exited: true },
    })
    void outbox
  })

  it('files the configured report as an ended-early handoff before updating the terminal state', async () => {
    const { engine, outbox } = await createEngine()
    const report = join(cwd, 'partial.md')
    await launch(
      engine,
      outbox,
      sh(`printf '%s' 'Changed implementation; checks not run.' > '${report}'`),
      {
        reportPath: report,
      }
    )
    const end = await until(ended)
    expect(end).toMatchObject({
      runtimeStatus: 'exited',
      endReason: null,
      endClass: 'ok',
      // The server refuses a detail without a reason; the end of the session
      // carries the text as its summary.
      endDetail: null,
    })
    const reports = delivered.filter((op) => op.kind === 'report')
    expect(reports).toHaveLength(1)
    expect(reports[0]).toMatchObject({
      key: 'report:daemon:worker-file:exe_1',
      body: {
        kind: 'handoff',
        status: 'final',
        result: 'partial',
        bodyMarkdown: 'Changed implementation; checks not run.',
      },
    })
    const terminal = delivered.find(
      (op) => op.kind === 'runtime-update' && op.body === end
    )
    expect(delivered.indexOf(reports[0]!)).toBeLessThan(
      delivered.indexOf(terminal!)
    )
    expect(
      await until(() => delivered.find((op) => op.kind === 'end-session'))
    ).toMatchObject({
      body: { outcome: 'handed_off' },
    })
    await engine.onDelivered(reports[0]!, { ok: true, reportId: 'report_1' })
    expect(engine.state.entries['exec:exe_1']?.reportId).toBe('report_1')
  })

  it('does not publish a stale file when the worker exits before writing a report', async () => {
    const { engine, outbox } = await createEngine()
    const report = join(cwd, 'old.md')
    await writeFile(report, 'private draft from a previous run')
    await utimes(report, 1, 1)
    await launch(engine, outbox, sh('exit 0'), { reportPath: report })
    expect(await until(ended)).toMatchObject({
      endReason: 'exited-without-report',
    })
    const reports = delivered.filter((op) => op.kind === 'report')
    expect(reports).toHaveLength(1)
    expect(reports[0]?.key).toMatch(/^report:daemon:recovery:/)
    expect(reports[0]?.body).toMatchObject({ status: 'partial', result: 'partial' })
    expect(
      await until(() => delivered.find((op) => op.kind === 'end-session'))
    ).toMatchObject({ body: { outcome: 'handed_off' } })
    expect(JSON.stringify(reports)).not.toContain(
      'private draft from a previous run'
    )
  })

  it('preserves a real crash while still filing the worker report', async () => {
    const { engine, outbox } = await createEngine()
    const report = join(cwd, 'partial.md')
    await launch(engine, outbox, sh(`echo progress > '${report}'; exit 1`), {
      reportPath: report,
    })
    expect(await until(ended)).toMatchObject({
      exitCode: 1,
      endReason: 'crashed',
    })
    expect(delivered.filter((op) => op.kind === 'report')).toMatchObject([
      {
        body: { kind: 'handoff', result: 'partial', bodyMarkdown: 'progress' },
      },
    ])
  })

  it('does not file a disk copy when the worker submitted its own report', async () => {
    const filed = {
      id: 'direct_report',
      kind: 'implementation',
      status: 'final',
      result: 'completed',
    } as ExecutionReport
    const { engine, outbox } = await createEngine({
      api: () => ({ ...api(), reports: async () => [filed] }),
    })
    const report = join(cwd, 'submitted.md')
    await launch(engine, outbox, sh(`echo progress > '${report}'`), {
      reportPath: report,
    })
    expect(await until(ended)).toMatchObject({ endReason: 'completed' })
    expect(delivered.filter((op) => op.kind === 'report')).toEqual([])
  })

  // Regression: PROJ-1574, a failed read of the reports counted as no report.
  it('waits for the reports of a worker that ended while they could not be read', async () => {
    const filed = {
      id: 'direct_report',
      kind: 'implementation',
      status: 'final',
      result: 'completed',
    } as ExecutionReport
    const reports = vi
      .fn<() => Promise<ExecutionReport[] | null>>()
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue([filed])
    const { engine, outbox } = await createEngine({
      api: () => ({ ...api(), reports }),
      timing: { ...TIMING, reportWaitMs: 5000, failedLaunchMs: 15_000 },
    })
    await launch(engine, outbox, sh('exit 1'))
    expect(await until(ended)).toMatchObject({
      runtimeStatus: 'exited',
      endReason: 'completed',
    })
  })

  it('leaves the end of a worker to Projects when its reports stay unreadable', async () => {
    const onStartupFailure = vi.fn(async () => true)
    const { engine, outbox } = await createEngine({
      api: () => ({ ...api(), reports: async () => null }),
      timing: { ...TIMING, failedLaunchMs: 15_000 },
      onStartupFailure,
    })
    const report = join(cwd, 'partial.md')
    await launch(
      engine,
      outbox,
      sh(`echo progress > '${report}'; echo "You've hit your usage limit"; exit 1`),
      { reportPath: report }
    )
    expect(await until(ended)).toMatchObject({
      runtimeStatus: 'exited',
      exitCode: 1,
      endReason: null,
      endDetail: null,
      terminationReason: expect.stringContaining('Its reports could not be read'),
    })
    await until(() =>
      engine.state.entries['exec:exe_1']?.phase === 'finalized' || undefined
    )
    expect(onStartupFailure).not.toHaveBeenCalled()
    expect(delivered.filter((op) => op.kind === 'end-session')).toEqual([])
    // A final one would replace the report that the worker may have filed.
    expect(delivered.filter((op) => op.kind === 'report')).toMatchObject([
      { body: { kind: 'handoff', status: 'partial', bodyMarkdown: 'progress' } },
    ])
  })

  it('is not sent at exit when no report was written', async () => {
    const { engine, outbox } = await createEngine()
    await launch(engine, outbox, sh('exit 0'), {
      reportPath: join(cwd, 'missing.md'),
    })
    const end = await until(ended)
    expect(end).not.toHaveProperty('reportReady')
    void outbox
  })
})

describe('reboot recovery', () => {
  const orphan = (spawnedAt: number): Entry => ({
    id: 'exec:exe_gone',
    managed: true,
    phase: 'running',
    // A pid and start time that match no live process.
    pid: 2_000_000_000,
    startTime: '1',
    executionId: 'exe_gone',
    parentExecutionId: 'exe_parent',
    briefId: null,
    nativeRef: null,
    cwd,
    registeredAt: spawnedAt,
    spawnedAt,
    baseline: null,
    launch: {
      command: ['claude'],
      maxRuntimeMs: null,
      after: [],
      minMemoryMb: 0,
      route: null,
      harness: null,
      model: null,
      account: null,
      reportPath: null,
    },
    deadlineAt: null,
    startupUnconfirmed: false,
    sharedTree: false,
    exit: null,
    recoveryReportId: null,
    reportReadyAt: null,
    runtimeStatus: 'running',
    endReason: null,
    reportId: null,
    seq: null,
    finalizedAt: null,
  })

  it('shows startup advisories without treating queued or launching workers as lost', async () => {
    const now = 180000
    const { engine } = await createEngine({ now: () => now })
    const active = orphan(1000)
    const unstarted = {
      ...active,
      phase: 'queued' as const,
      runtimeStatus: 'pending' as const,
      spawnedAt: null,
      pid: null,
    }
    expect(engine.summary(unstarted)).toMatchObject({
      phase: 'queued',
      startupNotice: {
        phase: 'queued',
        reasonCode: 'admission-not-confirmed',
        since: 1000,
      },
    })
    const launching = {
      ...active,
      runtimeStatus: 'starting' as const,
      spawnedAt: 1000,
    }
    expect(engine.summary(launching)).toMatchObject({
      phase: 'running',
      startupNotice: {
        phase: 'starting',
        since: 1000,
        reasonCode: 'observer-not-seen',
      },
    })
    expect(
      engine.summary({ ...launching, spawnedAt: now - 1000 }).startupNotice
    ).toBeUndefined()
    expect(engine.summary(active).startupNotice).toBeUndefined()
    expect(
      engine.summary({ ...launching, managed: false }).startupNotice
    ).toBeUndefined()
  })

  it('marks a binding whose process no longer matches as lost: machine restarted', async () => {
    const state = emptyState()
    state.entries['exec:exe_gone'] = orphan(1_000)
    const { engine, outbox } = await createEngine({ bootedAt: 5_000 }, state)
    await engine.start()
    await outbox.flush()
    expect(await until(ended)).toMatchObject({
      runtimeStatus: 'lost',
      endClass: 'crash',
      endReason: 'lost',
      endDetail: 'machine restarted',
    })
  })

  it('keeps the daemon-restart wording when the machine did not reboot', async () => {
    const state = emptyState()
    state.entries['exec:exe_gone'] = orphan(10_000)
    const { engine, outbox } = await createEngine({ bootedAt: 5_000 }, state)
    await engine.start()
    await outbox.flush()
    expect(await until(ended)).toMatchObject({
      runtimeStatus: 'lost',
      endDetail: 'process ended while the daemon was not running',
    })
  })

  it('keeps a worker that outlived the daemon, then marks it lost when it is killed from outside', async () => {
    const child = spawn('sleep', ['30'], { detached: true, stdio: 'ignore' })
    child.unref()
    const startTime = (await processStartTime(child.pid!))!
    const state = emptyState()
    state.entries['exec:exe_gone'] = {
      ...orphan(Date.now()),
      pid: child.pid!,
      startTime,
    }
    const { engine, outbox } = await createEngine(
      { oomKilled: async () => false },
      state
    )
    try {
      await engine.start()
      await pause(150)
      // The daemon restarted and found the worker still running: nothing ends.
      expect(ended()).toBeUndefined()
      process.kill(child.pid!, 'SIGKILL')
      await outbox.flush()
      expect(await until(ended)).toMatchObject({
        runtimeStatus: 'lost',
        endReason: 'lost',
      })
    } finally {
      try {
        process.kill(child.pid!, 'SIGKILL')
      } catch {
        /* Already gone. */
      }
    }
  })

  it('sweepNow ends a dead adopted process as lost and leaves a live one', async () => {
    const live = spawn('sleep', ['30'], { detached: true, stdio: 'ignore' })
    live.unref()
    const state = emptyState()
    state.entries['exec:exe_gone'] = {
      ...orphan(Date.now()),
      pid: live.pid!,
      startTime: (await processStartTime(live.pid!))!,
    }
    const { engine, outbox } = await createEngine(
      { oomKilled: async () => false },
      state
    )
    try {
      await engine.start()
      await engine.sweepNow()
      expect(ended()).toBeUndefined()
      process.kill(live.pid!, 'SIGKILL')
      await pause(50)
      await engine.sweepNow()
      await outbox.flush()
      expect(await until(ended)).toMatchObject({
        runtimeStatus: 'lost',
        endReason: 'lost',
      })
    } finally {
      try {
        process.kill(live.pid!, 'SIGKILL')
      } catch {
        /* Already gone. */
      }
    }
  })

  it('ends an old session without stopping the service that others use', async () => {
    const service = spawn('sleep', ['30'], { detached: true, stdio: 'ignore' })
    service.unref()
    const pid = service.pid!
    const startTime = (await processStartTime(pid))!
    const daemonApi = api()
    const readSession = daemonApi.session.bind(daemonApi)
    const hasEnded = () => delivered.some((op) => op.kind === 'end-session')
    daemonApi.session = async (id: string) => {
      const session = await readSession(id)
      return id === 'exe_old' && hasEnded()
        ? ({
            ...session!,
            endedAt: '2026-12-27T00:00:00.000Z',
            state: 'ended',
          } as AgentSessionStatus)
        : session
    }
    const { engine, outbox } = await createEngine({
      api: () => daemonApi,
      processTable: async () =>
        new Map([
          [
            pid,
            {
              pid,
              ppid: 1,
              name: 'claude',
              args: ['claude', 'remote-control'],
              rssBytes: 0,
              cpuSeconds: 0,
              startTime,
            },
          ],
        ]) as never,
    })
    const register = (executionId: string) =>
      engine.register({
        pid,
        startTime,
        nativeRef: `claude-code:${executionId}`,
        cwd,
        executionId,
      })
    try {
      await engine.start()
      await register('exe_old')
      await register('exe_new')
      expect(engine.processes()[0]?.executionId).toBe('exe_old')

      expect(await engine.cancel('exe_old')).toBe(true)
      await outbox.flush()
      expect(delivered.at(-1)).toMatchObject({
        kind: 'end-session',
        body: { outcome: 'cancelled' },
      })
      expect(await processStartTime(pid)).toBe(startTime)

      await register('exe_new')
      expect(engine.processes()[0]?.executionId).toBe('exe_new')
    } finally {
      process.kill(pid, 'SIGKILL')
    }
  })

  it('does not send API updates when a sweep finds no changes', async () => {
    const daemonApi = api()
    const session = vi.spyOn(daemonApi, 'session')
    const reports = vi.spyOn(daemonApi, 'reports')
    const { engine, outbox } = await createEngine({ api: () => daemonApi })
    await engine.start()
    await outbox.flush()
    delivered.length = 0
    session.mockClear()
    reports.mockClear()
    await engine.sweepNow()
    await outbox.flush()
    expect(delivered).toEqual([])
    expect(session).not.toHaveBeenCalled()
    expect(reports).not.toHaveBeenCalled()
  })

  it('binds T3-hosted observed processes with provider t3 and resolves missing threadRef by cwd', async () => {
    const sessions: Record<string, unknown> = {}
    const resolveT3Thread = async (dir: string) =>
      dir === cwd ? 'thread_from_cwd' : null
    const { engine, outbox } = await createEngine({
      resolveT3Thread,
      api: () =>
        ({
          async session(id: string) {
            return sessions[id] ?? null
          },
          async reports() {
            return []
          },
          async briefScope() {
            return { scopePaths: [], forbiddenPaths: [] }
          },
        }) as unknown as DaemonApi,
    })

    const startTime = (await processStartTime(process.pid)) ?? '1'
    await engine.register({
      pid: process.pid,
      startTime,
      nativeRef: 'claude-code:t3_obs',
      cwd,
      executionId: 'agex_t3_obs',
      t3Thread: true,
    })
    expect(engine.threadOf(process.pid, startTime)).toBe('thread_from_cwd')
    await outbox.flush()
    expect(delivered.find((op) => op.kind === 'bind')?.body).toMatchObject({
      provider: 't3',
      authority: 'observed',
      pid: process.pid,
      machineId: 'machine_test',
      threadRef: 'thread_from_cwd',
    })

    // Upgrades an already-bound observed entry via runtime-update when threadRef arrives later.
    sessions.agex_t3_upgrade = {
      processStatus: 'running',
      processAuthority: 'observed',
      runtime: { provider: '876-daemon', authority: 'observed', pid: 4321 },
      endedAt: null,
      state: 'active',
    }
    await engine.register({
      pid: process.pid + 1,
      startTime: '999',
      nativeRef: 'codex-cli:u',
      cwd: '/other',
      executionId: 'agex_t3_upgrade',
    })
    await engine.register({
      pid: process.pid + 1,
      startTime: '999',
      nativeRef: 'codex-cli:u',
      cwd: '/other',
      t3Thread: true,
      threadRef: 'thread_late',
    })
    await outbox.flush()
    expect(
      delivered.find((op) => op.key === 'ru:agex_t3_upgrade:t3-attach')?.body
    ).toMatchObject({
      provider: 't3',
      machineId: 'machine_test',
      pid: process.pid + 1,
      threadRef: 'thread_late',
    })
  })

  it('skips terminal exit delivery when an external T3 session owns the delegation', async () => {
    const state = emptyState()
    state.entries['pid:2000000001:1'] = {
      id: 'pid:2000000001:1',
      managed: false,
      phase: 'running',
      pid: 2_000_000_001,
      startTime: '1',
      executionId: 'agex_ext_t3',
      parentExecutionId: null,
      briefId: null,
      nativeRef: 'claude-code:ext',
      t3Thread: true,
      threadRef: 'thread_ext',
      cwd,
      registeredAt: 1000,
      spawnedAt: null,
      baseline: null,
      launch: null,
      deadlineAt: null,
      startupUnconfirmed: false,
      sharedTree: false,
      exit: null,
      recoveryReportId: null,
      reportReadyAt: null,
      runtimeStatus: null,
      endReason: null,
      reportId: null,
      seq: null,
      finalizedAt: null,
    }
    const { engine, outbox } = await createEngine(
      {
        api: () =>
          ({
            async session() {
              return {
                children: [],
                currentTask: null,
                note: null,
                lastActivityAt: null,
                processStatus: 'running',
                processAuthority: 'external',
                runtime: {
                  provider: 't3',
                  authority: 'external',
                  threadRef: 'thread_ext',
                },
                endedAt: null,
                state: 'active',
              } as unknown as AgentSessionStatus
            },
            async reports() {
              return []
            },
            async briefScope() {
              return { scopePaths: [], forbiddenPaths: [] }
            },
          }) as unknown as DaemonApi,
      },
      state
    )
    await engine.start()
    await pause(200)
    await outbox.flush()
    expect(delivered.filter((op) => op.executionId === 'agex_ext_t3')).toEqual(
      []
    )
  })
})

describe('Engine stream tap', () => {
  it('includes a redacted early harness error in recovery without ordinary output', async () => {
    const { engine, outbox } = await createEngine({
      tap: {
        registerObserver: vi.fn(async () => ({ id: 'rtobs_error' })),
        revokeObserverCredential: vi.fn(async () => {}),
        observerTokens: new ObserverTokens(),
        pollMs: 10,
      },
    })
    const events = [
      JSON.stringify({ type: 'thread.started', thread_id: 'thread_error' }),
      JSON.stringify({
        type: 'item.completed',
        item: { type: 'agent_message', text: 'private worker output' },
      }),
      JSON.stringify({
        type: 'turn.failed',
        error: { message: 'gateway failed: Bearer abcdefghijklmnop' },
      }),
    ]
    await launch(
      engine,
      outbox,
      [
        process.execPath,
        '-e',
        `process.stdout.write(${JSON.stringify(events.join('\n') + '\n')}); process.exit(1)`,
      ],
      {
        harness: 'codex',
        tap: {
          harness: 'codex',
          harnessVersion: '1.0',
          organizationId: 'org_1',
          projectId: 'prj_1',
          level: 'tool-metadata',
        },
      }
    )
    await until(() => engine.state.entries['exec:exe_1']?.phase === 'finalized')
    await outbox.flush()
    const report = delivered.find((op) => op.kind === 'report')?.body as {
      title: string
      bodyMarkdown: string
    }
    expect(report.title).toContain('gateway failed: Bearer [redacted]')
    expect(report.bodyMarkdown).not.toContain('abcdefghijklmnop')
    expect(report.bodyMarkdown).not.toContain('private worker output')
  })

  it('taps two Claude fixture lines into runtime-events, revokes minted credential, and stops runner on exit', async () => {
    const fixturePath = join(
      import.meta.dirname,
      'taps/__fixtures__/claude-stream.jsonl'
    )
    const fixtureLines = (await readFile(fixturePath, 'utf8'))
      .trim()
      .split('\n')
      .slice(0, 2)
    const sessionId = '11111111-1111-4111-8111-111111111111'

    const tokens = new ObserverTokens()
    const registerObserver = vi.fn(async () => ({ id: 'rtobs_1' }))
    const revokeObserverCredential = vi.fn(async () => {})
    const mintObserverCredential = vi.fn(async () => ({
      data: {
        id: 'rtcred_1',
        token: 'pjrt_secret_1',
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
      },
      error: null,
    }))
    const ingestedBatches: Array<{ token: string; events: unknown[] }> = []
    const ingestRuntimeEvents = vi.fn(
      async (token: string, events: unknown[]) => {
        ingestedBatches.push({ token, events })
        return { data: { accepted: events.length, rejected: 0 }, error: null }
      }
    )

    const http = {
      session: async () => ({ data: null, error: null }),
      reports: async () => ({ data: { data: [] }, error: null }),
      brief: async () => ({ data: null, error: null }),
      get: async () => ({ data: null, error: null }),
      post: async () => ({ data: {}, error: null }),
    } as unknown as DaemonHttpApi
    const realApi = createDaemonApi(http, null, {
      launch: {
        mintObserverCredential,
        ingestRuntimeEvents,
      } as never,
      tokens,
    })

    const paths = daemonPaths(home)
    await mkdir(paths.runs, { recursive: true })
    const journal = new Journal(paths)
    const persistedOps: QueuedOp[] = []
    const outbox = new Outbox(
      paths.outbox,
      async (op) => {
        persistedOps.push(structuredClone(op))
        return await realApi.deliver(op)
      },
      {
        now: Date.now,
        warn: () => {},
        onError: () => {},
        onDelivered: () => {},
      }
    )

    const engine = new Engine({
      homeDir: home,
      paths,
      machineId: 'machine_test',
      state: emptyState(),
      journal,
      outbox,
      api: () => realApi,
      log: () => {},
      timing: TIMING,
      readMeminfo: async () => 'MemAvailable: 8388608 kB',
      readPressure: async () => 'some avg10=0.00',
      tap: {
        registerObserver,
        revokeObserverCredential,
        observerTokens: tokens,
        pollMs: 10,
      },
    })
    engines.push(engine)

    const script = [
      `const lines = ${JSON.stringify(fixtureLines)};`,
      `process.stdout.write(lines[0] + '\\n');`,
      `process.stdout.write(lines[1] + '\\n');`,
      `setTimeout(() => process.exit(0), 60);`,
    ].join(' ')

    await engine.launch({
      executionId: 'exe_1',
      command: [process.execPath, '-e', script],
      env: {},
      cwd,
      harness: 'claude',
      tap: {
        harness: 'claude',
        harnessVersion: '2.1.325',
        organizationId: 'org_1',
        projectId: 'prj_1',
        level: 'tool-metadata',
        nativeSessionId: sessionId,
      },
    })
    await engine.start()

    await until(() => engine.state.entries['exec:exe_1']?.phase === 'finalized')
    await outbox.flush()

    expect(registerObserver).toHaveBeenCalledTimes(1)
    expect(registerObserver).toHaveBeenCalledWith({
      executionId: 'exe_1',
      adapterInstanceId: 'exe_1',
      externalSessionId: sessionId,
      harnessKey: 'claude',
      harnessVersion: '2.1.325',
      projectId: 'prj_1',
    })

    const runtimeOps = persistedOps.filter((op) => op.kind === 'runtime-events')
    expect(runtimeOps.length).toBeGreaterThan(0)
    const persistedEvents = runtimeOps.flatMap(
      (op) => (op.body as { events: Array<Record<string, unknown>> }).events
    )
    expect(persistedEvents.map((ev) => ev.kind)).toEqual(
      expect.arrayContaining([
        'turn.started',
        'model.completed',
        'session.ended',
      ])
    )
    const endedEvent = persistedEvents.find((ev) => ev.kind === 'session.ended')
    expect(endedEvent?.safeAttributes).toMatchObject({ endClass: 'ok' })
    for (const ev of persistedEvents) {
      expect(ev.credentialId).toBe('')
    }

    expect(revokeObserverCredential).toHaveBeenCalledWith('rtcred_1')
    expect(tokens.get('rtobs_1')).toBeUndefined()

    const countBefore = ingestedBatches.length
    await writeFile(join(paths.runs, 'exe_1.log'), `${fixtureLines[1]}\n`, {
      flag: 'a',
    })
    await pause(50)
    await outbox.flush()
    expect(ingestedBatches.length).toBe(countBefore)
  })

  it('computes quota endClass via endClassOf when a tapped child hits quota', async () => {
    const fixturePath = join(
      import.meta.dirname,
      'taps/__fixtures__/claude-stream.jsonl'
    )
    const initLine = (await readFile(fixturePath, 'utf8'))
      .trim()
      .split('\n')[0]!
    const tokens = new ObserverTokens()
    const registerObserver = vi.fn(async () => ({ id: 'rtobs_quota' }))
    const revokeObserverCredential = vi.fn(async () => {})
    const { engine, outbox } = await createEngine({
      tap: {
        registerObserver,
        revokeObserverCredential,
        observerTokens: tokens,
        pollMs: 10,
      },
    })

    const quotaLine = JSON.stringify({
      type: 'result',
      subtype: 'error_during_execution',
      is_error: true,
      result: "You've hit your limit",
      session_id: '11111111-1111-4111-8111-111111111111',
    })
    const script = [
      `process.stdout.write(${JSON.stringify(initLine)} + '\\n');`,
      `process.stdout.write(${JSON.stringify(quotaLine)} + '\\n');`,
      `setTimeout(() => process.exit(1), 50);`,
    ].join(' ')

    await launch(engine, outbox, [process.execPath, '-e', script], {
      harness: 'claude',
      tap: {
        harness: 'claude',
        harnessVersion: '2.1.325',
        organizationId: 'org_1',
        projectId: 'prj_1',
        level: 'tool-metadata',
        nativeSessionId: '11111111-1111-4111-8111-111111111111',
      },
    })

    await until(() => engine.state.entries['exec:exe_1']?.phase === 'finalized')
    await outbox.flush()

    const runtimeEvents = delivered
      .filter((op) => op.kind === 'runtime-events')
      .flatMap(
        (op) => (op.body as { events: Array<Record<string, unknown>> }).events
      )
    const endedEvent = runtimeEvents.find((ev) => ev.kind === 'session.ended')
    expect(endedEvent?.safeAttributes).toMatchObject({ endClass: 'quota' })
  })

  it('taps agy fixture lines without pre-supplied nativeSessionId, learns conversation_id, and delivers runtime-events', async () => {
    const fixturePath = join(
      import.meta.dirname,
      'taps/__fixtures__/agy-stream.jsonl'
    )
    const lines = (await readFile(fixturePath, 'utf8'))
      .trimEnd()
      .split('\n')
      .slice(0, 11)
    const tokens = new ObserverTokens()
    const registerObserver = vi.fn(async () => ({ id: 'rtobs_agy' }))
    const revokeObserverCredential = vi.fn(async () => {})
    const { engine, outbox } = await createEngine({
      tap: {
        registerObserver,
        revokeObserverCredential,
        observerTokens: tokens,
        pollMs: 10,
      },
    })

    const script = `process.stdout.write(${JSON.stringify(lines.join('\n') + '\n')}); setTimeout(() => process.exit(0), 50)`

    await launch(engine, outbox, [process.execPath, '-e', script], {
      harness: 'agy',
      tap: {
        harness: 'agy',
        harnessVersion: '1.5.9',
        organizationId: 'org_1',
        projectId: 'prj_1',
        level: 'tool-metadata',
      },
    })

    await until(() => engine.state.entries['exec:exe_1']?.phase === 'finalized')
    await outbox.flush()

    expect(registerObserver).toHaveBeenCalledTimes(1)
    expect(registerObserver).toHaveBeenCalledWith({
      executionId: 'exe_1',
      adapterInstanceId: 'exe_1',
      externalSessionId: '6442bc07-7845-4f48-9f03-6e56f943962a',
      harnessKey: 'agy',
      harnessVersion: '1.5.9',
      projectId: 'prj_1',
    })

    const runtimeEvents = delivered
      .filter((op) => op.kind === 'runtime-events')
      .flatMap(
        (op) => (op.body as { events: Array<Record<string, unknown>> }).events
      )
    expect(runtimeEvents.map((ev) => ev.kind)).toEqual(
      expect.arrayContaining([
        'session.started',
        'turn.started',
        'model.completed',
        'tool.started',
        'tool.completed',
        'turn.completed',
        'session.ended',
      ])
    )
    for (const ev of runtimeEvents) {
      expect(ev.credentialId).toBe('')
    }
    const endedEvent = runtimeEvents.find((ev) => ev.kind === 'session.ended')
    expect(endedEvent?.safeAttributes).toMatchObject({ endClass: 'ok' })
  })

  it('does not record a model in cache on session init when the run fails with model rejection', async () => {
    const tokens = new ObserverTokens()
    const registerObserver = vi.fn(async () => ({ id: 'rtobs_rej' }))
    const revokeObserverCredential = vi.fn(async () => {})
    const { engine, outbox } = await createEngine({
      tap: {
        registerObserver,
        revokeObserverCredential,
        observerTokens: tokens,
        pollMs: 10,
      },
    })

    const initLine = JSON.stringify({
      type: 'system',
      subtype: 'init',
      session_id: '22222222-2222-4222-8222-222222222222',
      model: 'claude-bogus-99',
    })
    const syntheticLine = JSON.stringify({
      type: 'assistant',
      session_id: '22222222-2222-4222-8222-222222222222',
      message: {
        id: 'msg_synth_err',
        model: '<synthetic>',
        usage: { input_tokens: 0, output_tokens: 0 },
        content: [{ type: 'text', text: 'model error' }],
      },
    })
    const rejectLine = JSON.stringify({
      type: 'result',
      subtype: 'success',
      is_error: true,
      result:
        "There's an issue with the selected model (claude-bogus-99). It may not exist or you may not have access to it.",
      session_id: '22222222-2222-4222-8222-222222222222',
    })
    const script = [
      `process.stdout.write(${JSON.stringify(initLine)} + '\\n');`,
      `process.stdout.write(${JSON.stringify(syntheticLine)} + '\\n');`,
      `process.stdout.write(${JSON.stringify(rejectLine)} + '\\n');`,
      `setTimeout(() => process.exit(1), 50);`,
    ].join(' ')

    await launch(engine, outbox, [process.execPath, '-e', script], {
      harness: 'claude',
      model: 'claude-bogus-99',
      tap: {
        harness: 'claude',
        harnessVersion: '2.1.330',
        organizationId: 'org_1',
        projectId: 'prj_1',
        level: 'tool-metadata',
        nativeSessionId: '22222222-2222-4222-8222-222222222222',
      },
    })

    await until(() => engine.state.entries['exec:exe_1']?.phase === 'finalized')
    await outbox.flush()

    expect(registerObserver).toHaveBeenCalledTimes(1)
    const cacheDir = join(home, '.876', 'cache')
    const files = await readdir(cacheDir).catch(() => [])
    expect(files).toEqual([])
  })

  it('records models after a successful model turn under the install HOME key without leaking to other agy HOME installs', async () => {
    const agyHome1 = join(home, 'agy-home-1')
    const agyHome2 = join(home, 'agy-home-2')
    await mkdir(agyHome1, { recursive: true })
    await mkdir(agyHome2, { recursive: true })

    const tokens = new ObserverTokens()
    const registerObserver = vi.fn(async () => ({ id: 'rtobs_agy_acct' }))
    const revokeObserverCredential = vi.fn(async () => {})
    const { engine, outbox } = await createEngine({
      tap: {
        registerObserver,
        revokeObserverCredential,
        observerTokens: tokens,
        pollMs: 10,
      },
    })

    const agyTurnLines = [
      JSON.stringify({
        event: 'init',
        conversation_id: '33333333-3333-4333-8333-333333333333',
        model: 'gemini-profile1-only-high',
      }),
      JSON.stringify({
        event: 'step_update',
        conversation_id: '33333333-3333-4333-8333-333333333333',
        step_update: {
          step_index: 1,
          step_type: 'agent_response',
          model: 'gemini-profile1-only-high',
          usage: { input_tokens: 100, output_tokens: 25 },
        },
      }),
      JSON.stringify({
        event: 'result',
        conversation_id: '33333333-3333-4333-8333-333333333333',
        result: { status: 'success' },
      }),
    ]
    const script = `process.stdout.write(${JSON.stringify(agyTurnLines.join('\n') + '\n')}); setTimeout(() => process.exit(0), 50)`

    await engine.launch(
      {
        executionId: 'exe_agy_1',
        parentExecutionId: 'exe_parent',
        command: [process.execPath, '-e', script],
        env: { HOME: agyHome1 },
        cwd,
        harness: 'agy',
        model: 'gemini-profile1-only-high',
        usageAccount: 'agy',
        account: join(agyHome1, '.gemini'),
        tap: {
          harness: 'agy',
          harnessVersion: '1.5.9',
          organizationId: 'org_1',
          projectId: 'prj_1',
          level: 'tool-metadata',
        },
      },
      {
        installEnv: { HOME: agyHome1 },
        harnessVersion: '1.5.9',
      }
    )
    await engine.start()

    await until(
      () => engine.state.entries['exec:exe_agy_1']?.phase === 'finalized'
    )
    await outbox.flush()

    const cacheDir = join(home, '.876', 'cache')
    const expectedKey = resolveModelCacheAccountKey('agy', undefined, home, {
      HOME: agyHome1,
    })
    const files = await readdir(cacheDir)
    expect(files).toEqual([`models-agy-${expectedKey}.json`])

    const host = {
      homeDir: home,
      pathDirs: ['/usr/bin'],
      platform: 'linux' as const,
      pathSeparator: ':',
    }
    const probeHome1 = vi.fn(async () => ['gemini-4-argon-high'])
    const checkHome1 = await validateHarnessModel({
      harness: 'agy',
      model: 'gemini-profile1-only-high',
      host,
      installEnv: { HOME: agyHome1 },
      harnessVersion: '1.5.9',
      listModels: probeHome1,
    })
    expect(checkHome1).toEqual({
      ok: true,
      resolvedModel: 'gemini-profile1-only-high',
    })
    expect(probeHome1).not.toHaveBeenCalled()

    const probeHome2 = vi.fn(async () => ['gemini-4-argon-high'])
    const checkHome2 = await validateHarnessModel({
      harness: 'agy',
      model: 'gemini-profile1-only-high',
      host,
      installEnv: { HOME: agyHome2 },
      harnessVersion: '1.5.9',
      listModels: probeHome2,
    })
    expect(checkHome2.ok).toBe(true)
    if (checkHome2.ok) {
      expect(checkHome2.warning).toContain('gemini-profile1-only-high')
    }
    expect(probeHome2).toHaveBeenCalledTimes(1)

    const probeDefault = vi.fn(async () => ['gemini-4-argon-high'])
    const checkDefault = await validateHarnessModel({
      harness: 'agy',
      model: 'gemini-profile1-only-high',
      host,
      harnessVersion: '1.5.9',
      listModels: probeDefault,
    })
    expect(checkDefault.ok).toBe(true)
    if (checkDefault.ok) {
      expect(checkDefault.warning).toContain('gemini-profile1-only-high')
    }
    expect(probeDefault).toHaveBeenCalledTimes(1)
  })
})

describe('Engine issue-closure cancellation, lost-execution recovery, and waiter abort', () => {
  it('never stops a connected worker because its Issue closed', async () => {
    expect(
      serverCancellationReason({
        state: 'ended',
        endedAt: '2026-11-24T04:00:00Z',
        processStatus: 'running',
        outcome: 'completed',
        endReason: null,
      } as unknown as AgentSessionStatus)
    ).toBeNull()
    expect(
      serverCancellationReason({
        state: 'ended',
        endedAt: '2026-11-24T04:00:00Z',
        processStatus: 'running',
        outcome: 'cancelled',
        endReason: { reason: 'auto-ended', detail: 'Issue closed' },
      } as unknown as AgentSessionStatus)
    ).toBeNull()

    let closed = false
    const { engine, outbox } = await createEngine({
      timing: { ...TIMING, startupPollMs: 25, sessionPollMs: 25 },
      api: () => ({
        async session(id: string) {
          if (id !== 'exe_issue_closed') return null
          return (closed
            ? {
                id,
                parentId: null,
                state: 'ended',
                endedAt: '2026-11-24T04:00:00Z',
                processStatus: 'running',
                outcome: 'cancelled',
                endReason: { reason: 'auto-ended', detail: 'Issue closed' },
                children: [],
              }
            : {
                id,
                parentId: null,
                state: 'active',
                endedAt: null,
                processStatus: 'connected',
                outcome: null,
                endReason: null,
                children: [],
              }) as unknown as AgentSessionStatus
        },
        async reports() {
          return []
        },
        async briefScope() {
          return null
        },
        async deliver(op) {
          delivered.push(op)
          return { ok: true }
        },
      }),
    })
    await engine.start()
    await engine.launch({
      executionId: 'exe_issue_closed',
      command: [process.execPath, '-e', 'setInterval(() => {}, 1000)'],
      env: {},
      cwd,
    })

    // Let watchStartup observe connected status, then simulate Issue closure on the server.
    await pause(80)
    closed = true

    await pause(200)
    expect(engine.state.entries['exec:exe_issue_closed']?.phase).not.toBe(
      'finalized'
    )
    await engine.cancel('exe_issue_closed', 'test finished')
  })

  it('recovers dead PID registry entries and dead server-live bindings on this machine as lost with end-session', async () => {
    // 1. Seed a dead PID registry entry unknown to the journal (both process & daemon died).
    const pidDir = join(home, '.876', 'pids')
    await mkdir(pidDir, { recursive: true })
    await writeFile(
      join(pidDir, '999999.json'),
      JSON.stringify({
        pid: 999999,
        startTime: '12345',
        nativeRef: 'claude-code:dead-session',
        cwd,
        executionId: 'exe_dead_pid',
      })
    )

    const { engine, outbox } = await createEngine({
      api: () => ({
        async session(id: string) {
          // Return null for exe_dead_pid to also verify end-session is queued even if API read fails transiently.
          if (id === 'exe_dead_pid') return null
          return {
            id,
            parentId: null,
            state: 'active',
            endedAt: null,
            processStatus: 'running',
            outcome: null,
            endReason: null,
            children: [],
          } as unknown as AgentSessionStatus
        },
        async openSessionsOnMachine() {
          return [
            {
              id: 'exe_orphaned_server',
              parentId: 'exe_parent',
              briefId: null,
              nativeRef: null,
              provider: 'local',
              authority: 'observed',
              status: 'running',
              pid: 999998,
              pidStartTime: '67890',
              startedAt: '2026-11-24T01:00:00Z',
              heartbeatAt: null,
              updatedAt: '2026-11-24T01:00:00Z',
            },
          ]
        },
        async reports() {
          return []
        },
        async briefScope() {
          return null
        },
        async deliver(op) {
          delivered.push(op)
          return { ok: true }
        },
      }),
    })
    await engine.start()

    await until(
      () =>
        engine.state.entries['pid:999999:12345']?.phase === 'finalized' &&
        engine.state.entries['lost:exe_orphaned_server']?.phase === 'finalized'
    )
    await outbox.flush()

    const deadPidEnd = delivered.find(
      (op) => op.kind === 'end-session' && op.executionId === 'exe_dead_pid'
    )
    expect(deadPidEnd).toBeDefined()
    const deadPidUpdate = delivered.find(
      (op) => op.kind === 'runtime-update' && op.executionId === 'exe_dead_pid'
    )
    expect(deadPidUpdate?.body).toMatchObject({ runtimeStatus: 'lost' })

    const orphanEnd = delivered.find(
      (op) =>
        op.kind === 'end-session' && op.executionId === 'exe_orphaned_server'
    )
    expect(orphanEnd).toBeDefined()
    const orphanUpdate = delivered.find(
      (op) =>
        op.kind === 'runtime-update' && op.executionId === 'exe_orphaned_server'
    )
    expect(orphanUpdate?.body).toMatchObject({ runtimeStatus: 'lost' })
  })

  it('does not advance consumed cursor when a nextEvent waiter aborts before an event arrives', async () => {
    const { engine } = await createEngine()
    await engine.start()

    const controller = new AbortController()
    const abortedWait = engine.nextEvent(
      { parentExecutionId: 'exe_parent', timeoutMs: 5000 },
      controller.signal
    )
    controller.abort()
    expect(await abortedWait).toBeNull()

    await engine.launch({
      executionId: 'exe_after_abort',
      parentExecutionId: 'exe_parent',
      command: [process.execPath, '-e', 'process.exit(0)'],
      env: {},
      cwd,
    })

    const received = await engine.nextEvent({
      parentExecutionId: 'exe_parent',
      timeoutMs: 5000,
    })
    expect(received?.executionId).toBe('exe_after_abort')
  })
})

describe('PROJ-180: Execution ends only when its process and descendants exit', () => {
  it('does not end a running managed Execution when a short-lived child registers via watch.register under the same executionId', async () => {
    const { engine, outbox } = await createEngine()
    await launch(engine, outbox, sh('sleep 30'), {
      harness: 'agy',
      model: 'gemini-4-neon-xhigh',
      briefId: 'impbrf_180',
    })
    await outbox.flush()

    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 80)'], {
      stdio: 'ignore',
    })
    const childPid = child.pid!
    const childStart = (await processStartTime(childPid))!
    await engine.register({
      pid: childPid,
      startTime: childStart,
      executionId: 'exe_1',
      briefId: 'impbrf_180',
      nativeRef: 'claude-code:probe-sub',
      cwd,
    })
    await new Promise((resolve) => child.once('exit', resolve))
    await pause(TIMING.pollMs * 6 + TIMING.reportWaitMs)
    await outbox.flush()

    expect(engine.state.entries['exec:exe_1']?.phase).toBe('running')
    expect(ended()).toBeUndefined()
    expect(delivered.filter((op) => op.kind === 'report')).toEqual([])
    expect(delivered.filter((op) => op.kind === 'end-session')).toEqual([])

    await stop(engine)
  })

  it('does not let a second daemon finalize a projects-managed Execution owned by another process', async () => {
    const worker = spawn('sleep', ['30'], { stdio: 'ignore' })
    const workerPid = worker.pid!
    try {
      const { engine, outbox } = await createEngine({
        machineId: 'machine_agy2_home',
        api: () =>
          ({
            async session() {
              return {
                children: [],
                currentTask: null,
                note: null,
                lastActivityAt: null,
                processStatus: 'connected',
                processAuthority: 'projects',
                runtime: {
                  provider: '876-daemon',
                  authority: 'projects',
                  machineId: 'machine_main',
                  pid: workerPid,
                },
                endedAt: null,
                state: 'active',
              } as unknown as AgentSessionStatus
            },
            async reports() {
              return []
            },
            async briefScope() {
              return { scopePaths: [], forbiddenPaths: [] }
            },
          }) as unknown as DaemonApi,
      })
      await engine.start()

      const sub = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60)'], {
        stdio: 'ignore',
      })
      const subPid = sub.pid!
      const subStart = (await processStartTime(subPid))!
      await engine.register({
        pid: subPid,
        startTime: subStart,
        executionId: 'exe_agy2',
        briefId: 'impbrf_180',
        nativeRef: 'claude-code:probe-agy2',
        cwd,
      })
      await new Promise((resolve) => sub.once('exit', resolve))
      await pause(TIMING.pollMs * 6 + TIMING.reportWaitMs)
      await outbox.flush()

      expect(ended()).toBeUndefined()
      expect(delivered.filter((op) => op.kind === 'report')).toEqual([])
      expect(delivered.filter((op) => op.kind === 'end-session')).toEqual([])
    } finally {
      worker.kill('SIGKILL')
    }
  })

  it('passes PROJECTS_DAEMON_DIR to managed workers whose install overrides HOME', async () => {
    const { engine, outbox } = await createEngine()
    const profileHome = join(home, 'agy2-home')
    await mkdir(profileHome, { recursive: true })
    const outFile = join(cwd, 'daemon-dir.txt')
    await launch(
      engine,
      outbox,
      [
        process.execPath,
        '-e',
        `require('node:fs').writeFileSync(${JSON.stringify(outFile)}, process.env.PROJECTS_DAEMON_DIR ?? '')`,
      ],
      {
        harness: 'agy',
        env: { HOME: profileHome },
      }
    )
    await until(ended)
    expect(await readFile(outFile, 'utf8')).toBe(daemonPaths(home).dir)
  })

  it('lets a resumed process register for an Execution whose managed launch has finalized', async () => {
    const { engine, outbox } = await createEngine()
    await launch(engine, outbox, sh('exit 0'))
    await until(() => engine.state.entries['exec:exe_1']?.phase === 'finalized')

    const resumed = spawn(
      process.execPath,
      ['-e', 'setTimeout(() => {}, 5000)'],
      {
        stdio: 'ignore',
      }
    )
    try {
      const startTime = (await processStartTime(resumed.pid!))!
      await engine.register({
        pid: resumed.pid!,
        startTime,
        executionId: 'exe_1',
        briefId: 'impbrf_180',
        nativeRef: 'claude-code:resumed',
        cwd,
      })
      expect(
        engine.state.entries[`pid:${resumed.pid}:${startTime}`]?.phase
      ).toBe('running')
    } finally {
      resumed.kill('SIGKILL')
      await stop(engine)
    }
  })

  it('sends a cancelled leader one SIGTERM, not one from the group and one from the member scan', async () => {
    const { engine, outbox } = await createEngine()
    const countFile = join(cwd, 'term-count.txt')
    const script = `trap 'echo t >> ${countFile}; sleep 0.3; exit 0' TERM; while :; do sleep 0.05; done`
    await launch(engine, outbox, sh(script))
    await pause(200)
    await engine.cancel('exe_1', 'test')
    await until(() => ended())
    const terms = existsSync(countFile)
      ? readFileSync(countFile, 'utf8').trim().split('\n').length
      : 0
    expect(terms).toBe(1)
    await stop(engine)
  })

  it('keeps tracking an Execution until a descendant in its process group exits', async () => {
    const { engine, outbox } = await createEngine()
    const readyFile = join(cwd, 'descendant-ready.txt')
    const releaseFile = join(cwd, 'descendant-release.txt')
    const doneFile = join(cwd, 'descendant-done.txt')
    const childCode = [
      `const fs = require('node:fs');`,
      `fs.writeFileSync(${JSON.stringify(readyFile)}, String(process.pid));`,
      `const start = Date.now();`,
      `const t = setInterval(() => {`,
      `  if (fs.existsSync(${JSON.stringify(releaseFile)}) || Date.now() - start > 10000) {`,
      `    clearInterval(t);`,
      `    fs.writeFileSync(${JSON.stringify(doneFile)}, 'ok');`,
      `    process.exit(0);`,
      `  }`,
      `}, 20);`,
    ].join(' ')
    const leaderCode = `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(childCode)}], { stdio: 'ignore' }); process.exit(0)`
    await launch(engine, outbox, [process.execPath, '-e', leaderCode])
    const leaderPid = engine.state.entries['exec:exe_1']!.pid!
    const leaderStart = engine.state.entries['exec:exe_1']!.startTime
    const childPid = Number(
      await until(() =>
        existsSync(readyFile)
          ? readFileSync(readyFile, 'utf8').trim() || undefined
          : undefined
      )
    )
    try {
      // Wait until the leader has exited and multiple polls have run while the child is still alive.
      const deadline = Date.now() + 4000
      while (
        (await isProcessAlive(leaderPid, leaderStart)) &&
        Date.now() < deadline
      ) {
        await pause(20)
      }
      expect(await isProcessAlive(leaderPid, leaderStart)).toBe(false)
      await pause(TIMING.pollMs * 4)
      await outbox.flush()
      expect(engine.state.entries['exec:exe_1']?.phase).toBe('running')
      expect(ended()).toBeUndefined()

      await writeFile(releaseFile, 'go')
      const end = await until(ended, 5000)
      expect(end).toMatchObject({ endClass: 'ok', exitCode: 0 })
      expect(await readFile(doneFile, 'utf8')).toBe('ok')
    } finally {
      try {
        process.kill(childPid, 'SIGKILL')
      } catch {
        /* Already exited. */
      }
    }
  })

  it.runIf(process.platform === 'linux')(
    'keeps tracking when a descendant moves into a new session with PROJECTS_EXECUTION_ID and the leader exits',
    async () => {
      const { engine, outbox } = await createEngine()
      const readyFile = join(cwd, 'detached-ready.txt')
      const releaseFile = join(cwd, 'detached-release.txt')
      const doneFile = join(cwd, 'detached-done.txt')
      const childCode = [
        `const fs = require('node:fs');`,
        `fs.writeFileSync(${JSON.stringify(readyFile)}, String(process.pid));`,
        `const start = Date.now();`,
        `const t = setInterval(() => {`,
        `  if (fs.existsSync(${JSON.stringify(releaseFile)}) || Date.now() - start > 10000) {`,
        `    clearInterval(t);`,
        `    fs.writeFileSync(${JSON.stringify(doneFile)}, 'detached-ok');`,
        `    process.exit(0);`,
        `  }`,
        `}, 20);`,
      ].join(' ')
      const leaderCode = `const c = require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(childCode)}], { detached: true, stdio: 'ignore' }); c.unref(); process.exit(0)`
      await launch(engine, outbox, [process.execPath, '-e', leaderCode], {
        env: { PROJECTS_EXECUTION_ID: 'exe_1' },
      })
      const leaderPid = engine.state.entries['exec:exe_1']!.pid!
      const leaderStart = engine.state.entries['exec:exe_1']!.startTime
      const childPid = Number(
        await until(() =>
          existsSync(readyFile)
            ? readFileSync(readyFile, 'utf8').trim() || undefined
            : undefined
        )
      )
      try {
        const deadline = Date.now() + 4000
        while (
          (await isProcessAlive(leaderPid, leaderStart)) &&
          Date.now() < deadline
        ) {
          await pause(20)
        }
        expect(await isProcessAlive(leaderPid, leaderStart)).toBe(false)
        await pause(TIMING.pollMs * 4)
        await outbox.flush()
        expect(engine.state.entries['exec:exe_1']?.phase).toBe('running')
        expect(ended()).toBeUndefined()

        await writeFile(releaseFile, 'go')
        const end = await until(ended, 5000)
        expect(end).toMatchObject({ endClass: 'ok', exitCode: 0 })
        expect(await readFile(doneFile, 'utf8')).toBe('detached-ok')
      } finally {
        try {
          process.kill(childPid, 'SIGKILL')
        } catch {
          /* Already exited. */
        }
      }
    }
  )

  it('stops surviving descendants on cancel before marking the Execution cancelled', async () => {
    const { engine, outbox } = await createEngine()
    const pidFile = join(cwd, 'stubborn-child.pid')
    // Child traps SIGTERM and runs in its own process group (detached) while leader exits on SIGTERM.
    const childCode = `process.on('SIGTERM', () => {}); require('node:fs').writeFileSync(${JSON.stringify(pidFile)}, String(process.pid)); setInterval(() => {}, 1000)`
    const leaderCode = `const c = require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(childCode)}], { detached: true, stdio: 'ignore' }); c.unref(); process.on('SIGTERM', () => process.exit(0)); setInterval(() => {}, 1000)`
    await launch(engine, outbox, [process.execPath, '-e', leaderCode], {
      env: { PROJECTS_EXECUTION_ID: 'exe_1' },
    })

    const childPidText = await until(() => {
      try {
        return readFileSync(pidFile, 'utf8').trim() || undefined
      } catch {
        return undefined
      }
    })
    const childPid = Number(childPidText)
    const childStart = (await processStartTime(childPid))!
    expect(await isProcessAlive(childPid, childStart)).toBe(true)

    try {
      await engine.cancel('exe_1', 'stop stubborn tree')
      // Leader exits immediately on SIGTERM, but child ignores SIGTERM until killGraceMs (200ms).
      await pause(60)
      await outbox.flush()
      expect(engine.state.entries['exec:exe_1']?.phase).toBe('running')
      expect(ended()).toBeUndefined()

      const end = await until(ended, 5000)
      expect(end).toMatchObject({
        runtimeStatus: 'cancelled',
        endReason: 'canceled',
      })
      expect(await isProcessAlive(childPid, childStart)).toBe(false)
    } finally {
      try {
        process.kill(childPid, 'SIGKILL')
      } catch {
        /* Already stopped by the daemon. */
      }
    }
  })

  it('never kills a managed worker over an 876 Projects auth/refusal message in its startup log', async () => {
    const { engine, outbox } = await createEngine()
    const doneFile = join(cwd, 'completed-after-876-refusal.txt')
    const script = [
      `console.error('876-projects MCP error: HTTP 401 Unauthorized (projects/unauthorized): delegated token invalid');`,
      `setTimeout(() => { require('node:fs').writeFileSync(${JSON.stringify(doneFile)}, 'finished'); process.exit(0); }, 250);`,
    ].join(' ')
    await launch(engine, outbox, [process.execPath, '-e', script], {
      harness: 'claude',
      model: 'sonnet',
    })
    const end = await until(ended, 5000)
    expect(existsSync(doneFile)).toBe(true)
    expect(end).toMatchObject({
      runtimeStatus: 'exited',
      endClass: 'ok',
      exitCode: 0,
    })
  })

  it('reports a refused observer as unobserved and a clean exit with no work', async () => {
    const unobservedApi = (): DaemonApi =>
      ({
        async session() {
          return {
            children: [],
            currentTask: null,
            note: null,
            lastActivityAt: null,
            processStatus: 'starting',
            endedAt: null,
            state: 'active',
          } as unknown as AgentSessionStatus
        },
        async reports() {
          return []
        },
        async briefScope() {
          return { scopePaths: [], forbiddenPaths: [] }
        },
      }) as unknown as DaemonApi

    const registerObserver = vi.fn(async () => null)
    const { engine, outbox } = await createEngine({
      api: unobservedApi,
      tap: {
        pollMs: 25,
        registerObserver,
        handleHook: async () => {},
      },
    })
    const releaseFile = join(cwd, 'release-unobserved.txt')
    const workerCode = [
      `const fs = require('node:fs');`,
      `console.log(JSON.stringify({ type: 'system', subtype: 'init', session_id: 'sid-refused-1' }));`,
      `const t = setInterval(() => { if (fs.existsSync(${JSON.stringify(releaseFile)})) { clearInterval(t); process.exit(0); } }, 20);`,
    ].join(' ')

    await launch(engine, outbox, [process.execPath, '-e', workerCode], {
      harness: 'claude',
      model: 'sonnet',
      tap: {
        harness: 'claude',
        harnessVersion: null,
        organizationId: 'org_1',
        projectId: 'prj_1',
        level: 'lifecycle',
        nativeSessionId: 'sid-refused-1',
      },
    })

    try {
      await until(() => {
        const summary = engine
          .processes()
          .find((p) => p.executionId === 'exe_1') as
          (ReturnType<Engine['summary']> & { unobserved?: boolean }) | undefined
        return summary?.unobserved ? summary : undefined
      }, 40_000)

      await outbox.flush()
      const summary = engine
        .processes()
        .find((p) => p.executionId === 'exe_1') as ReturnType<
        Engine['summary']
      > & {
        unobserved?: boolean
      }
      expect(summary).toMatchObject({
        phase: 'running',
        runtimeStatus: 'running',
        unobserved: true,
      })
      expect(
        runtimeUpdates().some(
          (u) =>
            u.runtimeStatus === 'running' &&
            (u.metadata as Record<string, unknown> | undefined)?.unobserved ===
              true
        )
      ).toBe(true)
      expect(ended()).toBeUndefined()

      await writeFile(releaseFile, 'exit')
      const end = await until(ended, 5000)
      expect(end).toMatchObject({
        runtimeStatus: 'exited',
        endClass: 'crash',
        endReason: 'no-work',
        exitCode: 0,
      })
    } finally {
      await writeFile(releaseFile, 'exit').catch(() => {})
    }
  }, 60_000)

  it('stops leftover descendants after the grace period with SIGTERM, preserves leader exit status, and notes stopped processes', async () => {
    const logs: string[] = []
    const { engine, outbox } = await createEngine({
      log: (msg) => logs.push(msg),
      timing: {
        ...TIMING,
        leftoverGraceMs: 180,
      },
    })
    const readyFile = join(cwd, 'leftover-ready.txt')
    const childCode = `require('node:fs').writeFileSync(${JSON.stringify(readyFile)}, String(process.pid)); setInterval(() => {}, 1000)`
    const leaderCode = `require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(childCode)}], { stdio: 'ignore' }); process.exit(0)`

    await launch(engine, outbox, [process.execPath, '-e', leaderCode])
    const leaderPid = engine.state.entries['exec:exe_1']!.pid!
    const leaderStart = engine.state.entries['exec:exe_1']!.startTime
    const childPid = Number(
      await until(() =>
        existsSync(readyFile)
          ? readFileSync(readyFile, 'utf8').trim() || undefined
          : undefined
      )
    )
    const childStart = (await processStartTime(childPid))!

    try {
      const leaderDeadline = Date.now() + 4000
      while (
        (await isProcessAlive(leaderPid, leaderStart)) &&
        Date.now() < leaderDeadline
      ) {
        await pause(20)
      }
      expect(await isProcessAlive(leaderPid, leaderStart)).toBe(false)

      // Still inside grace period: worker remains running and child is not yet stopped.
      await pause(60)
      expect(engine.state.entries['exec:exe_1']?.phase).toBe('running')
      expect(await isProcessAlive(childPid, childStart)).toBe(true)
      expect(ended()).toBeUndefined()

      // After grace period expires: daemon stops the leftover child and ends with leader's exit status (0).
      const end = await until(ended, 5000)
      expect(await isProcessAlive(childPid, childStart)).toBe(false)
      expect(end).toMatchObject({
        runtimeStatus: 'exited',
        endClass: 'ok',
        exitCode: 0,
      })
      const meta = end.metadata as
        | { leftoverProcessesStopped?: Array<{ pid: number; name: string }> }
        | undefined
      expect(meta?.leftoverProcessesStopped).toEqual(
        expect.arrayContaining([expect.objectContaining({ pid: childPid })])
      )
      expect(String(end.endNotice ?? '')).toContain(String(childPid))
      expect(String(end.endNotice ?? '')).toMatch(/left running/i)

      const recoveryOp = delivered.find((op) => op.kind === 'report')
      const recoveryBody = (recoveryOp?.body as { bodyMarkdown?: string })
        ?.bodyMarkdown
      expect(recoveryBody ?? '').toContain(String(childPid))
      expect(recoveryBody ?? '').toMatch(/left running/i)
      expect(logs.join('\n')).toContain(String(childPid))
    } finally {
      try {
        process.kill(childPid, 'SIGKILL')
      } catch {
        /* Already stopped by daemon. */
      }
    }
  }, 15_000)

  it.runIf(process.platform === 'linux')(
    'escalates leftover detached descendants to SIGKILL after killGraceMs and preserves non-zero leader exit status',
    async () => {
      const { engine, outbox } = await createEngine({
        timing: {
          ...TIMING,
          leftoverGraceMs: 120,
          killGraceMs: 150,
        },
      })
      const readyFile = join(cwd, 'stubborn-leftover.pid')
      const childCode = `process.on('SIGTERM', () => {}); require('node:fs').writeFileSync(${JSON.stringify(readyFile)}, String(process.pid)); setInterval(() => {}, 1000)`
      const leaderCode = `const c = require('node:child_process').spawn(process.execPath, ['-e', ${JSON.stringify(childCode)}], { detached: true, stdio: 'ignore' }); c.unref(); process.exit(2)`

      await launch(engine, outbox, [process.execPath, '-e', leaderCode], {
        env: { PROJECTS_EXECUTION_ID: 'exe_1' },
      })
      const childPid = Number(
        await until(() =>
          existsSync(readyFile)
            ? readFileSync(readyFile, 'utf8').trim() || undefined
            : undefined
        )
      )
      const childStart = (await processStartTime(childPid))!

      try {
        const end = await until(ended, 6000)
        expect(await isProcessAlive(childPid, childStart)).toBe(false)
        expect(end).toMatchObject({
          runtimeStatus: 'exited',
          endClass: 'crash',
          exitCode: 2,
        })
        const meta = end.metadata as
          | { leftoverProcessesStopped?: Array<{ pid: number; name: string }> }
          | undefined
        expect(meta?.leftoverProcessesStopped).toEqual(
          expect.arrayContaining([expect.objectContaining({ pid: childPid })])
        )
      } finally {
        try {
          process.kill(childPid, 'SIGKILL')
        } catch {
          /* Already stopped by daemon. */
        }
      }
    },
    15_000
  )

  it('normalizes managed worker observer registration payloads and skips invalid session ids', async () => {
    const registerObserver = vi.fn(async () => ({ id: 'rtobs_sanitized' }))
    const { engine, outbox } = await createEngine({
      tap: {
        registerObserver,
        handleHook: async () => {},
        pollMs: 10,
      },
    })
    const initLine = JSON.stringify({
      type: 'system',
      subtype: 'init',
      session_id: '  sid-clean-1  ',
    })
    const script = `process.stdout.write(${JSON.stringify(initLine)} + '\\n'); setTimeout(() => process.exit(0), 50)`

    await launch(engine, outbox, [process.execPath, '-e', script], {
      harness: 'claude',
      tap: {
        harness: 'claude',
        harnessVersion: `  ${'2'.repeat(120)}  `,
        organizationId: 'org_1',
        projectId: null,
        level: 'lifecycle',
        nativeSessionId: '  sid-clean-1  ',
      },
    })

    await until(() => engine.state.entries['exec:exe_1']?.phase === 'finalized')
    await outbox.flush()

    expect(registerObserver).toHaveBeenCalledTimes(1)
    expect(registerObserver).toHaveBeenCalledWith({
      executionId: 'exe_1',
      adapterInstanceId: 'exe_1',
      externalSessionId: 'sid-clean-1',
      harnessKey: 'claude',
      harnessVersion: '2'.repeat(100),
    })

    // Overlong nativeSessionId (>300 chars) must not send an invalid-request registration.
    registerObserver.mockClear()
    const badSid = 'x'.repeat(301)
    const badLine = JSON.stringify({
      type: 'system',
      subtype: 'init',
      session_id: badSid,
    })
    const badScript = `process.stdout.write(${JSON.stringify(badLine)} + '\\n'); setTimeout(() => process.exit(0), 50)`
    await launch(engine, outbox, [process.execPath, '-e', badScript], {
      executionId: 'exe_2',
      harness: 'claude',
      tap: {
        harness: 'claude',
        harnessVersion: null,
        organizationId: 'org_1',
        projectId: '   ',
        level: 'lifecycle',
        nativeSessionId: badSid,
      },
    })
    await until(() => engine.state.entries['exec:exe_2']?.phase === 'finalized')
    expect(registerObserver).not.toHaveBeenCalled()
  })
})

describe('PROJ-217: recovery report delivery matching', () => {
  it('matches the recovery key with or without any quota attempt suffix', () => {
    const id = 'exec-1'
    expect(isRecoveryReportKey(`report:daemon:recovery:${id}`, id)).toBe(true)
    expect(
      isRecoveryReportKey(`report:daemon:recovery:${id}:quota:1`, id)
    ).toBe(true)
    expect(
      isRecoveryReportKey(`report:daemon:recovery:${id}:quota:7`, id)
    ).toBe(true)
    expect(
      isRecoveryReportKey(`report:daemon:recovery:other:quota:1`, id)
    ).toBe(false)
    expect(isRecoveryReportKey(`report:daemon:recovery:${id}2`, id)).toBe(false)
  })
})

describe('PROJ-244: stalled worker and mid-run quota detection', () => {
  it('stops and finalizes a connected worker that emits a quota error after the 90s startup window', async () => {
    let clockOffset = 0
    const { engine, outbox } = await createEngine({
      now: () => Date.now() + clockOffset,
      timing: {
        ...TIMING,
        pollMs: 20,
        startupPollMs: 10,
      },
    })

    const quotaLine = JSON.stringify({
      type: 'error',
      message: "You've hit your usage limit. Try again in 2 hours.",
    })
    const script = [
      `console.log(JSON.stringify({ type: 'thread.started', thread_id: 'th_mid' }));`,
      `setTimeout(() => console.log(${JSON.stringify(quotaLine)}), 80);`,
      `setInterval(() => {}, 1000);`,
    ].join(' ')

    const waiter = engine.nextEvent({
      executionId: 'exe_mid_quota',
      timeoutMs: 5000,
    })
    await launch(engine, outbox, [process.execPath, '-e', script], {
      executionId: 'exe_mid_quota',
      harness: 'codex',
      model: 'gpt-6.2-sol',
      accountRef: 'acct_codex_1',
    })

    // Advance daemon clock past the 90s startup window once the worker is connected.
    await until(
      () => engine.state.entries['exec:exe_mid_quota']?.phase === 'running'
    )
    clockOffset = 120_000

    const event = await waiter
    await outbox.flush()

    expect(event).toMatchObject({
      executionId: 'exe_mid_quota',
      runtimeStatus: 'exited',
      endReason: 'usage-limit',
      waitReason: 'quota-exhausted',
    })
    const finalUpdate = ended()
    expect(finalUpdate).toMatchObject({
      runtimeStatus: 'exited',
      endReason: 'usage-limit',
      endClass: 'quota',
    })
  })

  it('stops a silently stalled connected worker when its account quota is exhausted in the ledger', async () => {
    let clockOffset = 0
    let exhausted = false
    const { engine, outbox } = await createEngine({
      now: () => Date.now() + clockOffset,
      timing: {
        ...TIMING,
        pollMs: 20,
        quotaPollMs: 20,
      },
      checkAccountQuota: async (scope) => {
        const nowSec = Math.floor((Date.now() + clockOffset) / 1000)
        return exhausted && scope.accountRef === 'acct_agy3'
          ? {
              exhausted: true,
              observedAt: nowSec,
              resetsAt: nowSec + 3600,
              detail: 'Account quota exhausted for agy/gemini.',
              bucket: 'gemini',
            }
          : { exhausted: false }
      },
    })

    const waiter = engine.nextEvent({
      executionId: 'exe_acct_quota',
      timeoutMs: 5000,
    })
    await launch(
      engine,
      outbox,
      [process.execPath, '-e', 'setInterval(() => {}, 1000)'],
      {
        executionId: 'exe_acct_quota',
        harness: 'agy',
        model: 'gemini-4-neon',
        accountRef: 'acct_agy3',
      }
    )

    await until(
      () => engine.state.entries['exec:exe_acct_quota']?.phase === 'running'
    )
    clockOffset = 120_000
    exhausted = true

    const event = await waiter
    await outbox.flush()

    expect(event).toMatchObject({
      executionId: 'exe_acct_quota',
      runtimeStatus: 'exited',
      endReason: 'usage-limit',
      waitReason: 'quota-exhausted',
    })
    expect(ended()).toMatchObject({
      runtimeStatus: 'exited',
      endReason: 'usage-limit',
      endClass: 'quota',
    })
  })

  it('stops a running worker when a quota route suspension hits its account+bucket, sparing other accounts', async () => {
    const { engine } = await createEngine({
      timing: { ...TIMING, pollMs: 20 },
    })

    const victimWaiter = engine.nextEvent({
      executionId: 'exe_victim',
      timeoutMs: 5000,
    })
    await engine.launch({
      executionId: 'exe_victim',
      parentExecutionId: 'exe_parent',
      command: [process.execPath, '-e', 'setInterval(() => {}, 1000)'],
      env: {},
      cwd,
      harness: 'agy',
      model: 'gemini-4-neon',
      accountRef: 'acct_agy3',
    })
    await engine.launch({
      executionId: 'exe_other',
      parentExecutionId: 'exe_parent',
      command: [process.execPath, '-e', 'setInterval(() => {}, 1000)'],
      env: {},
      cwd,
      harness: 'agy',
      model: 'gemini-4-neon',
      accountRef: 'acct_agy2',
    })
    await engine.start()

    await until(
      () =>
        engine.state.entries['exec:exe_victim']?.phase === 'running' &&
        engine.state.entries['exec:exe_other']?.phase === 'running'
    )

    engine.recordRouteEvent({
      scopeKey: 'agy|acct_agy3|*|gemini',
      status: 'suspended',
      reason: 'quota',
      resetAt: Math.floor(Date.now() / 1000) + 3600,
    })

    const event = await victimWaiter
    expect(event).toMatchObject({
      executionId: 'exe_victim',
      endReason: 'usage-limit',
      waitReason: 'quota-exhausted',
    })
    expect(engine.state.entries['exec:exe_other']?.phase).toBe('running')
    await engine.cancel('exe_other', 'cleanup')
  })

  it('stops a connected worker when the API says it waits for quota', async () => {
    let waitingQuota = false
    const { engine, outbox } = await createEngine({
      timing: { ...TIMING, pollMs: 20, sessionPollMs: 20, startupPollMs: 10 },
      api: () =>
        ({
          async session() {
            return {
              id: 'exe_api_quota',
              children: [],
              currentTask: null,
              note: null,
              lastActivityAt: null,
              processStatus: 'connected',
              endedAt: null,
              state: 'active',
              quotaWait: waitingQuota
                ? {
                    since: new Date().toISOString(),
                    detail: 'Quota reached on server projection',
                  }
                : null,
            } as unknown as AgentSessionStatus
          },
          async reports() {
            return []
          },
          async briefScope() {
            return { scopePaths: [], forbiddenPaths: [] }
          },
        }) as unknown as DaemonApi,
    })

    const waiter = engine.nextEvent({
      executionId: 'exe_api_quota',
      timeoutMs: 5000,
    })
    await launch(
      engine,
      outbox,
      [process.execPath, '-e', 'setInterval(() => {}, 1000)'],
      {
        executionId: 'exe_api_quota',
        harness: 'agy',
        model: 'gemini-4-neon',
        accountRef: 'acct_agy3',
      }
    )

    await until(
      () => engine.state.entries['exec:exe_api_quota']?.phase === 'running'
    )
    waitingQuota = true

    const event = await waiter
    expect(event).toMatchObject({
      executionId: 'exe_api_quota',
      runtimeStatus: 'exited',
      endReason: 'usage-limit',
      waitReason: 'quota-exhausted',
    })
  })

  it('catches account quota exhaustion even when local log activity happened after the quota observation', async () => {
    let clockOffset = 0
    let exhaustedAt: number | null = null
    const { engine, outbox } = await createEngine({
      now: () => Date.now() + clockOffset,
      timing: {
        ...TIMING,
        pollMs: 20,
        quotaPollMs: 20,
      },
      checkAccountQuota: async (scope) => {
        if (exhaustedAt === null || scope.accountRef !== 'acct_agy3') {
          return { exhausted: false }
        }
        return exhaustedAt >= scope.sinceSec
          ? {
              exhausted: true,
              observedAt: exhaustedAt,
              resetsAt: exhaustedAt + 3600,
              detail: 'Account quota exhausted for agy/gemini.',
              bucket: 'gemini',
            }
          : { exhausted: false }
      },
    })

    const waiter = engine.nextEvent({
      executionId: 'exe_tool_then_stall',
      timeoutMs: 5000,
    })
    await launch(
      engine,
      outbox,
      [
        process.execPath,
        '-e',
        'setTimeout(() => console.log("local tool done"), 60); setInterval(() => {}, 1000);',
      ],
      {
        executionId: 'exe_tool_then_stall',
        harness: 'agy',
        model: 'gemini-4-neon',
        accountRef: 'acct_agy3',
      }
    )

    await until(
      () =>
        engine.state.entries['exec:exe_tool_then_stall']?.phase === 'running'
    )
    const spawnedSec = Math.floor(
      (engine.state.entries['exec:exe_tool_then_stall']!.spawnedAt ??
        Date.now()) / 1000
    )
    // Advance clock so the local log line lands at spawnedSec + 10, while quota
    // exhaustion was observed earlier at spawnedSec + 2.
    clockOffset = 10_000
    await pause(120)
    exhaustedAt = spawnedSec + 2

    const event = await waiter
    expect(event).toMatchObject({
      executionId: 'exe_tool_then_stall',
      runtimeStatus: 'exited',
      endReason: 'usage-limit',
      waitReason: 'quota-exhausted',
    })
  })

  it('reconciles a server-connected managed session on this machine whose PID is gone as lost / process-gone', async () => {
    const { engine, outbox } = await createEngine({
      api: () =>
        ({
          async session() {
            return null
          },
          async reports() {
            return []
          },
          async briefScope() {
            return null
          },
          async openSessionsOnMachine() {
            return [
              {
                id: 'exe_connected_dead_pid',
                parentId: 'exe_parent',
                briefId: null,
                nativeRef: null,
                provider: '876-daemon',
                authority: 'projects',
                status: 'connected',
                pid: 999_998,
                pidStartTime: '12345',
                startedAt: new Date(Date.now() - 120_000).toISOString(),
                heartbeatAt: null,
                updatedAt: null,
              },
            ]
          },
        }) as unknown as DaemonApi,
    })

    const waiter = engine.nextEvent({
      executionId: 'exe_connected_dead_pid',
      timeoutMs: 5000,
    })
    await engine.start()

    const event = await waiter
    await outbox.flush()
    expect(event).toMatchObject({
      executionId: 'exe_connected_dead_pid',
      runtimeStatus: 'lost',
      endReason: 'lost',
      waitReason: 'process-gone',
    })
    expect(ended()).toMatchObject({
      runtimeStatus: 'lost',
      endReason: 'lost',
    })
  })

  it('checks open sessions on this machine at start and then every ten minutes', async () => {
    let clock = Date.now()
    const calls: Array<[string, string]> = []
    const { engine } = await createEngine({
      now: () => clock,
      api: () =>
        ({
          async openSessionsOnMachine(machineId: string, credential: string) {
            calls.push([machineId, credential])
            return []
          },
          async liveSessions() {
            throw new Error('the orphan check must not list live sessions')
          },
        }) as unknown as DaemonApi,
    })
    const scan = () => (engine as unknown as { scan(): Promise<void> }).scan()
    await engine.start()
    expect(calls).toEqual([['machine_test', 'cred_test']])
    clock += 9 * 60_000
    await scan()
    expect(calls).toHaveLength(1)
    clock += 60_000
    await scan()
    expect(calls).toHaveLength(2)
    engine.stop()
  })

  it('adopts live observed sessions with PID bindings during orphan reconciliation and reconciles child sessions on this machine', async () => {
    const selfStart = await processStartTime(process.pid)
    const { engine, outbox } = await createEngine({
      api: () => ({
        async session(id: string) {
          if (id === 'exe_live_orch') {
            return {
              id,
              parentId: null,
              state: 'active',
              endedAt: null,
              processStatus: 'running',
              processAuthority: 'observed',
              outcome: null,
              endReason: null,
              nativeRef: 'claude-code:live-orch',
              runtime: {
                provider: 'local',
                authority: 'observed',
                machineId: 'machine_test',
                pid: process.pid,
                pidStartTime: selfStart,
              },
              children: [],
            } as unknown as AgentSessionStatus
          }
          return {
            id,
            parentId: 'exe_live_orch',
            state: 'active',
            endedAt: null,
            processStatus: 'running',
            processAuthority: 'observed',
            outcome: null,
            endReason: null,
            children: [],
          } as unknown as AgentSessionStatus
        },
        async openSessionsOnMachine() {
          const base = {
            parentId: null,
            briefId: null,
            authority: 'observed',
            status: 'running',
            startedAt: '2026-11-24T01:00:00Z',
            heartbeatAt: null,
            updatedAt: null,
          }
          return [
            {
              ...base,
              id: 'exe_live_orch',
              nativeRef: 'claude-code:live-orch',
              provider: 'local',
              pid: process.pid,
              pidStartTime: selfStart,
            },
            {
              ...base,
              id: 'exe_dead_nested_child',
              parentId: 'exe_live_orch',
              nativeRef: null,
              provider: 'local',
              pid: 999997,
              pidStartTime: '11111',
            },
          ]
        },
        async reports() {
          return []
        },
        async briefScope() {
          return null
        },
        async deliver(op) {
          delivered.push(op)
          return { ok: true }
        },
      }),
    })
    await engine.start()
    await outbox.flush()

    const adopted = engine.state.entries[`pid:${process.pid}:${selfStart}`]
    expect(adopted).toMatchObject({
      phase: 'running',
      executionId: 'exe_live_orch',
      pid: process.pid,
      startTime: selfStart,
    })
    expect(engine.executionOf(process.pid, selfStart!)).toBe('exe_live_orch')
    expect(
      delivered.some(
        (op) =>
          op.executionId === 'exe_live_orch' &&
          op.kind === 'runtime-update' &&
          (op.body as Record<string, unknown>).provider === '876-daemon' &&
          (op.body as Record<string, unknown>).pidStartTime === selfStart &&
          (op.body as Record<string, unknown>).heartbeat === true
      )
    ).toBe(true)
    await until(
      () =>
        engine.state.entries['lost:exe_dead_nested_child']?.phase ===
        'finalized'
    )
    engine.stop()
  })

  it('reads a session started by hand from its own tool folder, and the last requests of each execution', async () => {
    const child = spawn('sleep', ['30'])
    const pid = child.pid!
    const startTime = (await processStartTime(pid))!
    const configDir = join(home, 'work-claude')
    const folder = join(configDir, 'projects', 'repo')
    await mkdir(folder, { recursive: true })
    const request = (id: string) =>
      `${JSON.stringify({
        requestId: id,
        timestamp: '2026-12-02T13:46:14Z',
        message: {
          id: `msg_${id}`,
          model: 'claude-opus-5-5',
          usage: { input_tokens: 10, output_tokens: 5 },
        },
      })}\n`
    await writeFile(join(folder, 'one.jsonl'), request('first'))
    await writeFile(join(folder, 'two.jsonl'), request('second'))

    const endedIds = new Set<string>()
    const { engine, outbox } = await createEngine({
      api: () =>
        ({
          ...api(),
          session: async (id: string) => ({
            id,
            projectId: 'prj_1',
            identity: { model: { value: null } },
            children: [],
            processStatus: null,
            state: endedIds.has(id) ? 'ended' : 'active',
            endedAt: endedIds.has(id) ? '2026-12-02T14:00:00Z' : null,
          }),
          usageTrackingEnabled: async () => true,
        }) as unknown as DaemonApi,
    })
    const watch = (name: string) =>
      engine.register({
        pid,
        startTime,
        nativeRef: `claude-code:${name}`,
        cwd,
        configDir,
        executionId: `exe_${name}`,
      })
    const lastRead = (name: string) =>
      delivered
        .filter((op) => op.kind === 'usage' && op.executionId === `exe_${name}`)
        .map((op) => op.body as RecordUsageInput)
        .find((body) => body.final)
    await engine.start()
    await watch('one')
    // The person starts a new conversation in the same process.
    endedIds.add('exe_one')
    await watch('two')
    const first = await until(() => lastRead('one'))
    expect(first.observations.map((row) => row.requestKey)).toEqual([
      'claude:first',
    ])

    child.kill('SIGKILL')
    const second = await until(() => lastRead('two'))
    expect(second.observations.map((row) => row.requestKey)).toEqual([
      'claude:second',
    ])
    // The folder is only for this machine.
    expect(JSON.stringify(delivered)).not.toContain(configDir)
    await outbox.flush()
  })

  it('replaces an ended root execution on the same PID and cross-checks ~/.876/sessions in scan()', async () => {
    const selfStart = await processStartTime(process.pid)
    await mkdir(join(home, '.876', 'pids'), { recursive: true })
    await mkdir(join(home, '.876', 'sessions'), { recursive: true })
    await writeFile(
      join(home, '.876', 'pids', `${process.pid}.json`),
      JSON.stringify({
        pid: process.pid,
        startTime: selfStart,
        harness: 'claude-code',
        nativeSessionId: 'native-scan-1',
        nativeRef: 'claude-code:native-scan-1',
        executionId: null,
        cwd,
        registeredAt: Date.now(),
      })
    )
    await writeFile(
      join(home, '.876', 'sessions', 'native-scan-1.json'),
      JSON.stringify({
        harness: 'claude-code',
        sessionId: 'exe_from_state',
      })
    )
    let firstEnded = false
    const { engine, outbox } = await createEngine({
      api: () => ({
        async session(id: string) {
          if (id === 'exe_from_state') {
            return {
              id,
              parentId: null,
              state: firstEnded ? 'ended' : 'active',
              endedAt: firstEnded ? '2026-12-01T22:30:00Z' : null,
              processStatus: null,
              outcome: firstEnded ? 'cancelled' : null,
              endReason: null,
              children: [],
            } as unknown as AgentSessionStatus
          }
          return {
            id,
            parentId: null,
            state: 'active',
            endedAt: null,
            processStatus: null,
            outcome: null,
            endReason: null,
            children: [],
          } as unknown as AgentSessionStatus
        },
        async reports() {
          return []
        },
        async briefScope() {
          return null
        },
        async deliver(op) {
          delivered.push(op)
          return { ok: true }
        },
      }),
    })
    await engine.start()
    await outbox.flush()

    expect(engine.executionOf(process.pid, selfStart!)).toBe('exe_from_state')
    expect(
      delivered.some(
        (op) =>
          op.executionId === 'exe_from_state' &&
          op.kind === 'bind' &&
          (op.body as Record<string, unknown>).pidStartTime === selfStart
      )
    ).toBe(true)

    // Once the old session ends on the server, registering a replacement root
    // session on the same PID switches heartbeats and observation to it.
    firstEnded = true
    await engine.register({
      pid: process.pid,
      startTime: selfStart!,
      nativeRef: 'claude-code:native-scan-1',
      cwd,
      executionId: 'exe_replacement',
    })
    await outbox.flush()
    expect(engine.executionOf(process.pid, selfStart!)).toBe('exe_replacement')
    expect(
      delivered.some(
        (op) =>
          op.executionId === 'exe_replacement' &&
          op.kind === 'bind' &&
          (op.body as Record<string, unknown>).pidStartTime === selfStart
      )
    ).toBe(true)
    engine.stop()
  })
})

describe('a session moved to the top level', () => {
  it('stops being listed as a child of the session it left', async () => {
    const session = vi.fn(async (id: string) =>
      id === 'agex_old'
        ? ({ id, children: [] } as never)
        : ({ id, parentId: null } as never)
    )
    const { engine } = await createEngine({
      api: () => ({ ...api(), session }),
    })
    try {
      await engine.register({
        pid: process.pid,
        startTime: (await processStartTime(process.pid))!,
        nativeRef: 'claude-code:moved',
        cwd: home,
        executionId: 'agex_moved',
        parentExecutionId: 'agex_old',
      })

      expect(
        await engine.childrenOf({ parentExecutionId: 'agex_old' })
      ).toEqual([])
      expect(engine.processes()[0]!.parentExecutionId).toBeNull()
    } finally {
      engine.stop()
    }
  })
})

describe('a running worker moved on the server', () => {
  it.each([
    ['under another session', 'agex_new'],
    ['to the top level', null],
  ])('takes over the parent when it is moved %s', async (_case, parentId) => {
    let stored: string | null = 'exe_parent'
    const session = vi.fn(
      async (id: string) =>
        ({ id, parentId: stored, state: 'active', endedAt: null }) as never
    )
    const { engine, outbox } = await createEngine({
      timing: { ...TIMING, startupPollMs: 20, sessionPollMs: 20 },
      api: () => ({ ...api(), session }),
    })
    await launch(engine, outbox, sh('sleep 30'))
    expect(engine.processes()[0]!.parentExecutionId).toBe('exe_parent')

    stored = parentId
    await vi.waitFor(() =>
      expect(engine.processes()[0]!.parentExecutionId).toBe(parentId)
    )
    await engine.cancel('exe_1')
  })
})
