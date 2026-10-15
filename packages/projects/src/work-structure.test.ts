import { describe, expect, it } from 'vitest'
import {
  canMerge,
  canVerify,
  checkLiveEligibility,
  deriveActivity,
  deriveCurrentPermission,
  deriveGettingReady,
  isActionAuthorized,
  isSemanticStepKind,
  isSemanticTaskClass,
  pillForStepKind,
  selectLiveHeadline,
  type AuthorizationEvent,
} from './work-structure'

function authorizationEvent(
  overrides: Partial<AuthorizationEvent> = {}
): AuthorizationEvent {
  return {
    id: 'auth_1',
    sessionId: 'hses_1',
    at: 1000,
    authorizedActions: ['record'],
    prohibitions: [],
    evidenceQuote: 'Set this up for tracking. Do not implement.',
    source: 'user',
    ...overrides,
  }
}

describe('authorization event log', () => {
  it('derives current permission from the latest dated event', () => {
    const permission = deriveCurrentPermission([
      authorizationEvent({
        id: 'auth_1',
        at: 1000,
        authorizedActions: ['implement', 'verify', 'integrate'],
        prohibitions: ['merge'],
        evidenceQuote: 'Implement it and open a PR, but do not merge.',
      }),
      authorizationEvent({
        id: 'auth_2',
        at: 2000,
        authorizedActions: ['implement', 'verify', 'integrate'],
        prohibitions: [],
        evidenceQuote: 'Looks good. Merge when green.',
      }),
    ])

    expect(permission.authorizedActions).toEqual([
      'implement',
      'verify',
      'integrate',
    ])
    expect(permission.prohibitions).toEqual([])
  })

  it('returns no permission without events', () => {
    expect(deriveCurrentPermission([])).toEqual({
      authorizedActions: [],
      prohibitions: [],
    })
  })

  it('denies prohibited actions even when granted', () => {
    expect(
      isActionAuthorized(
        { authorizedActions: ['integrate'], prohibitions: ['integrate'] },
        'integrate'
      )
    ).toBe(false)
  })

  it('implies verify from implement or fix', () => {
    expect(
      canVerify({ authorizedActions: ['implement'], prohibitions: [] })
    ).toBe(true)
    expect(canVerify({ authorizedActions: ['fix'], prohibitions: [] })).toBe(
      true
    )
    expect(canVerify({ authorizedActions: ['record'], prohibitions: [] })).toBe(
      false
    )
  })

  it('requires integrate without a merge prohibition to merge', () => {
    expect(
      canMerge({ authorizedActions: ['integrate'], prohibitions: [] })
    ).toBe(true)
    expect(
      canMerge({ authorizedActions: ['integrate'], prohibitions: ['merge'] })
    ).toBe(false)
    expect(
      canMerge({ authorizedActions: ['implement'], prohibitions: [] })
    ).toBe(false)
  })
})

describe('Live eligibility', () => {
  it('keeps record-only sessions non-Live', () => {
    expect(
      checkLiveEligibility({ authorizedActions: ['record'], prohibitions: [] })
    ).toEqual({ eligible: false, reason: 'record-only' })
  })

  it('allows substantive planning without an implementation Run', () => {
    expect(
      checkLiveEligibility({ authorizedActions: ['plan'], prohibitions: [] })
    ).toEqual({ eligible: true, requiresRun: false })
    expect(
      checkLiveEligibility({
        authorizedActions: ['investigate'],
        prohibitions: [],
      })
    ).toEqual({ eligible: true, requiresRun: false })
    expect(
      checkLiveEligibility({ authorizedActions: ['review'], prohibitions: [] })
    ).toEqual({ eligible: true, requiresRun: false })
  })

  it('requires a Run for implement and fix', () => {
    expect(
      checkLiveEligibility({
        authorizedActions: ['implement'],
        prohibitions: [],
      })
    ).toEqual({ eligible: true, requiresRun: true })
    expect(
      checkLiveEligibility({ authorizedActions: ['fix'], prohibitions: [] })
    ).toEqual({ eligible: true, requiresRun: true })
  })
})

