import { describe, expect, it } from 'vitest'
import type { ActiveDeliveryScope } from '@/types/active-delivery-stream'
import {
  activeDeliveryScopeKey,
  diffActiveDeliveryScopes,
  indexActiveDeliveryScopes,
} from './active-delivery-diff'

function scope(
  overrides: Partial<ActiveDeliveryScope> = {}
): ActiveDeliveryScope {
  return {
    object: 'active-delivery-scope',
    scope: {
      kind: 'milestone',
      id: 'milestone_1',
      key: 'PROJ-PH1',
      title: 'V1',
      status: 'active',
    },
    project: { id: 'project_1', key: 'PROJ', name: '876 Projects' },
    deliveryState: 'active',
    presence: {
      state: 'offline',
      liveAgentCount: 0,
      liveRunCount: 0,
      lastActivityAt: null,
    },
    progress: {
      issueTotal: 2,
      issueCompleted: 0,
      issueActive: 1,
      issueBlocked: 0,
      percent: 0,
    },
    currentWork: [],
    currentWorkHasMore: false,
    lastCompletedIssue: null,
    nextIssue: null,
    cycle: null,
    latestActivityAt: null,
    ...overrides,
  }
}

describe('ActiveDeliveryScope diff', () => {
  it('uses a stable kind and scope identity across child Issue transitions', () => {
    expect(activeDeliveryScopeKey(scope().scope)).toBe('milestone:milestone_1')
    const previous = indexActiveDeliveryScopes([scope()])
    const nextScope = scope({
      progress: {
        issueTotal: 2,
        issueCompleted: 1,
        issueActive: 0,
        issueBlocked: 0,
        percent: 50,
      },
      lastCompletedIssue: {
        id: 'issue_a',
        identifier: 'PROJ-1',
        title: 'A',
        completedAt: 1,
      },
      nextIssue: {
        id: 'issue_b',
        identifier: 'PROJ-2',
        title: 'B',
        status: 'todo',
        priority: 'high',
      },
      deliveryState: 'waiting',
    })
    const result = diffActiveDeliveryScopes(previous, [nextScope])

    expect(result.deltas).toEqual([{ type: 'upsert', scope: nextScope }])
    expect(result.deltas).not.toContainEqual({
      type: 'remove',
      key: 'milestone:milestone_1',
    })
  })

  it('does not upsert when only nested execution presence age changes', () => {
    const work = {
      object: 'projects.active-delivery-work' as const,
      issue: {
        id: 'issue_1',
        identifier: 'PROJ-1',
        title: 'A',
        status: 'in_progress',
        assigneeUserId: null,
      },
      project: { id: 'project_1', key: 'PROJ', name: '876 Projects' },
      milestone: null,
      cycle: null,
      run: null,
      currentStep: null,
      orchestrator: null,
      activeExecutions: [],
      briefs: [],
      presence: {
        state: 'live' as const,
        lastActivityAt: 10,
        ageSeconds: 1,
        expiresAt: 70,
      },
      branch: null,
      latestActivity: { type: null, at: 10 },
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
      softwareEntities: [],
    }
    const first = scope({ currentWork: [work] })
    const later = scope({
      currentWork: [{ ...work, presence: { ...work.presence, ageSeconds: 2 } }],
    })

    expect(
      diffActiveDeliveryScopes(indexActiveDeliveryScopes([first]), [later])
        .deltas
    ).toEqual([])
  })

  it('does not emit changes for an unchanged scope and emits a remove only when its key disappears', () => {
    const current = scope()
    const previous = indexActiveDeliveryScopes([current])
    expect(diffActiveDeliveryScopes(previous, [current]).deltas).toEqual([])
    expect(diffActiveDeliveryScopes(previous, []).deltas).toEqual([
      { type: 'remove', key: 'milestone:milestone_1' },
    ])
  })
})
