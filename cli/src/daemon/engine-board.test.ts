import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { daemonPaths } from '@876/projects/agent-daemon'

import {
  roundOf,
  type AdmissionRound,
  type ServerAdmission,
  type Verdict,
} from './admission-board.js'
import { Engine, localReasonCode, type EngineOptions } from './engine.js'
import { Journal } from './journal.js'
import { Outbox } from './outbox.js'
import { emptyState } from './state.js'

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
  home = await mkdtemp(join(tmpdir(), '876-board-'))
  cwd = await mkdtemp(join(tmpdir(), '876-board-cwd-'))
  engines = []
})
afterEach(async () => {
  for (const engine of engines) engine.stop()
  await new Promise((resolve) => setTimeout(resolve, 300))
  await rm(home, { recursive: true, force: true })
  await rm(cwd, { recursive: true, force: true })
})

type Calls = {
  rounds: Parameters<ServerAdmission['round']>[0][]
  renews: Parameters<ServerAdmission['renew']>[0][]
  acknowledged: { key: string; leaseId: string; phase: string; pid?: number }[]
  released: { key: string; leaseId: string; code: string; detail: string }[]
  finished: { key: string; leaseId: string | null; exitClass: string }[]
}

/** A board that answers each round with `verdicts[key]`, or nothing when `answer` is null. */
function fakeBoard(answer: () => Record<string, Verdict> | null) {
  const calls: Calls = {
    rounds: [],
    renews: [],
    acknowledged: [],
    released: [],
    finished: [],
  }
  const board: Pick<
    ServerAdmission,
    'round' | 'renew' | 'acknowledge' | 'release' | 'finish'
  > = {
    async round(input) {
      calls.rounds.push(input)
      const verdicts = answer()
      if (!verdicts) return null
      return { verdict: (key: string) => verdicts[key] ?? { kind: 'none' } }
    },
    async renew(input) {
      calls.renews.push(input)
      return true
    },
    async acknowledge(key, leaseId, phase, process) {
      calls.acknowledged.push({ key, leaseId, phase, pid: process?.pid })
      return true
    },
    async release(key, leaseId, code, detail) {
      calls.released.push({ key, leaseId, code, detail })
    },
    async finish(key, leaseId, exitClass) {
      calls.finished.push({ key, leaseId, exitClass })
    },
  }
  return { board: board as unknown as ServerAdmission, calls }
}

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
    api: () => null,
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
  parentExecutionId: 'exe_orch',
  runId: 'run_1',
  briefId: 'brief_1',
  command: ['sh', '-c', 'sleep 30'],
  env: {},
  cwd,
  ...extra,
})

