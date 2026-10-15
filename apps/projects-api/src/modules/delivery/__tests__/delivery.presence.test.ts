import { describe, expect, it } from 'vitest'
import { activeDeliveryWorkSchema } from '@876/projects/contracts'
import type { SerializedRuntimeProjection } from '../../runtime/index.js'
import {
  addExecutionPresence,
  resolveExecutionPresence,
} from '../delivery.presence.js'

describe('execution presence', () => {
  it('requires a running execution and fresh execution or session evidence', () => {
    expect(
      resolveExecutionPresence(
        {
          status: 'running',
          lastActivityAt: 10_000,
          sessionLastSeenAt: null,
          leaseObservedAt: 10_000,
        },
        10_008
      )
    ).toMatchObject({
      state: 'live',
      basis: 'lease',
      ageSeconds: 8,
      expiresAt: 10_090,
    })
    expect(
      resolveExecutionPresence(
        {
          status: 'running',
          lastActivityAt: 10_000,
          sessionLastSeenAt: 10_055,
        },
        10_058
      ).lastActivityAt
    ).toBe(10_055)
    expect(
      resolveExecutionPresence(
        { status: 'queued', lastActivityAt: 10_000, sessionLastSeenAt: 10_058 },
        10_058
      ).state
    ).toBe('offline')
  })

  it.each([
    ['recent', 91],
    ['idle', 301],
    ['stale', 30 * 60 + 1],
  ] as const)(
    'classifies a running execution as %s after %i seconds',
    (expected, age) => {
      expect(
        resolveExecutionPresence(
          {
            status: 'running',
            lastActivityAt: 10_000,
            sessionLastSeenAt: null,
          },
          10_000 + age
        ).state
      ).toBe(expected)
    }
  )
  it('never declares activity-only evidence Live', () => {
    expect(
      resolveExecutionPresence(
        {
          status: 'running',
          lastActivityAt: 10_000,
          sessionLastSeenAt: 10_000,
        },
        10_000
      )
    ).toMatchObject({ state: 'recent', basis: 'activity', expiresAt: null })
  })
  it('shows new server activity separately when a prior native lease has expired', () => {
    expect(
      resolveExecutionPresence(
        {
          status: 'running',
          lastActivityAt: 10_000,
          sessionLastSeenAt: 10_000,
          lastServerActivityAt: 11_000,
          leaseObservedAt: 10_000,
        },
        11_001
      )
    ).toMatchObject({ state: 'recent', basis: 'activity', expiresAt: null })
  })
  it('keeps a four-hour worker live with a fresh lease and expires a crashed worker', () => {
    const execution = {
      status: 'running' as const,
      lastActivityAt: 1,
      sessionLastSeenAt: 14_400,
      leaseObservedAt: 14_400,
    }
    expect(resolveExecutionPresence(execution, 14_490).state).toBe('live')
    expect(resolveExecutionPresence(execution, 14_491).state).toBe('recent')
    expect(resolveExecutionPresence(execution, 16_201).state).toBe('stale')
  })
})

