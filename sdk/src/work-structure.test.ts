import { describe, expect, it } from 'vitest'
import {
  canMerge,
  canVerify,
  checkWorkAuthorizationEligibility,
  deriveActivity,
  deriveCurrentPermission,
  deriveGettingReady,
  isActionAuthorized,
  isSemanticStepKind,
  isSemanticTaskClass,
  pillForStepKind,
  selectLiveHeadline,
  SEMANTIC_TASK_CLASSES,
  TASK_CLASSES,
  taskClassSchema,
  type AuthorizationEvent,
} from './work-structure.js'

function authorizationEvent(
  overrides: Partial<AuthorizationEvent> = {}
): AuthorizationEvent {
  return {
    id: 'auth_1',
    sessionId: 'hses_1',
    at: 1000,
    authorizedActions: ['record'],
    prohibitions: [],
    revokes: [],
    liftProhibitions: [],
    evidenceQuote: 'Set this up for tracking. Do not implement.',
    source: 'user',
    ...overrides,
  }
}

describe('authorization event log', () => {
  it('retains a merge prohibition across unrelated fix grants', () => {
    const permission = deriveCurrentPermission([
      authorizationEvent({
        authorizedActions: ['implement', 'integrate'],
        prohibitions: ['merge'],
      }),
      authorizationEvent({ at: 2000, authorizedActions: ['fix'] }),
    ])
    expect(permission).toEqual({
      authorizedActions: ['implement', 'integrate', 'fix'],
      prohibitions: ['merge'],
    })
    expect(canMerge(permission)).toBe(false)
  })

  it('revokes grants and respects verify prohibitions', () => {
    expect(
      deriveCurrentPermission([
        authorizationEvent({ authorizedActions: ['implement'] }),
        authorizationEvent({ revokes: ['implement'] }),
      ]).authorizedActions
    ).toEqual(['record'])
    expect(
      canVerify({ authorizedActions: ['implement'], prohibitions: ['verify'] })
    ).toBe(false)
  })

  it('does not admit prohibited implementation to Live', () => {
    expect(
      checkWorkAuthorizationEligibility({
        authorizedActions: ['implement'],
        prohibitions: ['implement'],
      }).eligible
    ).toBe(false)
  })
  it('lifts prohibitions only through an explicit event', () => {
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
        liftProhibitions: ['merge'],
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
      checkWorkAuthorizationEligibility({
        authorizedActions: ['record'],
        prohibitions: [],
      })
    ).toEqual({ eligible: false, reason: 'record-only' })
  })

  it('allows substantive planning without an implementation Run', () => {
    expect(
      checkWorkAuthorizationEligibility({
        authorizedActions: ['plan'],
        prohibitions: [],
      })
    ).toEqual({ eligible: true, requiresRun: false })
    expect(
      checkWorkAuthorizationEligibility({
        authorizedActions: ['investigate'],
        prohibitions: [],
      })
    ).toEqual({ eligible: true, requiresRun: false })
    expect(
      checkWorkAuthorizationEligibility({
        authorizedActions: ['review'],
        prohibitions: [],
      })
    ).toEqual({ eligible: true, requiresRun: false })
  })

  it('requires a Run for implement and fix', () => {
    expect(
      checkWorkAuthorizationEligibility({
        authorizedActions: ['implement'],
        prohibitions: [],
      })
    ).toEqual({ eligible: true, requiresRun: true })
    expect(
      checkWorkAuthorizationEligibility({
        authorizedActions: ['fix'],
        prohibitions: [],
      })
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

  it('excludes system tasks from semantic progress and includes correction', () => {
    expect(TASK_CLASSES).toContain('correction')
    expect(taskClassSchema.safeParse('correction').success).toBe(true)
    expect(SEMANTIC_TASK_CLASSES).toContain('correction')
    expect(isSemanticTaskClass('work')).toBe(true)
    expect(isSemanticTaskClass('verification')).toBe(true)
    expect(isSemanticTaskClass('integration')).toBe(true)
    expect(isSemanticTaskClass('correction')).toBe(true)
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
  it.each([
    ['work', 'Implementing'],
    ['verification', 'Verifying'],
    ['integration', 'Integrating'],
  ] as const)('derives %s Task activity', (activeTaskClass, pill) => {
    expect(
      deriveActivity({
        activeTaskClass,
        activeTaskActiveForm: 'Checking the runtime',
      }).pill
    ).toBe(pill)
  })

  it('keeps dependency blocking separate from GitHub review evidence', () => {
    expect(deriveActivity({ runStatus: 'blocked' }).pill).toBe('Blocked')
  })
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
