import { describe, expect, it } from 'vitest'
import {
  activeDeliveryWorkSchema,
  type ActiveDeliveryWork,
} from '@876/projects/contracts'

import {
  activeAgentCount,
  executionTopologyLabel,
  isLiveHomeWork,
  liveHomeWork,
  resolveHomePresence,
  sortHomeActiveWork,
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

  it('excludes an item whose published live presence has expired', () => {
    const expired = work({
      presence: { ...work().presence!, expiresAt: 999 },
    })

    expect(isLiveHomeWork(expired, 1000)).toBe(false)
    expect(liveHomeWork([expired], 1000)).toEqual([])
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

  it('uses topology-specific labels and identifies Run-local work as steps', () => {
    const direct = work()
    expect(executionTopologyLabel(direct, 1000)).toBe('Direct · Run #1')

    const singleStep = work({
      run: { ...work().run!, executionPattern: 'orchestrated' },
      currentStep: {
        id: 'step-1',
        key: 'api',
        title: 'API implementation',
        status: 'running',
      },
      stepProgress: { currentIndex: 1, total: 1 },
    })
    expect(executionTopologyLabel(singleStep, 1000)).toBe('Orchestrated')

    const milestoned = work({
      run: { ...work().run!, executionPattern: 'orchestrated' },
      currentStep: {
        id: 'step-2',
        key: 'ui',
        title: 'Home UI',
        status: 'running',
      },
      stepProgress: { currentIndex: 2, total: 5 },
    })
    expect(executionTopologyLabel(milestoned, 1000)).toBe(
      'Orchestrated · Step 2 of 5 · Home UI'
    )

    const parallel = work({
      run: { ...work().run!, executionPattern: 'parallel' },
    })
    expect(executionTopologyLabel(parallel, 1000)).toBe('Parallel · 1 worker')
  })

  it('shows every child agent without listing the orchestrator twice', () => {
    const orchestrator = {
      ...work().activeExecutions[0]!,
      id: 'orchestrator-1',
      role: 'orchestrator' as const,
    }
    const children = [
      { ...work().activeExecutions[0]!, id: 'child-1' },
      { ...work().activeExecutions[0]!, id: 'child-2' },
      { ...work().activeExecutions[0]!, id: 'child-3' },
      { ...work().activeExecutions[0]!, id: 'child-4' },
    ]
    const item = work({
      run: { ...work().run!, executionPattern: 'orchestrated' },
      orchestrator,
      activeExecutions: [orchestrator, ...children],
    })

    expect(subAgents(item)).toEqual(children)
  })
})