describe('execution display state', () => {
  function workFixture(
    executions: Record<string, unknown>[],
    overrides: Record<string, unknown> = {}
  ) {
    return activeDeliveryWorkSchema.parse({
      object: 'projects.active-delivery-work',
      project: { id: 'prj_1', key: 'PROJ', name: '876 Projects' },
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
      currentStep: null,
      orchestrator: null,
      activeExecutions: executions,
      branch: null,
      latestActivity: { type: null, at: 900 },
      blocked: false,
      ...overrides,
    })
  }

  function executionFixture(overrides: Record<string, unknown> = {}) {
    return {
      id: 'exec_1',
      role: 'implementer',
      status: 'running',
      modelKey: null,
      rawModelIdentifier: 'model',
      harnessKey: 'codex',
      routeKey: null,
      startedAt: 810,
      lastActivityAt: 990,
      reportStatus: null,
      harnessSessionId: 'hses_1',
      sessionStatus: 'active',
      sessionLastSeenAt: 990,
      ...overrides,
    }
  }

  it('attaches a working display state for a live lease', () => {
    const item = addExecutionPresence(
      workFixture([executionFixture({ leaseObservedAt: 990 })]),
      1000
    )
    expect(item.activeExecutions[0].displayState).toMatchObject({
      state: 'working',
      reasonCode: 'lease-live',
    })
  })

  it('attaches quiet for recent activity without a live lease', () => {
    const item = addExecutionPresence(
      workFixture([executionFixture({ leaseObservedAt: null })]),
      1000
    )
    expect(item.activeExecutions[0].displayState).toMatchObject({
      state: 'quiet',
      reasonCode: 'quiet',
    })
  })

  it('attaches lost for an ended session with an open run', () => {
    const item = addExecutionPresence(
      workFixture([
        executionFixture({ leaseObservedAt: null, sessionStatus: 'completed' }),
      ]),
      1000
    )
    expect(item.activeExecutions[0].displayState).toMatchObject({
      state: 'telemetry-lost',
      reasonCode: 'session-ended',
    })
  })

  it('attaches degraded for a fresh adapter failure', () => {
    const item = addExecutionPresence(
      workFixture([
        executionFixture({
          leaseObservedAt: null,
          presenceFailure: { code: 'capability', at: 995 },
        }),
      ]),
      1000
    )
    expect(item.activeExecutions[0].displayState).toMatchObject({
      state: 'telemetry-degraded',
      reasonCode: 'presence-failure-capability',
    })
  })

  function projectionFixture(
    overrides: Partial<SerializedRuntimeProjection> = {}
  ): SerializedRuntimeProjection {
    return {
      object: 'projects.runtime-projection',
      executionId: 'exec_1',
      observerHealth: 'healthy',
      nativeSessionState: null,
      runtimeActivity: 'working',
      currentActivity: 'Running vitest',
      currentActivityAt: 995,
      lastRuntimeEventAt: 995,
      lastMcpActivityAt: null,
      openTurnId: null,
      openTurnStartedAt: null,
      approvalRequestedAt: null,
      approvalDecidedAt: null,
      quotaExhaustedAt: null,
      coverage: { ratio: 0.75, missingClasses: ['muse.quota'] },
      updatedAt: 1000,
      ...overrides,
    }
  }

  it('lets a fresh quota projection beat a live lease', () => {
    const item = addExecutionPresence(
      workFixture([executionFixture({ leaseObservedAt: 990 })]),
      1000,
      {
        paused: false,
        runtimeProjections: new Map([
          ['exec_1', projectionFixture({ quotaExhaustedAt: 995 })],
        ]),
      }
    )
    expect(item.activeExecutions[0].displayState).toMatchObject({
      state: 'quota-exhausted',
    })
  })

  it('lets an undecided approval projection beat runtime activity', () => {
    const item = addExecutionPresence(
      workFixture([executionFixture({ leaseObservedAt: 990 })]),
      1000,
      {
        paused: false,
        runtimeProjections: new Map([
          ['exec_1', projectionFixture({ approvalRequestedAt: 900 })],
        ]),
      }
    )
    expect(item.activeExecutions[0].displayState).toMatchObject({
      state: 'needs-approval',
    })
  })

  it('hands the legacy bridge to an observer-owned projection without fresh proof', () => {
    const item = addExecutionPresence(
      workFixture([executionFixture({ leaseObservedAt: 990 })]),
      1000,
      {
        paused: false,
        runtimeProjections: new Map([
          [
            'exec_1',
            projectionFixture({
              lastRuntimeEventAt: 100,
              currentActivityAt: 100,
            }),
          ],
        ]),
      }
    )
    // Healthy observer, no fresh runtime event: quiet, not lease working.
    expect(item.activeExecutions[0].displayState).toMatchObject({
      state: 'quiet',
    })
  })

  it('ignores an invalid projection health string and keeps the legacy bridge', () => {
    const item = addExecutionPresence(
      workFixture([executionFixture({ leaseObservedAt: 990 })]),
      1000,
      {
        paused: false,
        runtimeProjections: new Map([
          [
            'exec_1',
            projectionFixture({
              observerHealth: 'vibing',
              lastRuntimeEventAt: null,
              currentActivityAt: null,
            }),
          ],
        ]),
      }
    )
    expect(item.activeExecutions[0].displayState).toMatchObject({
      state: 'working',
      reasonCode: 'lease-live',
    })
  })

  it('passes current activity and coverage through from the projection', () => {
    const item = addExecutionPresence(
      workFixture([executionFixture({ leaseObservedAt: 990 })]),
      1000,
      {
        paused: false,
        runtimeProjections: new Map([['exec_1', projectionFixture()]]),
      }
    )
    expect(item.activeExecutions[0].currentActivity).toEqual({
      activity: 'Running vitest',
      at: 995,
    })
    expect(item.activeExecutions[0].runtimeCoverage).toBe(0.75)
  })

  it('nulls activity and coverage without a projection', () => {
    const item = addExecutionPresence(
      workFixture([executionFixture({ leaseObservedAt: 990 })]),
      1000
    )
    expect(item.activeExecutions[0].currentActivity).toBeNull()
    expect(item.activeExecutions[0].runtimeCoverage).toBeNull()
  })

  it('prefers blocked and paused scope state over runtime evidence', () => {
    const blocked = addExecutionPresence(
      workFixture([executionFixture({ leaseObservedAt: 990 })], {
        blocked: true,
      }),
      1000
    )
    expect(blocked.activeExecutions[0].displayState?.state).toBe('blocked')
    const paused = addExecutionPresence(
      workFixture([executionFixture({ leaseObservedAt: 990 })]),
      1000,
      { paused: true }
    )
    expect(paused.activeExecutions[0].displayState?.state).toBe('paused')
  })
})
