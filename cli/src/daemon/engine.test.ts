import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { AgentSession } from '@876/projects'
import { daemonPaths } from '@876/projects/agent-daemon'
import { processStartTime } from '@876/projects/agent-lineage'

import type { DaemonApi } from './api.js'
import { Engine, type EngineOptions } from './engine.js'
import { Journal } from './journal.js'
import type { ProcessTable } from './observer.js'
import { Outbox, type QueuedOp } from './outbox.js'
import { emptyState, type Entry } from './state.js'

const TIMING = {
  pollMs: 20,
  scanMs: 60_000,
  heartbeatMs: 60_000,
  admissionMs: 60_000,
  startupWindowMs: 60_000,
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
      } as unknown as AgentSession
    },
    async reports() {
      return []
    },
    async briefScope() {
      return { scopePaths: [], forbiddenPaths: [] }
    },
  }) as unknown as DaemonApi

async function createEngine(
  extra: Partial<EngineOptions> = {},
  state = emptyState()
) {
  const paths = daemonPaths(home)
  await mkdir(paths.runs, { recursive: true })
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
    api,
    log: () => {},
    timing: TIMING,
    readMeminfo: async () => 'MemAvailable: 8388608 kB',
    ...extra,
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
async function stop(engine: Engine) {
  await engine.cancel('exe_1')
  await until(ended)
  await pause(50)
}

const sh = (script: string) => ['sh', '-c', script]

describe('supervised launches', () => {
  it('records pid, start time, machine, account and model on the binding at start', async () => {
    const { engine, outbox } = await createEngine()
    await launch(engine, outbox, sh('sleep 30'), {
      harness: 'claude',
      model: 'claude-sonnet-5-5',
      account: '~/.claude-account2',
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

  it('classifies a failing exit as error', async () => {
    const { engine, outbox } = await createEngine()
    await launch(engine, outbox, sh('echo boom; exit 3'))
    expect(await until(ended)).toMatchObject({
      endClass: 'error',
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

  it('classifies a kernel-attributed kill as oom, asking about that pid', async () => {
    const asked: number[] = []
    const { engine, outbox } = await createEngine({
      oomKilled: async (pid) => {
        asked.push(pid)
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
    expect(asked).toEqual([pid])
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
      endDetail: 'usage limit reached. Resets in 2h',
    })
    const expected = Math.floor(Date.now() / 1000) + 7200
    expect(Math.abs((end.quotaResetAt as number) - expected)).toBeLessThan(30)
  })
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
      profile: null,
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

  it('marks a binding whose process no longer matches as lost: machine restarted', async () => {
    const state = emptyState()
    state.entries['exec:exe_gone'] = orphan(1_000)
    const { engine, outbox } = await createEngine({ bootedAt: 5_000 }, state)
    await engine.start()
    await outbox.flush()
    expect(await until(ended)).toMatchObject({
      runtimeStatus: 'lost',
      endClass: 'lost',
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
              } as unknown as AgentSession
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