describe('step kinds and task classes', () => {
  it('recognizes semantic step kinds and legacy structural kinds', () => {
    expect(isSemanticStepKind('implement')).toBe(true)
    expect(isSemanticStepKind('handoff')).toBe(true)
    expect(isSemanticStepKind('group')).toBe(false)
    expect(isSemanticStepKind(null)).toBe(false)
  })

  it('excludes system tasks from semantic progress', () => {
    expect(isSemanticTaskClass('work')).toBe(true)
    expect(isSemanticTaskClass('verification')).toBe(true)
    expect(isSemanticTaskClass('integration')).toBe(true)
    expect(isSemanticTaskClass('system')).toBe(false)
    expect(isSemanticTaskClass(null)).toBe(true)
  })

  it('maps step kinds to activity pills', () => {
    expect(pillForStepKind('fix')).toBe('Applying fixes')
    expect(pillForStepKind('verify')).toBe('Verifying')
    expect(pillForStepKind('group')).toBeNull()
  })
})

describe('derived activity', () => {
  it('prefers GitHub-derived state when authoritative', () => {
    expect(deriveActivity({ github: { checksPending: true } })).toEqual({
      pill: 'Checking CI',
      detail: null,
      github: true,
    })
    expect(
      deriveActivity({
        github: { checksPending: true },
        activeStepKind: 'implement',
      })
    ).toMatchObject({ pill: 'Checking CI', github: true })
  })

  it('falls back from Step to Task to Getting ready to Run', () => {
    expect(
      deriveActivity({
        activeStepKind: 'fix',
        activeStepTitle: 'Apply review findings',
      })
    ).toEqual({
      pill: 'Applying fixes',
      detail: 'Apply review findings',
      github: false,
    })
    expect(
      deriveActivity({ activeTaskActiveForm: 'Mapping Muse tool events' })
    ).toMatchObject({
      pill: 'Implementing',
      detail: 'Mapping Muse tool events',
    })
    expect(deriveActivity({ startupFallback: true })).toMatchObject({
      pill: 'Getting ready',
    })
    expect(deriveActivity({ runStatus: 'verifying' })).toMatchObject({
      pill: 'Verifying',
    })
  })
})

describe('Getting ready derivation', () => {
  const ready = {
    authorizedForSubstantiveWork: true,
    assignmentBound: true,
    sessionStarted: true,
    hasSemanticActivity: false,
    blockedOrLost: false,
  }

  it('shows Getting ready only before semantic activity exists', () => {
    expect(deriveGettingReady(ready)).toBe(true)
    expect(deriveGettingReady({ ...ready, hasSemanticActivity: true })).toBe(
      false
    )
    expect(
      deriveGettingReady({ ...ready, authorizedForSubstantiveWork: false })
    ).toBe(false)
    expect(deriveGettingReady({ ...ready, blockedOrLost: true })).toBe(false)
  })
})

describe('Live headline selection', () => {
  it('prefers the in-progress task activeForm over step and issue titles', () => {
    expect(
      selectLiveHeadline({
        tasks: [
          {
            title: 'Map native Muse event classes',
            activeForm: 'Mapping native Muse event classes',
            status: 'in-progress',
            taskClass: 'work',
          },
        ],
        activeStepTitle: 'Research runtime events',
        issueTitle: 'Show Muse Code sessions accurately in Live View',
      })
    ).toBe('Mapping native Muse event classes')
  })

  it('skips system tasks and falls back to the step title', () => {
    expect(
      selectLiveHeadline({
        tasks: [
          {
            title: 'Verify Live presence',
            status: 'in-progress',
            taskClass: 'system',
          },
        ],
        activeStepTitle: 'Research runtime events',
        issueTitle: 'Show Muse Code sessions accurately in Live View',
      })
    ).toBe('Research runtime events')
  })

  it('skips lint-flagged bookkeeping tasks', () => {
    expect(
      selectLiveHeadline({
        tasks: [
          {
            title: 'Sync Projects task list',
            status: 'in-progress',
            taskClass: 'work',
            lintFlagged: true,
          },
        ],
        issueTitle: 'Show Muse Code sessions accurately in Live View',
      })
    ).toBe('Show Muse Code sessions accurately in Live View')
  })
})