describe('the shared board in launch admission', () => {
  it('posts the launch and waits with the board\'s reason code while another orchestrator holds the slot', async () => {
    const { board, calls } = fakeBoard(() => ({
      exe_a: {
        kind: 'wait',
        code: 'MACHINE_AT_CAPACITY',
        detail: '1 workers hold the machine\'s 1 slots',
      },
    }))
    const engine = await createEngine({ admission: board })
    const result = await engine.launch(worker('exe_a'))
    expect(result).toMatchObject({
      state: 'queued',
      queuedReason: "MACHINE_AT_CAPACITY: 1 workers hold the machine's 1 slots",
    })
    expect(calls.rounds[0]!.launches).toMatchObject([
      { key: 'exe_a', runId: 'run_1', parentExecutionId: 'exe_orch', briefId: 'brief_1' },
    ])
    expect(calls.acknowledged).toEqual([])
  })

  it('takes the server grant, runs the machine\'s own checks, then acknowledges once the process exists', async () => {
    const { board, calls } = fakeBoard(() => ({
      exe_b: { kind: 'granted', leaseId: 'lease-1' },
    }))
    const engine = await createEngine({ admission: board })
    const result = await engine.launch(worker('exe_b'))
    expect(result.state).toBe('running')
    const entry = engine.state.entries['exec:exe_b']!
    expect(calls.acknowledged).toEqual([
      { key: 'exe_b', leaseId: 'lease-1', phase: 'running', pid: entry.pid },
    ])
    await engine.cancel('exe_b')
  })

  it('gives a reservation back when the machine\'s own memory check refuses it', async () => {
    const { board, calls } = fakeBoard(() => ({
      exe_c: { kind: 'granted', leaseId: 'lease-2' },
    }))
    const engine = await createEngine({
      admission: board,
      readPressure: async () => 'some avg10=42.00',
    })
    const result = await engine.launch(worker('exe_c'))
    expect(result.state).toBe('queued')
    expect(calls.released).toEqual([
      {
        key: 'exe_c',
        leaseId: 'lease-2',
        code: 'MEMORY_PRESSURE',
        detail: 'memory pressure 42% (launches pause at 20% or higher)',
      },
    ])
    expect(calls.acknowledged).toEqual([])
  })

  it('falls back to the machine\'s own checks when the board cannot answer', async () => {
    const { board, calls } = fakeBoard(() => null)
    const engine = await createEngine({ admission: board })
    const result = await engine.launch(worker('exe_d'))
    expect(result.state).toBe('running')
    expect(calls.acknowledged).toEqual([])
    await engine.cancel('exe_d')
  })

  it('does not post a launch that has no Run or Brief', async () => {
    const { board, calls } = fakeBoard(() => ({}))
    const engine = await createEngine({ admission: board })
    const result = await engine.launch(worker('exe_e', { runId: undefined }))
    expect(result.state).toBe('running')
    expect(calls.rounds).toEqual([])
    await engine.cancel('exe_e')
  })

  it('cancels a queued launch whose request expired or was cancelled on the server', async () => {
    const { board } = fakeBoard(() => ({
      exe_f: { kind: 'ended', state: 'expired' },
    }))
    const engine = await createEngine({
      admission: board,
      readPressure: async () => 'some avg10=42.00',
    })
    await engine.launch(worker('exe_f'))
    const entry = engine.state.entries['exec:exe_f']!
    expect(['exited', 'finalized']).toContain(entry.phase)
    expect(entry.exit?.cause).toBe('cancelled')
  })

  it('reports how the process ended when it exits', async () => {
    const { board, calls } = fakeBoard(() => ({
      exe_g: { kind: 'granted', leaseId: 'lease-3' },
    }))
    const engine = await createEngine({ admission: board })
    await engine.launch(worker('exe_g', { command: ['sh', '-c', 'exit 3'] }))
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(calls.finished).toHaveLength(1)
    expect(calls.finished[0]).toMatchObject({ key: 'exe_g', leaseId: 'lease-3' })
    expect(['failed', 'unknown']).toContain(calls.finished[0]!.exitClass)
  })

  it('wakes a waiting caller when the launch starts, and times out otherwise', async () => {
    let admitted = false
    const { board } = fakeBoard(() =>
      admitted
        ? { exe_h: { kind: 'granted', leaseId: 'lease-4' } }
        : {
            exe_h: {
              kind: 'wait',
              code: 'MACHINE_AT_CAPACITY',
              detail: 'full',
            },
          }
    )
    const engine = await createEngine({ admission: board })
    await engine.launch(worker('exe_h'))
    const timedOut = await engine.waitAdmitted('exe_h', 30)
    expect(timedOut).toEqual({
      state: 'queued',
      reason: 'MACHINE_AT_CAPACITY: full',
    })
    const waiting = engine.waitAdmitted('exe_h', 5000)
    admitted = true
    await engine.admitQueued()
    expect(await waiting).toEqual({ state: 'running', reason: null })
    expect(await engine.waitAdmitted('exe_missing', 10)).toEqual({
      state: 'unknown',
      reason: null,
    })
    await engine.cancel('exe_h')
  })

  it('renews leases for running workers on admitQueued when the queue is empty and skips when idle (PROJ-246)', async () => {
    let draining = false
    const { board, calls } = fakeBoard(() => ({
      exe_live: { kind: 'granted', leaseId: 'lease-live' },
    }))
    const engine = await createEngine({
      admission: board,
      machine: {
        tick: async () => {},
        get isDraining() {
          return draining
        },
      },
    })

    // Idle machine: no renewal calls.
    await engine.admitQueued()
    expect(calls.renews).toEqual([])

    const started = await engine.launch(worker('exe_live'))
    expect(started.state).toBe('running')
    const entry = engine.state.entries['exec:exe_live']!

    // Queue is now empty while exe_live runs: admitQueued renews its lease.
    await engine.admitQueued()
    expect(calls.renews).toHaveLength(1)
    expect(calls.renews[0]!.live).toEqual([
      { key: 'exe_live', pid: entry.pid, startTime: entry.startTime },
    ])

    // Draining still renews already-running workers without admitting new ones.
    draining = true
    await engine.admitQueued()
    expect(calls.renews).toHaveLength(2)

    await engine.cancel('exe_live')
  })

  it('admits and acknowledges an older queued launch when a new launch round grants it', async () => {
    let roundCount = 0
    const { board, calls } = fakeBoard((): Record<string, Verdict> => {
      roundCount += 1
      if (roundCount === 1) {
        return {
          exe_first: {
            kind: 'wait',
            code: 'MACHINE_AT_CAPACITY',
            detail: 'full',
          },
        }
      }
      return {
        exe_first: { kind: 'granted', leaseId: 'lease-first' },
        exe_second: {
          kind: 'wait',
          code: 'MACHINE_AT_CAPACITY',
          detail: 'another request was admitted first',
        },
      }
    })
    const engine = await createEngine({ admission: board })

    const first = await engine.launch(worker('exe_first'))
    expect(first.state).toBe('queued')

    const second = await engine.launch(worker('exe_second'))
    expect(second.state).toBe('queued')
    const firstEntry = engine.state.entries['exec:exe_first']!
    expect(firstEntry.phase).toBe('running')
    expect(calls.acknowledged).toEqual([
      {
        key: 'exe_first',
        leaseId: 'lease-first',
        phase: 'running',
        pid: firstEntry.pid,
      },
    ])

    await engine.cancel('exe_first')
    await engine.cancel('exe_second')
  })

  it('forwards observed external process memory to board admission and counts it locally (PROJ-256)', async () => {
    const { board, calls } = fakeBoard(() => ({
      exe_ext: {
        kind: 'wait',
        code: 'INSUFFICIENT_MEMORY',
        detail:
          '1100 MB available (700 MB used by observed external processes), 1500 MB required',
      },
    }))
    const engine = await createEngine({
      admission: board,
      readMeminfo: async () => `MemAvailable: ${1800 * 1024} kB\n`,
      observedExternalMemoryMb: async () => 700,
    })

    const queued = await engine.launch(worker('exe_ext', { minMemoryMb: 1500 }))
    expect(queued.state).toBe('queued')
    expect(calls.rounds).toHaveLength(1)
    expect(calls.rounds[0]!.capacity.observedMemoryMb).toBe(700)

    const localEngine = await createEngine({
      readMeminfo: async () => `MemAvailable: ${1800 * 1024} kB\n`,
      observedExternalMemoryMb: async () => 700,
    })
    const localQueued = await localEngine.launch(
      worker('exe_ext_local', { minMemoryMb: 1500 })
    )
    expect(localQueued.state).toBe('queued')
    const waited = await localEngine.waitAdmitted('exe_ext_local', 10)
    expect(waited.reason).toContain(
      '700 MB used by observed external processes'
    )
  })
})

