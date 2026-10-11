import { describe, expect, it } from 'vitest'
import {
  activeDeliveryScopeIdentitySchema,
  activeDeliveryScopeKindSchema,
  activeDeliveryScopeSchema,
  activeDeliveryScopeKey,
  resolveActiveDeliveryScope,
} from './active-delivery-scope'

const issue = { id: 'iss_1', identifier: 'PROJ-1', title: 'Implement scope' }
const activePhase = {
  id: 'mil_1',
  key: 'realtime-v1',
  title: 'Realtime V1',
  status: 'active',
  incompleteIssueCount: 4,
  issueCount: 4,
  hasStartedIssue: true,
  hasNonterminalRun: true,
  hasRecentCompletionActivity: false,
}
const cycle = {
  id: 'cyc_1',
  number: 42,
  title: 'October Cycle',
  startsAt: 1_791_504_000,
  endsAt: 1_792_108_800,
}

describe('ActiveDeliveryScope contracts', () => {
  it('limits scope kinds to phase, cycle, and issue', () => {
    expect(activeDeliveryScopeKindSchema.options).toEqual([
      'phase',
      'cycle',
      'issue',
    ])
    expect(() =>
      activeDeliveryScopeIdentitySchema.parse({
        kind: 'project',
        id: 'prj_1',
      })
    ).toThrow()
  })

  it('rejects unknown top-level fields in the shared aggregate', () => {
    expect(() =>
      activeDeliveryScopeSchema.parse({
        object: 'active-delivery-scope',
        scope: { kind: 'issue', ...issue },
        project: { id: 'prj_1', key: 'PROJ', name: '876 Projects' },
        deliveryState: 'waiting',
        presence: {
          state: 'offline',
          liveAgentCount: 0,
          liveRunCount: 0,
          lastActivityAt: null,
        },
        progress: {
          issueTotal: 1,
          issueCompleted: 0,
          issueActive: 0,
          issueBlocked: 0,
          percent: 0,
        },
        currentWork: [],
        currentWorkHasMore: false,
        lastCompletedIssue: null,
        nextIssue: null,
        cycle: null,
        latestActivityAt: null,
        fullDescription: 'not part of the bounded aggregate',
      })
    ).toThrow()
  })

  it('accepts an active scope with no live presence without conflating the states', () => {
    const scope = activeDeliveryScopeSchema.parse({
      object: 'active-delivery-scope',
      scope: {
        kind: 'phase',
        id: 'mil_1',
        key: 'realtime-v1',
        title: 'Realtime V1',
        status: 'active',
      },
      project: { id: 'prj_1', key: 'PROJ', name: '876 Projects' },
      deliveryState: 'waiting',
      presence: {
        state: 'offline',
        liveAgentCount: 0,
        liveRunCount: 0,
        lastActivityAt: null,
      },
      progress: {
        issueTotal: 4,
        issueCompleted: 2,
        issueActive: 0,
        issueBlocked: 0,
        percent: 50,
      },
      currentWork: [],
      currentWorkHasMore: false,
      lastCompletedIssue: null,
      nextIssue: null,
      cycle: null,
      latestActivityAt: null,
    })

    expect(scope.deliveryState).toBe('waiting')
    expect(scope.presence.state).toBe('offline')
    expect(scope.progress.percent).toBe(50)
  })
})

describe('resolveActiveDeliveryScope', () => {
  it('uses an Issue scope for a single-issue Phase', () => {
    expect(resolveActiveDeliveryScope({ issue, phase: { ...activePhase, issueCount: 1 }, cycle: null, cycleDeliveryFocus: false }).kind).toBe('issue')
  })
  it('prefers an active Phase over Cycle membership', () => {
    expect(
      resolveActiveDeliveryScope({
        issue,
        phase: activePhase,
        cycle,
        cycleDeliveryFocus: true,
      })
    ).toEqual({
      kind: 'phase',
      id: 'mil_1',
      key: 'realtime-v1',
      title: 'Realtime V1',
      status: 'active',
    })
  })

  it('uses explicit Cycle delivery focus only when no active Phase exists', () => {
    expect(
      resolveActiveDeliveryScope({
        issue,
        phase: null,
        cycle,
        cycleDeliveryFocus: true,
      })
    ).toEqual({
      kind: 'cycle',
      id: 'cyc_1',
      number: 42,
      title: 'October Cycle',
      startsAt: cycle.startsAt,
      endsAt: cycle.endsAt,
    })
  })

  it('does not promote Cycle membership without explicit delivery focus', () => {
    expect(
      resolveActiveDeliveryScope({
        issue,
        phase: null,
        cycle,
        cycleDeliveryFocus: false,
      })
    ).toEqual({ kind: 'issue', ...issue })
  })

  it('uses active Phase compatibility only for open Phases with incomplete work and evidence', () => {
    expect(
      resolveActiveDeliveryScope({
        issue,
        phase: { ...activePhase, status: 'open' },
        cycle: null,
        cycleDeliveryFocus: false,
      }).kind
    ).toBe('phase')

    expect(
      resolveActiveDeliveryScope({
        issue,
        phase: {
          ...activePhase,
          status: 'open',
          hasStartedIssue: false,
          hasNonterminalRun: false,
        },
        cycle: null,
        cycleDeliveryFocus: false,
      }).kind
    ).toBe('issue')
  })

  it('keeps a paused Phase visible and excludes a completed Phase from Phase scope', () => {
    expect(
      resolveActiveDeliveryScope({
        issue,
        phase: { ...activePhase, status: 'paused' },
        cycle,
        cycleDeliveryFocus: false,
      }).kind
    ).toBe('phase')

    expect(
      resolveActiveDeliveryScope({
        issue,
        phase: { ...activePhase, status: 'completed' },
        cycle: null,
        cycleDeliveryFocus: false,
      })
    ).toEqual({ kind: 'issue', ...issue })
  })

  it('uses kind and ID as a stable scope key', () => {
    expect(activeDeliveryScopeKey({ kind: 'phase', id: 'mil_1' })).toBe(
      'phase:mil_1'
    )
  })
})
