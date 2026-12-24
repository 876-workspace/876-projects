import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { AgentSessionStatus, ClaimResult } from '@876/projects'
import { daemonPaths } from '@876/projects/agent-daemon'
import { processStartTime } from '@876/projects/agent-lineage'

import { ServerAdmission } from './admission-board.js'
import type { DaemonApi, SessionLookupResult } from './api.js'
import { Engine, type EngineOptions } from './engine.js'
import { Journal } from './journal.js'
import { Outbox } from './outbox.js'
import { emptyState } from './state.js'
import { withWholeSession } from './api-fake.js'

const execFileAsync = promisify(execFile)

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
  dependencyUnreadableMs: 60_000,
}

let home: string
let cwd: string
let engines: Engine[]

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), '876-admission-'))
  cwd = await mkdtemp(join(tmpdir(), '876-admission-cwd-'))
  engines = []
})
afterEach(async () => {
  for (const engine of engines) engine.stop()
  await new Promise((resolve) => setTimeout(resolve, 300))
  await rm(home, { recursive: true, force: true })
  await rm(cwd, { recursive: true, force: true })
})

function makeSession(overrides: Partial<AgentSessionStatus> = {}): AgentSessionStatus {
  return {
    children: [],
    currentTask: null,
    note: null,
    lastActivityAt: null,
    processStatus: 'connected',
    endedAt: null,
    state: 'active',
    ...overrides,
  } as unknown as AgentSessionStatus
}

/** An API whose sessions come from `sessions`; an Execution it does not list is unreadable. */
const apiWith = (
  sessions: Record<string, Partial<AgentSessionStatus>>,
  options: {
    notFound?: ReadonlySet<string>
    onLookup?: (
      id: string
    ) => Promise<SessionLookupResult> | SessionLookupResult
  } = {}
) =>
  (() =>
    withWholeSession({
      async session(id: string) {
        const session = sessions[id]
        if (!session) return null
        return makeSession(session)
      },
      async sessionLookup(id: string): Promise<SessionLookupResult> {
        if (options.onLookup) return options.onLookup(id)
        if (options.notFound?.has(id))
          return { status: 'not_found', reason: `Execution ${id} not found` }
        const session = sessions[id]
        if (!session)
          return {
            status: 'unreadable',
            reason: 'network/offline: Projects is unreachable.',
          }
        return { status: 'found', session: makeSession(session) }
      },
      async reports() {
        return []
      },
      async briefScope() {
        return { scopePaths: [], forbiddenPaths: [] }
      },
    } as unknown as DaemonApi)) as EngineOptions['api']

async function createEngine(extra: Partial<EngineOptions> = {}) {
  const paths = daemonPaths(home)
  await mkdir(paths.runs, { recursive: true })
  const outbox = new Outbox(paths.outbox, async () => ({ ok: true }), {
    now: Date.now,
    warn: () => {},
    onError: () => {},
    onDelivered: () => {},
  })
  const engine = new Engine({
    homeDir: home,
    paths,
    machineId: 'machine_test',
    state: emptyState(),
    journal: new Journal(paths),
    outbox,
    api: apiWith({}),
    log: () => {},
    timing: TIMING,
    readMeminfo: async () => 'MemAvailable: 8388608 kB',
    readPressure: async () => 'some avg10=0.00',
    ...extra,
  })
  engines.push(engine)
  await engine.start()
  return engine
}

const worker = (executionId: string, extra: Record<string, unknown> = {}) => ({
  executionId,
  parentExecutionId: 'exe_parent',
  command: ['sh', '-c', 'sleep 30'],
  env: {},
  cwd,
  ...extra,
})