describe('board plumbing', () => {
  it('turns a claim result into per-launch verdicts', () => {
    const round: AdmissionRound = roundOf({
      claimed: {
        id: 'i1', key: 'a', state: 'reserved', reasonCode: null, reasonDetail: null,
        machineId: 'm', orchestratorId: 'o', runId: 'r', issueId: 'is', issueIdentifier: null,
        memoryMb: 1, accountRef: null, ageSeconds: 0, expiresAt: null, leaseId: 'L', attemptNumber: 1,
      },
      waiting: [
        {
          id: 'i2', key: 'b', state: 'queued', reasonCode: 'FAIR_SHARE', reasonDetail: 'one per orchestrator',
          machineId: 'm', orchestratorId: 'o', runId: 'r', issueId: 'is', issueIdentifier: null,
          memoryMb: 1, accountRef: null, ageSeconds: 5, expiresAt: null, leaseId: null, attemptNumber: 0,
        },
      ],
      ended: [{ key: 'c', state: 'cancelled' }],
    })
    expect(round.verdict('a')).toEqual({ kind: 'granted', leaseId: 'L' })
    expect(round.verdict('b')).toEqual({ kind: 'wait', code: 'FAIR_SHARE', detail: 'one per orchestrator' })
    expect(round.position?.('b')).toBe(1)
    expect(round.verdict('c')).toEqual({ kind: 'ended', state: 'cancelled' })
    expect(round.verdict('zzz')).toEqual({ kind: 'none' })
    expect(round.position?.('zzz')).toBeNull()
  })

  it('attaches structured board admission verdict and numbers on queued launch (PROJ-247)', async () => {
    const { board } = fakeBoard(() => ({
      exe_fair: {
        kind: 'wait',
        code: 'FAIR_SHARE',
        detail: 'orchestrator already has 1 queued request on this machine (limit 1)',
      },
    }))
    const engine = await createEngine({ admission: board })
    const result = await engine.launch(worker('exe_fair'))
    expect(result.state).toBe('queued')
    expect(result.queuedReason).toContain('FAIR_SHARE')
    expect(result.admission).toMatchObject({
      decision: 'queued',
      reasonCode: 'FAIR_SHARE',
      reason: 'orchestrator already has 1 queued request on this machine (limit 1)',
      numbers: {
        availableMb: expect.any(Number),
        requiredMb: expect.any(Number),
      },
    })
  })

  it('maps the machine\'s own refusals to reason codes', () => {
    expect(localReasonCode('memory pressure 30% (limit <20%)')).toBe('MEMORY_PRESSURE')
    expect(localReasonCode('3 workers running, this machine allows 3')).toBe('MACHINE_AT_CAPACITY')
    expect(localReasonCode('900 MB available, 1500 MB required')).toBe('INSUFFICIENT_MEMORY')
    expect(localReasonCode('waiting for exe_x')).toBe('DEPENDENCY_PENDING')
  })
})
