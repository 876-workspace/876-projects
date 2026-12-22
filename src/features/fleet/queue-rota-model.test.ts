import type {
  AgentSession,
  ExecutionBoard,
  ExecutionRequest,
} from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'

import { NOW, account, fleet, machine, reading } from './fleet-fixtures'
import {
  buildQueueRotaModel,
  packLaneTracks,
  resolveQueueAnchor,
  shiftQueueAnchor,
} from './queue-rota-model'

function makeRequest(
  overrides: Partial<ExecutionRequest> = {}
): ExecutionRequest {
  return {
    id: 'req_1',
    key: 'exec_1',
    state: 'running',
    reasonCode: null,
    reasonDetail: null,
    machineId: 'machine_1',
    orchestratorId: 'orch_1',
    runId: 'run_1',
    issueId: 'iss_1',
    issueIdentifier: 'PROJ-242',
    memoryMb: 2048,
    accountRef: 'acct_1',
    ageSeconds: 1800,
    expiresAt: null,
    leaseId: 'lease_1',
    attemptNumber: 1,
    ...overrides,
  }
}

function makeSession(overrides: Partial<AgentSession> = {}): AgentSession {
  return {
    id: 'exec_done',
    rootId: 'exec_done',
    parentId: null,
    depth: 0,
    projectId: 'prj_1',
    issueId: 'iss_9',
    issueKey: 'PROJ-200',
    runId: 'run_9',
    goalId: null,
    title: 'Finished phase',
    stage: 'verifying',
    executionStatus: 'completed',
    state: 'ended',
    outcome: 'completed',
    summary: null,
    note: null,
    identity: {
      harness: { value: 'codex', source: 'observed' },
      harnessVersion: { value: null, source: null },
      model: { value: 'gpt-6.2-sol', source: 'observed' },
      reasoningEffort: { value: null, source: null },
      role: 'worker',
    },
    runtime: {
      provider: 'local',
      authority: 'projects',
      accessMode: null,
      machineId: 'machine_1',
    },
    taskCounts: { total: 1, done: 1 },
    currentTask: null,
    startedAt: new Date((NOW - 7200) * 1000).toISOString(),
    lastActivityAt: new Date((NOW - 5400) * 1000).toISOString(),
    endedAt: new Date((NOW - 5400) * 1000).toISOString(),
    ...overrides,
  }
}