async function attach(
  executionId: string,
  parentExecutionId?: string,
  extra: Record<string, unknown> = {}
) {
  const startTime = (await processStartTime(process.pid)) ?? '1'
  return {
    pid: process.pid,
    startTime,
    nativeRef: `claude-code:${executionId}`,
    cwd,
    executionId,
    ...(parentExecutionId ? { parentExecutionId } : {}),
    ...extra,
  }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('launch admission', () => {
  it.each([
    ['posts join with a launch made with --join', { join: true }, true],
    ['posts join false for a launch without --join', {}, false],
  ])('%s', async (_title, flags, expectedJoin) => {
    await mkdir(join(home, '.876'), { recursive: true })
    await writeFile(
      join(home, '.876', 'machine-credential.json'),
      JSON.stringify({ machineId: 'machine_test', credential: 'test-token' })
    )
    const post = vi.fn()
    const claim = vi.fn().mockResolvedValue({
      claimed: null,
      waiting: [],
      ended: [],
    } satisfies ClaimResult)
    const admission = new ServerAdmission({
      api: () =>
        ({ executionRequests: { post, claim } }) as unknown as DaemonApi,
      homeDir: home,
      machineId: 'machine_test',
      log: () => {},
    })
    const engine = await createEngine({
      admission,
      readMeminfo: async () => 'MemAvailable: 512000 kB',
    })

    await engine.launch(
      worker('exe_join', { runId: 'run_1', briefId: 'brf_1', ...flags })
    )

    expect(post).toHaveBeenCalledExactlyOnceWith(
      'machine_test',
      'test-token',
      expect.objectContaining({ key: 'exe_join', join: expectedJoin })
    )
  })

  it('waits for both free memory and PSI to recover before starting', async () => {
    let availableKb = 0
    let psi = 90
    const engine = await createEngine({
      readMeminfo: async () => `MemAvailable: ${availableKb} kB`,
      readPressure: async () => `some avg10=${psi}`,
    })
    expect(await engine.launch(worker('exe_pressed'))).toMatchObject({
      state: 'queued',
      admission: { reasonCode: 'MACHINE_AT_CAPACITY', numbers: { availableMb: 0, pressure: 90 } },
    })
    expect(engine.state.entries['exec:exe_pressed']?.pid).toBeNull()
    availableKb = 8388608
    await engine.admitQueued()
    expect(await engine.previewAdmission({})).toMatchObject({
      decision: 'queued', reason: expect.stringContaining('memory pressure 90%'),
    })
    psi = 0
    await engine.admitQueued()
    expect(engine.state.entries['exec:exe_pressed']?.phase).toBe('running')
    await engine.cancel('exe_pressed')
  })

  it('counts memory reserved for a starting worker and warns, without holding the next launch', async () => {
    const logs: string[] = []
    const engine = await createEngine({
      readMeminfo: async () => 'MemAvailable: 2560000 kB',
      log: (line: string) => logs.push(line),
    })
    const first = await engine.launch(worker('exe_first'))
    const second = await engine.launch(worker('exe_second'))
    expect(first.state).toBe('running')
    expect(second.state).toBe('running')
    expect(logs.some((line) => line.includes('exec:exe_first: low memory'))).toBe(false)
    expect(logs).toContain(
      'exec:exe_second: low memory: 1000 MB free; the kernel may end a worker'
    )
    await engine.cancel('exe_first')
    await engine.cancel('exe_second')
  })

  it('holds a launch that waits for an Execution this daemon never saw', async () => {
    const onLaunchWaiting = vi.fn()
    const engine = await createEngine({
      api: apiWith({ exe_elsewhere: {} }),
      onLaunchWaiting,
    })
    const result = await engine.launch(
      worker('exe_held', { after: ['exe_elsewhere'], accountRef: 'ref-held' })
    )
    expect(result).toMatchObject({
      state: 'queued',
      queuedReason: 'waiting for exe_elsewhere',
    })
    expect(onLaunchWaiting).toHaveBeenCalledExactlyOnceWith('ref-held')
  })

  it('holds a launch when a dependency cannot be read, says why, and fails after the stated limit', async () => {
    let clock = 1_000_000
    const engine = await createEngine({
      now: () => clock,
      timing: { ...TIMING, dependencyUnreadableMs: 60_000 },
      api: () => null,
    })
    const result = await engine.launch(
      worker('exe_held', { after: ['exe_unknown'] })
    )
    expect(result.state).toBe('queued')
    expect(result.queuedReason).toContain('exe_unknown')
    expect(result.queuedReason).toContain('cannot read from server')

    // Still within the 60s limit -> keeps holding.
    clock += 30_000
    await engine.admitQueued()
    expect(engine.state.entries['exec:exe_held']!.phase).toBe('queued')

    // Past the 60s limit -> fails the launch with a clear reason.
    clock += 30_000
    await engine.admitQueued()
    const entry = engine.state.entries['exec:exe_held']!
    expect(['exited', 'finalized']).toContain(entry.phase)
    expect(entry.exit?.cause).toBe('dependency-failed')
    expect(entry.exit?.detail).toContain('exe_unknown')
    expect(entry.exit?.detail).toContain('unreadable')
  })

  it('fails a launch at once when an --after dependency ID does not exist', async () => {
    const engine = await createEngine({
      api: apiWith({}, { notFound: new Set(['exe_nonexistent']) }),
    })
    const result = await engine.launch(
      worker('exe_bad_dep', { after: ['exe_nonexistent'] })
    )
    expect(['exited', 'finalized']).toContain(result.state)
    const entry = engine.state.entries['exec:exe_bad_dep']!
    expect(entry.pid).toBeNull()
    expect(entry.exit?.cause).toBe('dependency-failed')
    expect(entry.exit?.detail).toContain('exe_nonexistent')
    expect(entry.exit?.detail).toContain('does not exist')
  })

  it('starts a launch once the server reports the dependency ended or terminal via processStatus', async () => {
    for (const [index, override] of [
      { endedAt: '2026-11-24T00:00:00Z' as never },
      {
        processStatus: 'lost' as const,
        endedAt: null,
        state: 'active' as const,
      },
      {
        processStatus: 'exited' as const,
        endedAt: null,
        state: 'active' as const,
      },
      {
        processStatus: 'cancelled' as const,
        endedAt: null,
        state: 'active' as const,
      },
      {
        processStatus: 'startup_failed' as const,
        endedAt: null,
        state: 'active' as const,
      },
    ].entries()) {
      const depId = `exe_done_${index}`
      const launchId = `exe_go_${index}`
      const engine = await createEngine({
        api: apiWith({ [depId]: override }),
      })
      const result = await engine.launch(worker(launchId, { after: [depId] }))
      expect(result.state).toBe('running')
      await engine.cancel(launchId)
    }
  })

  it('counts an attached worker toward the machine limit', async () => {
    const engine = await createEngine({
      maxWorkers: 1,
      api: apiWith({ exe_attached: {} }),
    })
    await engine.register(await attach('exe_attached', 'exe_parent'))
    const result = await engine.launch(worker('exe_launched'))
    expect(result).toMatchObject({
      state: 'queued',
      admission: { decision: 'queued', reasonCode: 'MACHINE_AT_CAPACITY' },
    })
    await engine.cancel('exe_launched')
    expect(await engine.headroom()).toMatchObject({
      workers: 1,
      maxWorkers: 1,
    })
  })

  it('admits the waiting worker after the occupying process exits', async () => {
    const engine = await createEngine({
      maxWorkers: 1,
      timing: { ...TIMING, pollMs: 60_000 },
    })
    const child = spawn('sleep', ['30'])
    await once(child, 'spawn')
    const exited = once(child, 'exit')
    try {
      const pid = child.pid!
      const startTime = (await processStartTime(pid))!
      await engine.register(
        await attach('exe_occupying', 'exe_parent', { pid, startTime })
      )
      expect(await engine.launch(worker('exe_next'))).toMatchObject({
        state: 'queued',
      })
      child.kill('SIGKILL')
      await exited
      await engine.admitQueued()
      expect(engine.state.entries['exec:exe_next']?.phase).toBe('running')
      await engine.cancel('exe_next')
    } finally {
      child.kill('SIGKILL')
      await exited
    }
  })

  it('does not count a root session toward the machine limit', async () => {
    const engine = await createEngine({
      maxWorkers: 1,
      api: apiWith({ exe_root: {} }),
    })
    await engine.register(await attach('exe_root'))
    const result = await engine.launch(worker('exe_launched'))
    expect(result.state).toBe('running')
    expect(await engine.headroom()).toMatchObject({
      workers: 1,
      maxWorkers: 1,
      availableMb: 8192,
    })
    await engine.cancel('exe_launched')
  })

  it('counts a launched worker once even after hooks watch.register it and never falsely marks sharedTree', async () => {
    await execFileAsync('git', ['init', '-q', cwd])
    const engine = await createEngine({
      maxWorkers: 2,
      api: apiWith({ exe_w1: {}, exe_w2: {} }),
    })
    const first = await engine.launch(worker('exe_w1', { briefId: 'impbrf_1' }))
    expect(first.state).toBe('running')
    const managed = engine.state.entries['exec:exe_w1']!
    expect(managed.pid).not.toBeNull()

    // SessionStart / projects_session hook registers the same worker (same PID and child PID).
    await engine.register({
      pid: managed.pid!,
      startTime: managed.startTime!,
      nativeRef: 'gemini:s1',
      cwd,
      executionId: 'exe_w1',
      parentExecutionId: 'exe_parent',
      briefId: 'impbrf_1',
    })
    await engine.register({
      pid: managed.pid! + 9999,
      startTime: '77777',
      nativeRef: 'gemini:s1',
      cwd,
      executionId: 'exe_w1',
      parentExecutionId: 'exe_parent',
      briefId: 'impbrf_1',
    })

    expect(await engine.headroom()).toMatchObject({ workers: 1, maxWorkers: 2 })
    expect(engine.state.entries['exec:exe_w1']!.sharedTree).toBe(false)
    expect(engine.executionOf(managed.pid! + 9999, '77777')).toBe('exe_w1')

    // Second slot is still free and starts cleanly.
    const second = await engine.launch(worker('exe_w2'))
    expect(second.state).toBe('running')
    expect(await engine.headroom()).toMatchObject({ workers: 2, maxWorkers: 2 })
    await engine.cancel('exe_w1')
    await engine.cancel('exe_w2')
  })

  it('counts an attached tmux worker once when the child harness PID also registers', async () => {
    const engine = await createEngine({
      maxWorkers: 2,
      api: apiWith({ exe_tmux: {}, exe_next: {} }),
    })
    await engine.register(
      await attach('exe_tmux', 'exe_parent', { briefId: 'impbrf_tmux' })
    )
    // Child harness inside tmux pane registers under a different PID with the same executionId.
    await engine.register({
      pid: process.pid + 12345,
      startTime: '88888',
      nativeRef: 'claude-code:tmux_child',
      cwd,
      executionId: 'exe_tmux',
      parentExecutionId: 'exe_parent',
      briefId: 'impbrf_tmux',
    })

    expect(await engine.headroom()).toMatchObject({ workers: 1, maxWorkers: 2 })
    expect(engine.executionOf(process.pid + 12345, '88888')).toBe('exe_tmux')
    const launched = await engine.launch(worker('exe_next'))
    expect(launched.state).toBe('running')
    await engine.cancel('exe_next')
  })

  it('never flips a root session into a counted worker when same-PID sub-agent hooks fire', async () => {
    const engine = await createEngine({
      maxWorkers: 1,
      api: apiWith({ exe_root: {}, exe_real_worker: {} }),
    })
    const rootReg = await attach('exe_root')
    await engine.register(rootReg)

    // In-process sub-agent sharing the root harness PID fires watch.register.
    await engine.register({
      pid: rootReg.pid,
      startTime: rootReg.startTime,
      nativeRef: 'claude-code:sub_agent_1',
      cwd,
      executionId: 'exe_sub_1',
      parentExecutionId: 'exe_root',
      briefId: 'impbrf_sub',
    })
    await engine.register({
      pid: rootReg.pid,
      startTime: rootReg.startTime,
      nativeRef: rootReg.nativeRef,
      cwd,
      parentExecutionId: 'exe_root',
      briefId: 'impbrf_sub',
    })

    const rootEntry =
      engine.state.entries[`pid:${rootReg.pid}:${rootReg.startTime}`]!
    expect(rootEntry.parentExecutionId).toBeNull()
    expect(rootEntry.briefId).toBeNull()
    expect(await engine.headroom()).toMatchObject({ workers: 0, maxWorkers: 1 })

    const launched = await engine.launch(worker('exe_real_worker'))
    expect(launched.state).toBe('running')
    await engine.cancel('exe_real_worker')
  })

  it('does not resurrect a cancelled worker while waiting on an async dependency check', async () => {
    const gate = deferred<SessionLookupResult>()
    const engine = await createEngine({
      api: apiWith(
        {},
        {
          onLookup: async () => gate.promise,
        }
      ),
    })

    const launchPromise = engine.launch(
      worker('exe_cancel_race', { after: ['dep_slow'] })
    )
    await new Promise((resolve) => setTimeout(resolve, 25))
    expect(await engine.cancel('exe_cancel_race', 'aborted')).toBe(true)

    gate.resolve({
      status: 'found',
      session: makeSession({ endedAt: '2026-11-24T00:00:00Z' as never }),
    })
    await launchPromise

    const entry = engine.state.entries['exec:exe_cancel_race']!
    expect(entry.pid).toBeNull()
    expect(['exited', 'finalized']).toContain(entry.phase)
    expect(entry.exit?.cause).toBe('cancelled')
  })

  it('does not spawn a worker if stop() is called while awaiting a dependency check', async () => {
    const gate = deferred<SessionLookupResult>()
    const engine = await createEngine({
      api: apiWith(
        {},
        {
          onLookup: async () => gate.promise,
        }
      ),
    })

    const launchPromise = engine.launch(
      worker('exe_stop_race', { after: ['dep_slow'] })
    )
    await new Promise((resolve) => setTimeout(resolve, 25))
    engine.stop()

    gate.resolve({
      status: 'found',
      session: makeSession({ endedAt: '2026-11-24T00:00:00Z' as never }),
    })
    await launchPromise

    const entry = engine.state.entries['exec:exe_stop_race']!
    expect(entry.pid).toBeNull()
    expect(entry.phase).toBe('queued')
  })

  it('deduplicates, parallelizes, and caches terminal remote dependency lookups without stalling unrelated launches', async () => {
    const counts = new Map<string, number>()
    let dep1Terminal = false
    const dep2Gate = deferred<SessionLookupResult>()
    let blockDep2 = false

    const engine = await createEngine({
      api: apiWith(
        {},
        {
          onLookup: async (id) => {
            counts.set(id, (counts.get(id) ?? 0) + 1)
            if (id === 'dep1') {
              await new Promise((resolve) => setTimeout(resolve, 40))
              return {
                status: 'found',
                session: makeSession(
                  dep1Terminal
                    ? { endedAt: '2026-11-24T00:00:00Z' as never }
                    : {}
                ),
              }
            }
            if (id === 'dep2') {
              if (blockDep2) return dep2Gate.promise
              await new Promise((resolve) => setTimeout(resolve, 40))
              return { status: 'found', session: makeSession({}) }
            }
            return { status: 'found', session: makeSession({}) }
          },
        }
      ),
    })

    // Queue four workers depending on the same two remote dependencies.
    await Promise.all(
      ['w1', 'w2', 'w3', 'w4'].map((id) =>
        engine.launch(worker(id, { after: ['dep1', 'dep2'] }))
      )
    )
    counts.clear()

    // One admitQueued tick must look up dep1 and dep2 once each in parallel (2 calls, not 8).
    dep1Terminal = true
    await engine.admitQueued()
    expect(counts.get('dep1')).toBe(1)
    expect(counts.get('dep2')).toBe(1)

    // Subsequent tick must NOT re-query already-terminal dep1, and slow dep2 must not block an unrelated launch.
    counts.clear()
    blockDep2 = true
    const slowTick = engine.admitQueued()
    await new Promise((resolve) => setTimeout(resolve, 20))

    const started = Date.now()
    const unrelated = await engine.launch(worker('exe_fast'))
    expect(Date.now() - started).toBeLessThan(1000)
    expect(unrelated.state).toBe('running')
    expect(counts.get('dep1') ?? 0).toBe(0)
    expect(counts.get('dep2')).toBe(1)

    dep2Gate.resolve({ status: 'found', session: makeSession({}) })
    await slowTick
    await engine.cancel('exe_fast')
  })

  it('returns capacity numbers without mutating the queue and keeps fair share advisory', async () => {
    const engine = await createEngine({ maxWorkers: 2 })
    await engine.launch(worker('exe_holder'))
    expect(await engine.launch(worker('exe_waiting', { after: ['exe_holder'] }))).toMatchObject({
      state: 'queued',
      admission: { reasonCode: 'DEPENDENCY_PENDING', queuePosition: 1 },
    })
    const context = { parentExecutionId: 'exe_parent' }
    expect(await engine.previewAdmission(context)).toMatchObject({
      decision: 'admitted',
      warnings: [expect.objectContaining({ code: 'FAIR_SHARE' })],
    })
    expect((await engine.launch(worker('exe_next'))).state).toBe('running')
    expect(await engine.previewAdmission(context)).toMatchObject({
      decision: 'queued',
      reasonCode: 'MACHINE_AT_CAPACITY',
      numbers: { availableMb: 8192, workers: 2, maxWorkers: 2, orchestratorQueued: 1 },
    })
    expect(Object.keys(engine.state.entries)).toEqual([
      'exec:exe_holder', 'exec:exe_waiting', 'exec:exe_next',
    ])
    await engine.cancel('exe_next')
    await engine.cancel('exe_waiting')
    await engine.cancel('exe_holder')
  })
})
