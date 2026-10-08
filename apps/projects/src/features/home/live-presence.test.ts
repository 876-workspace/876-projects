import { describe, expect, it } from 'vitest'
import {
  activeDeliveryWorkSchema,
  type ActiveDeliveryWork,
} from '@876/projects/contracts'

import {
  activeAgentCount,
  resolveHomePresence,
  sortHomeActiveWork,
} from './live-presence'

function work(overrides: Partial<ActiveDeliveryWork> = {}) {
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
      outcome: null,
      completionSummary: null,
    },
    currentStep: null,
    orchestrator: null,
    activeExecutions: [
      {
        id: 'execution-1',
        role: 'implementer',
        status: 'running',
        modelKey: 'gpt-6-sol',
        rawModelIdentifier: null,
        harnessKey: 'codex-cli',
        routeKey: null,
        startedAt: 900,
        lastActivityAt: 970,
        reportStatus: null,
        harnessSessionId: null,
      },
    ],
    branch: null,
    latestActivity: { type: null, at: 970 },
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
  it('uses activity freshness instead of nonterminal Run status', () => {
    expect(resolveHomePresence(work(), 1000)).toBe('live')
    const staleExecutions = (at: number) => [
      { ...work().activeExecutions[0]!, lastActivityAt: at },
    ]
    expect(
      resolveHomePresence(
        work({
          activeExecutions: staleExecutions(879),
          latestActivity: { type: null, at: 879 },
        }),
        1000
      )
    ).toBe('waiting')
    expect(
      resolveHomePresence(
        work({
          activeExecutions: staleExecutions(99),
          latestActivity: { type: null, at: 99 },
        }),
        1000
      )
    ).toBe('stale')
  })

  it('prioritizes blocked, verifying, and queued semantics', () => {
    expect(resolveHomePresence(work({ blocked: true }), 1000)).toBe('blocked')
    expect(
      resolveHomePresence(
        work({ run: { ...work().run!, status: 'verifying' } }),
        1000
      )
    ).toBe('verifying')
    expect(
      resolveHomePresence(
        work({
          activeExecutions: [
            { ...work().activeExecutions[0]!, status: 'queued' },
          ],
        }),
        1000
      )
    ).toBe('queued')
  })

  it('orders by presence then freshest activity and avoids double-counting the orchestrator', () => {
    const orchestrator = {
      ...work().activeExecutions[0]!,
      role: 'orchestrator' as const,
    }
    const running = work({ orchestrator, activeExecutions: [orchestrator] })
    const waiting = work({
      issue: { ...work().issue, id: 'issue-2', identifier: 'PROJ-2' },
      run: { ...work().run!, id: 'run-2' },
      latestActivity: { type: null, at: 800 },
    })
    expect(activeAgentCount(running)).toBe(1)
    expect(sortHomeActiveWork([waiting, running], 1000)).toEqual([running, waiting])
  })
})
