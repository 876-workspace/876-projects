import { describe, expect, it } from 'vitest'
import {
  activeDeliveryWorkSchema,
  type ActiveDeliveryWork,
} from '@876/projects/contracts'

import {
  activeAgentCount,
  isGraceVisible,
  isLiveHomeWork,
  liveHomeWork,
  mergeLiveWork,
  resolveHomePresence,
  sortHomeActiveWork,
  stableExecutionOrder,
  subAgents,
} from './live-presence'

function work(overrides: Partial<ActiveDeliveryWork> = {}) {
  const execution = {
    id: 'execution-1',
    role: 'implementer',
    status: 'running',
    modelKey: 'gpt-6-sol',
    rawModelIdentifier: null,
    harnessKey: 'codex-cli',
    routeKey: null,
    startedAt: 900,
    lastActivityAt: 970,
    sessionLastSeenAt: null,
    presence: {
      state: 'live',
      lastActivityAt: 970,
      ageSeconds: 30,
      expiresAt: 1030,
    },
    reportStatus: null,
    harnessSessionId: null,
  } as const
  return activeDeliveryWorkSchema.parse({
    object: 'projects.active-delivery-work',
    issue: {
      id: 'issue-1',
      identifier: 'PROJ-1',
      title: 'Dashboard work',
      status: 'in-progress',
      assigneeUserId: null,
    },
    project: { id: 'project-1', key: 'PROJ', name: 'Projects' },
    run: {
      id: 'run-1',
      number: 1,
      title: 'Implement Home',
      status: 'implementing',
      strategy: 'direct',
      startedAt: 900,
      harnessSessionId: null,
      executionPattern: 'direct',
      baseRevision: null,
      result: null,
      completionSummary: null,
    },
    currentStep: null,
    orchestrator: null,
    activeExecutions: [execution],
    branch: null,
    latestActivity: { type: null, at: 970 },
    presence: {
      state: 'live',
      lastActivityAt: 970,
      ageSeconds: 30,
      expiresAt: 1030,
    },
    taskCounts: {
      total: 0,
      pending: 0,
      inProgress: 0,
      blocked: 0,
      completed: 0,
      canceled: 0,
      skipped: 0,
      failed: 0,
    },
    verification: { passed: 0, failed: 0, pending: 0, skipped: 0 },
    harnessSession: null,
    developmentLinks: [],
    blocked: false,
    ...overrides,
  })
}

