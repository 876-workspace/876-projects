import { expect, it } from 'vitest'
import {
  activeDeliveryScopeSchema,
  activeDeliveryWorkSchema,
} from '@876/projects/contracts'
import { decorateScope } from '../delivery.live-projection.js'

function fixture() {
  const project = { id: 'prj_1', key: 'PROJ', name: '876 Projects' }
  const work = activeDeliveryWorkSchema.parse({
    object: 'projects.active-delivery-work',
    project,
    issue: {
      id: 'iss_1',
      identifier: 'PROJ-1',
      title: 'Work',
      summary: null,
      status: 'in-progress',
      assigneeUserId: null,
    },
    run: {
      id: 'run_1',
      number: 1,
      title: 'Work',
      status: 'implementing',
      strategy: 'direct',
      startedAt: 800,
    },
    currentStep: {
      id: 'step_1',
      key: 'implement',
      title: 'Implement',
      status: 'running',
      startedAt: 850,
    },
    orchestrator: null,
    activeExecutions: [
      {
        id: 'exec_1',
        role: 'implementer',
        status: 'running',
        modelKey: null,
        rawModelIdentifier: 'gpt-6.1-sol',
        harnessKey: 'codex',
        routeKey: null,
        startedAt: 810,
        lastActivityAt: 900,
        reportStatus: null,
        leaseObservedAt: 990,
        presence: {
          state: 'live',
          basis: 'lease',
          lastActivityAt: 990,
          ageSeconds: 10,
          expiresAt: 1080,
        },
      },
    ],
    branch: null,
    latestActivity: { type: 'task.status-changed', at: 900 },
    meaningfulActivityAt: 900,
    blocked: false,
    taskPreview: {
      current: [
        {
          id: 'task_1',
          title: 'Current',
          status: 'in-progress',
          startedAt: 870,
          completedAt: null,
        },
      ],
      upcoming: [],
      recent: [],
    },
  })
  const scope = activeDeliveryScopeSchema.parse({
    object: 'active-delivery-scope',
    scope: { kind: 'issue', id: 'iss_1', identifier: 'PROJ-1', title: 'Work' },
    project,
    summary: null,
    deliveryState: 'active',
    presence: {
      state: 'live',
      liveAgentCount: 1,
      liveRunCount: 1,
      lastActivityAt: 990,
    },
    progress: {
      issueTotal: 1,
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
    latestActivityAt: 900,
  })
  return { work, scope }
}

it('retains recent server activity below Live without resetting meaningful-work clocks', () => {
  const { work, scope } = fixture()
  const now = 100_000
  const execution = work.activeExecutions[0]!
  execution.lastServerActivityAt = now
  execution.leaseObservedAt = 990
  execution.presence = {
    state: 'recent',
    basis: 'activity',
    lastActivityAt: now,
    ageSeconds: 0,
    expiresAt: null,
  }
  const { classification } = decorateScope(scope, [work], now)
  expect(classification).toMatchObject({
    state: 'needs-attention',
    homeVisible: true,
  })
  expect(scope.presence.liveAgentCount).toBe(0)
  expect(scope.clocks?.lastMeaningfulActivityAt).toBe(900)
})

it('shows a finished Run inside an open Milestone as recently completed', () => {
  const { work, scope } = fixture()
  scope.scope = {
    kind: 'milestone',
    id: 'milestone',
    key: 'release',
    title: 'Release',
    status: 'open',
  }
  work.run!.status = 'completed'
  work.run!.result = 'completed'
  work.run!.completedAt = 900
  work.activeExecutions[0]!.status = 'completed'
  const result = decorateScope(scope, [work], 1000)
  expect(result.scope.lifecycle!.state).toBe('completed-recently')
  expect(result.scope.scope).toMatchObject({ status: 'open' })
  expect(result.scope.presence.liveAgentCount).toBe(0)
})

it('lease renewals do not reset work, execution or meaningful-activity clocks', () => {
  const { work, scope } = fixture()
  const first = decorateScope(
    structuredClone(scope),
    [structuredClone(work)],
    1000
  ).scope
  work.activeExecutions[0]!.leaseObservedAt = 1015
  work.activeExecutions[0]!.presence!.lastActivityAt = 1015
  work.activeExecutions[0]!.presence!.expiresAt = 1105
  const next = decorateScope(scope, [work], 1020).scope
  expect(first.clocks).toEqual({
    liveSince: 810,
    currentWorkStartedAt: 870,
    lastMeaningfulActivityAt: 900,
  })
  expect(next.clocks).toEqual(first.clocks)
  expect(next.signal).toEqual({ state: 'live', lastSeenAt: 1015 })
  expect(next.summary).toBeNull()
  expect(next.lifecycle!.lastActivityAt).toBe(900)
})

it('uses step then run start when there is no active task and distinguishes stale from lost', () => {
  const { work, scope } = fixture()
  work.taskPreview!.current = []
  work.activeExecutions[0]!.presence!.state = 'stale'
  const stale = decorateScope(
    structuredClone(scope),
    [structuredClone(work)],
    1100
  ).scope
  expect(stale.signal!.state).toBe('stale')
  expect(stale.clocks!.currentWorkStartedAt).toBe(850)
  work.currentStep = null
  const lost = decorateScope(scope, [work], 1200).scope
  expect(lost.signal!.state).toBe('lost')
  expect(lost.clocks!.currentWorkStartedAt).toBe(800)
  expect(lost.clocks!.lastMeaningfulActivityAt).toBe(900)
})