describe('queue-rota-model', () => {
  it('builds machine lanes with running, queued, blocked, and finished blocks plus capacity and load rows', () => {
    const board: ExecutionBoard = {
      machines: [
        {
          machineId: 'machine_1',
          label: 'hz-main',
          online: true,
          requests: [
            makeRequest({ id: 'r1', key: 'exec_run', state: 'running' }),
            makeRequest({
              id: 'r2',
              key: 'exec_q',
              state: 'queued',
              reasonCode: 'MACHINE_AT_CAPACITY',
              issueIdentifier: 'PROJ-243',
              ageSeconds: 900,
            }),
            makeRequest({
              id: 'r3',
              key: 'exec_b',
              state: 'blocked',
              reasonCode: 'ISSUE_CLAIMED',
              reasonDetail: 'held by run_2',
              issueIdentifier: 'PROJ-244',
              ageSeconds: 600,
            }),
          ],
        },
      ],
    }

    const fleetData = fleet({
      machines: [machine({ id: 'machine_1', label: 'hz-main' })],
      accounts: [
        account({
          accountRef: 'acct_1',
          label: 'codex-main',
          tightestWindow: reading({ usedPercent: 62, resetsAt: NOW + 3600 }),
        }),
      ],
    })

    const model = buildQueueRotaModel({
      board,
      fleet: fleetData,
      sessions: [makeSession()],
      scale: 'day',
      anchor: NOW,
      now: NOW,
    })

    expect(model.lanes).toHaveLength(1)
    const lane = model.lanes[0]!
    expect(lane.label).toBe('hz-main')
    expect(lane.runningCount).toBe(1)
    expect(lane.waitingCount).toBe(2)
    expect(lane.finishedCount).toBe(1)
    expect(lane.allBlocks.map((b) => b.status).sort()).toEqual([
      'blocked',
      'finished',
      'queued',
      'running',
    ])
    // Queued & blocked blocks use Console hatching; running & finished do not
    expect(
      lane.allBlocks.find((b) => b.status === 'queued')?.hatched
    ).toBe(true)
    expect(
      lane.allBlocks.find((b) => b.status === 'running')?.hatched
    ).toBe(false)
    expect(
      lane.allBlocks.find((b) => b.status === 'finished')?.hatched
    ).toBe(false)

    // Capacity uses real memory snapshot (8 GB total, 3 GB available => 63% used)
    expect(model.capacity.memoryUsedPercent).toBe(63)
    expect(model.nowPercent).not.toBeNull()

    // Admission order tracks waiting counts per real policy gate
    expect(model.admissionSteps[1]?.title).toBe('Work gates')
    expect(model.admissionSteps[1]?.waitingCount).toBe(1)
    expect(model.admissionSteps[2]?.title).toBe('Machine capacity')
    expect(model.admissionSteps[2]?.waitingCount).toBe(1)

    // Ordered queue assigns #1, #2 to waiting items in oldest-first order
    expect(model.nextQueued.map((item) => item.issueIdentifier)).toEqual([
      'PROJ-243',
      'PROJ-244',
    ])
    expect(model.nextQueued.map((item) => item.queuePosition)).toEqual([1, 2])

    // Load tables cover both machines and accounts
    expect(model.machineLoad[0]?.memoryUsedPercent).toBe(63)
    expect(model.accountLoad[0]?.label).toBe('codex-main')
    expect(model.accountLoad[0]?.usedPercent).toBe(62)
  })

  it('counts a shortened board reference under its account', () => {
    const full = `ffcf86c807cd${'a'.repeat(52)}`
    const model = buildQueueRotaModel({
      board: {
        machines: [
          {
            machineId: 'machine_1',
            label: 'hz-main',
            online: true,
            requests: [makeRequest({ accountRef: full.slice(0, 12) })],
          },
        ],
      },
      fleet: fleet({
        machines: [machine({ id: 'machine_1', label: 'hz-main' })],
        accounts: [account({ accountRef: full, label: 'claude4' })],
      }),
      sessions: [],
      scale: 'day',
      anchor: NOW,
      now: NOW,
    })
    expect(model.accountLoad).toEqual([
      expect.objectContaining({
        accountRef: full,
        label: 'claude4',
        activeRequests: 1,
      }),
    ])
  })

  it('deduplicates sessions already covered by a board request and flattens child sessions', () => {
    const board: ExecutionBoard = {
      machines: [
        {
          machineId: 'machine_1',
          label: 'worker-1',
          online: true,
          requests: [makeRequest({ key: 'exec_shared' })],
        },
      ],
    }

    const parent = makeSession({
      id: 'exec_shared',
      executionStatus: 'running',
      state: 'active',
      outcome: null,
      endedAt: null,
      children: [
        makeSession({
          id: 'exec_child',
          issueKey: 'PROJ-250',
          executionStatus: 'failed',
          outcome: 'failed',
        }),
      ],
    })

    const model = buildQueueRotaModel({
      board,
      fleet: fleet(),
      sessions: [parent],
      scale: 'week',
      anchor: NOW,
      now: NOW,
    })

    const lane = model.lanes[0]!
    expect(lane.allBlocks.map((b) => b.id)).toEqual([
      'req:req_1',
      'exec:exec_child',
    ])
    expect(lane.allBlocks[1]?.status).toBe('failed')
    expect(model.ticks).toHaveLength(7)
    expect(model.ticks.some((tick) => tick.isToday)).toBe(true)
  })

  it('shifts day and week anchors cleanly and packs overlapping blocks onto separate tracks', () => {
    const dayAnchor = resolveQueueAnchor(NOW, 'day')
    expect(shiftQueueAnchor(dayAnchor, 'day', 'next', NOW)).toBe(
      dayAnchor + 86_400
    )
    expect(shiftQueueAnchor(dayAnchor, 'day', 'previous', NOW)).toBe(
      dayAnchor - 86_400
    )
    expect(shiftQueueAnchor(dayAnchor + 86_400, 'day', 'today', NOW)).toBe(
      dayAnchor
    )

    const weekAnchor = resolveQueueAnchor(NOW, 'week')
    expect(shiftQueueAnchor(weekAnchor, 'week', 'next', NOW)).toBe(
      weekAnchor + 7 * 86_400
    )

    const tracks = packLaneTracks([
      {
        id: 'a',
        machineId: 'm1',
        source: 'request',
        status: 'running',
        stateLabel: 'Running',
        tone: 'info',
        hatched: false,
        live: true,
        label: 'A',
        secondaryLabel: null,
        startAt: 0,
        endAt: 100,
        startPercent: 10,
        widthPercent: 20,
        durationLabel: '1m',
        waitReason: null,
        orchestratorId: null,
        accountLabel: null,
        memoryMb: null,
        issueHref: null,
        runHref: null,
        executionHref: null,
      },
      {
        id: 'b',
        machineId: 'm1',
        source: 'request',
        status: 'queued',
        stateLabel: 'Queued',
        tone: 'warning',
        hatched: true,
        live: false,
        label: 'B',
        secondaryLabel: null,
        startAt: 50,
        endAt: 150,
        startPercent: 20,
        widthPercent: 15,
        durationLabel: '1m',
        waitReason: null,
        orchestratorId: null,
        accountLabel: null,
        memoryMb: null,
        issueHref: null,
        runHref: null,
        executionHref: null,
      },
      {
        id: 'c',
        machineId: 'm1',
        source: 'session',
        status: 'finished',
        stateLabel: 'Finished',
        tone: 'positive',
        hatched: false,
        live: false,
        label: 'C',
        secondaryLabel: null,
        startAt: 200,
        endAt: 300,
        startPercent: 40,
        widthPercent: 15,
        durationLabel: '1m',
        waitReason: null,
        orchestratorId: null,
        accountLabel: null,
        memoryMb: null,
        issueHref: null,
        runHref: null,
        executionHref: null,
      },
    ])

    expect(tracks).toHaveLength(2)
    expect(tracks[0]?.map((b) => b.id)).toEqual(['a', 'c'])
    expect(tracks[1]?.map((b) => b.id)).toEqual(['b'])
  })
})