describe('Home live presence', () => {
  it('includes only work with a Run and a fresh running execution', () => {
    const live = work()

    expect(isLiveHomeWork(live, 1000)).toBe(true)
    expect(liveHomeWork([live], 1000)).toEqual([live])
  })

  it('degrades an item whose published live presence just expired instead of dropping it', () => {
    const expired = work({
      presence: { ...work().presence!, expiresAt: 999 },
    })

    expect(isLiveHomeWork(expired, 1000)).toBe(false)
    expect(liveHomeWork([expired], 1000)).toEqual([expired])

    const cold = work({
      presence: { ...work().presence!, expiresAt: 100 },
    })
    expect(liveHomeWork([cold], 1000)).toEqual([])
  })

  it.each(['recent', 'idle', 'stale', 'offline'] as const)(
    'excludes %s presence from Home live work',
    (state) => {
      const item = work({
        presence: { ...work().presence!, state, expiresAt: null },
      })

      expect(isLiveHomeWork(item, 1000)).toBe(false)
      expect(liveHomeWork([item], 1000)).toEqual([])
    }
  )

  it('excludes an inconsistent live marker without a live execution', () => {
    const item = work({ activeExecutions: [] })

    expect(resolveHomePresence(item, 1000)).toBe('live')
    expect(isLiveHomeWork(item, 1000)).toBe(false)
  })

  it('excludes a runless item even when presence and execution look live', () => {
    const item = work({ run: null })

    expect(isLiveHomeWork(item, 1000)).toBe(false)
  })

  it('uses the server presence and stops showing a row at its published expiry', () => {
    expect(resolveHomePresence(work(), 1000)).toBe('live')
    expect(
      resolveHomePresence(
        work({ presence: { ...work().presence!, expiresAt: 999 } }),
        1000
      )
    ).toBe('stale')
    expect(resolveHomePresence(work({ presence: undefined }), 1000)).toBe(
      'offline'
    )
  })

  it('orders server presence and avoids double-counting the orchestrator', () => {
    const orchestrator = {
      ...work().activeExecutions[0]!,
      role: 'orchestrator' as const,
    }
    const running = work({ orchestrator, activeExecutions: [orchestrator] })
    const waiting = work({
      issue: { ...work().issue, id: 'issue-2', identifier: 'PROJ-2' },
      run: { ...work().run!, id: 'run-2' },
      latestActivity: { type: null, at: 800 },
      presence: {
        ...work().presence!,
        state: 'stale' as const,
        expiresAt: null,
      },
    })
    expect(activeAgentCount(running, 1000)).toBe(1)
    expect(sortHomeActiveWork([waiting, running], 1000)).toEqual([
      running,
      waiting,
    ])
  })

  it('shows every child agent without listing the orchestrator twice', () => {
    const orchestrator = {
      ...work().activeExecutions[0]!,
      id: 'orchestrator-1',
      role: 'orchestrator' as const,
    }
    const children = [
      {
        ...work().activeExecutions[0]!,
        id: 'child-1',
        parentExecutionId: 'orchestrator-1',
      },
      {
        ...work().activeExecutions[0]!,
        id: 'child-2',
        parentExecutionId: 'orchestrator-1',
      },
    ]
    const item = work({
      run: { ...work().run!, executionPattern: 'orchestrated' },
      orchestrator,
      activeExecutions: [orchestrator, ...children],
    })

    expect(subAgents(item)).toEqual(children)
  })

  it('treats resumed replacement roots as history, never subagents', () => {
    const crashed = {
      ...work().activeExecutions[0]!,
      id: 'root-old',
      parentExecutionId: null,
    }
    const resumed = {
      ...work().activeExecutions[0]!,
      id: 'root-new',
      parentExecutionId: null,
    }
    const item = work({
      run: { ...work().run!, executionPattern: 'continued' },
      activeExecutions: [crashed, resumed],
    })

    expect(subAgents(item)).toEqual([])
  })

  it('does not call parallel root peers subagents without parent links', () => {
    const peers = [
      { ...work().activeExecutions[0]!, id: 'peer-1' },
      { ...work().activeExecutions[0]!, id: 'peer-2' },
    ]
    const item = work({
      run: { ...work().run!, executionPattern: 'parallel' },
      activeExecutions: peers,
    })

    expect(subAgents(item)).toEqual([])
  })

  it('keeps a row visible briefly after its lease lapses', () => {
    const lapsed = (expiresAt: number) => {
      const base = work()
      return work({
        presence: { ...base.presence!, expiresAt },
        activeExecutions: base.activeExecutions.map((execution) => ({
          ...execution,
          presence: { ...execution.presence!, expiresAt },
        })),
      })
    }
    const gap = lapsed(990)
    expect(isGraceVisible(gap, 1000)).toBe(true)
    expect(liveHomeWork([gap], 1000)).toEqual([gap])
    expect(activeAgentCount(gap, 1000)).toBe(0)

    const cold = lapsed(500)
    expect(isGraceVisible(cold, 1000)).toBe(false)
    expect(liveHomeWork([cold], 1000)).toEqual([])
  })

  it('merges polls without dropping rows inside the grace window', () => {
    const gap = work({
      presence: { ...work().presence!, expiresAt: 990 },
    })
    const cold = work({
      issue: { ...work().issue, id: 'issue-2', identifier: 'PROJ-2' },
      run: { ...work().run!, id: 'run-2' },
      presence: { ...work().presence!, expiresAt: 500 },
    })
    expect(mergeLiveWork([gap, cold], [], 1000)).toEqual([gap])
    expect(mergeLiveWork([gap], [gap], 1000)).toEqual([gap])
  })

  it('orders executions deterministically regardless of input order', () => {
    const first = { ...work().activeExecutions[0]!, id: 'a-first' }
    const second = { ...work().activeExecutions[0]!, id: 'b-second' }
    expect(
      stableExecutionOrder([second, first]).map((item) => item.id)
    ).toEqual(['a-first', 'b-second'])
    expect(
      stableExecutionOrder([first, second]).map((item) => item.id)
    ).toEqual(['a-first', 'b-second'])
  })
})
