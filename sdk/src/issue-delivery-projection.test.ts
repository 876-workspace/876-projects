import { describe, expect, it } from 'vitest'

import {
  deriveIssueDeliveryProjection,
  issueDeliveryProjectionSchema,
  matchUnattributedCommits,
  type DeliveryProjectionInput,
} from './issue-delivery-projection.js'

function baseInput(overrides: Partial<DeliveryProjectionInput> = {}) {
  return {
    issueId: 'iss_1',
    identifier: 'PROJ-1',
    workflowState: 'todo',
    runs: [],
    pullRequests: [],
    checks: [],
    tasks: [],
    criteria: [],
    reportsPresent: false,
    executionsPerRun: [],
    commits: [],
    attributedShas: [],
    ...overrides,
  } satisfies DeliveryProjectionInput
}

describe('deriveIssueDeliveryProjection', () => {
  it('projects an untouched issue as not-started with no drift', () => {
    const projection = deriveIssueDeliveryProjection(baseInput())

    expect(projection).toEqual({
      issueId: 'iss_1',
      identifier: 'PROJ-1',
      workflowState: 'todo',
      deliveryState: 'not-started',
      evidence: {
        activeRunIds: [],
        completedRunIds: [],
        openPullRequests: [],
        mergedPullRequests: [],
        verificationPassed: 0,
        verificationFailed: 0,
        semanticTasksPending: 0,
        semanticTasksCompleted: 0,
        reportsPresent: false,
      },
      acceptance: {
        declared: false,
        requiredVerifications: [],
        satisfied: false,
      },
      scope: [],
      unattributed: [],
      attributionStatus: 'available',
      drift: null,
    })
    expect(projection.recommendedTransition).toBeUndefined()
    expect(() => issueDeliveryProjectionSchema.parse(projection)).not.toThrow()
  })

  it('flags a stale issue behind its delivery evidence', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        runs: [
          {
            id: 'run_1',
            status: 'completed',
            result: 'completed',
            targets: ['apps/api'],
          },
        ],
        pullRequests: [{ url: 'https://example.test/pr/1', state: 'merged' }],
        checks: [{ name: 'unit', status: 'passed' }],
        tasks: [{ status: 'completed' }],
        criteria: [{ status: 'passed' }],
        reportsPresent: true,
      })
    )

    expect(projection.deliveryState).toBe('completed-evidence')
    expect(projection.drift).toBe('workflow-behind-delivery')
    expect(projection.recommendedTransition).toEqual({
      from: 'todo',
      to: 'done',
      reasonCode: 'evidence-complete',
    })
    expect(projection.acceptance).toEqual({
      declared: true,
      requiredVerifications: [],
      satisfied: true,
    })
  })

  it('recommends done without acceptance declared but never auto-closes', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        runs: [
          {
            id: 'run_1',
            status: 'completed',
            result: 'completed',
            targets: [],
          },
        ],
      })
    )

    expect(projection.deliveryState).toBe('completed-evidence')
    expect(projection.recommendedTransition).toEqual({
      from: 'todo',
      to: 'done',
      reasonCode: 'evidence-complete-acceptance-undeclared',
    })
    expect(projection.acceptance.declared).toBe(false)
  })

  it('treats a merged PR alone as evidence that only recommends', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        pullRequests: [{ url: 'https://example.test/pr/9', state: 'merged' }],
      })
    )

    expect(projection.deliveryState).toBe('completed-evidence')
    expect(projection.drift).toBe('workflow-behind-delivery')
    expect(projection.recommendedTransition?.reasonCode).toBe(
      'evidence-complete-acceptance-undeclared'
    )
  })

  it('moves an issue with an active run toward in-progress', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        runs: [{ id: 'run_1', status: 'implementing', targets: [] }],
        tasks: [{ status: 'in-progress' }],
        executionsPerRun: [{ runId: 'run_1', count: 1 }],
      })
    )

    expect(projection.deliveryState).toBe('active')
    expect(projection.drift).toBe('workflow-behind-delivery')
    expect(projection.recommendedTransition).toEqual({
      from: 'todo',
      to: 'in-progress',
      reasonCode: 'run-started',
    })
  })

  it('keeps a healthy in-progress issue drift-free', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        workflowState: 'in-progress',
        runs: [{ id: 'run_1', status: 'implementing', targets: ['apps/api'] }],
        tasks: [{ status: 'in-progress' }],
        executionsPerRun: [{ runId: 'run_1', count: 1 }],
      })
    )

    expect(projection.deliveryState).toBe('active')
    expect(projection.drift).toBeNull()
    expect(projection.recommendedTransition).toBeUndefined()
    expect(projection.scope).toEqual(['apps/api'])
  })

  it('surfaces verification separately from workflow state', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        workflowState: 'in-progress',
        runs: [{ id: 'run_1', status: 'verifying', targets: [] }],
        tasks: [{ status: 'completed' }],
        checks: [{ name: 'unit', status: 'pending' }],
        executionsPerRun: [{ runId: 'run_1', count: 1 }],
      })
    )

    expect(projection.deliveryState).toBe('verifying')
    expect(projection.drift).toBeNull()
    expect(projection.recommendedTransition).toEqual({
      from: 'in-progress',
      to: 'in-review',
      reasonCode: 'verification-started',
    })
  })

  it('marks active work with no tracking footprint as degraded', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        runs: [{ id: 'run_1', status: 'implementing', targets: [] }],
        executionsPerRun: [{ runId: 'run_1', count: 1 }],
      })
    )

    expect(projection.deliveryState).toBe('tracking-degraded')
    expect(projection.drift).toBe('workflow-behind-delivery')
  })

  it('marks failed work with no active runs as blocked without drift', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        runs: [{ id: 'run_1', status: 'failed', targets: [] }],
        checks: [
          { name: 'unit', status: 'failed' },
          { name: 'unit', status: 'failed' },
          { name: 'lint', status: 'passed' },
        ],
      })
    )

    expect(projection.deliveryState).toBe('blocked')
    expect(projection.drift).toBeNull()
    expect(projection.acceptance.requiredVerifications).toEqual(['unit'])
    expect(projection.evidence.verificationFailed).toBe(2)
    expect(projection.recommendedTransition).toBeUndefined()
  })

  it('flags stale tasks when terminal evidence exists but work items stay open', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        workflowState: 'in-progress',
        runs: [
          {
            id: 'run_1',
            status: 'completed',
            result: 'completed',
            targets: [],
          },
        ],
        tasks: [{ status: 'pending' }, { status: 'completed' }],
      })
    )

    expect(projection.deliveryState).toBe('blocked')
    expect(projection.drift).toBe('task-state-stale')
    expect(projection.recommendedTransition).toBeUndefined()
  })

  it('flags active runs with no executions as missing runtime tracking', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        workflowState: 'in-progress',
        runs: [{ id: 'run_1', status: 'implementing', targets: [] }],
        tasks: [{ status: 'in-progress' }],
        executionsPerRun: [{ runId: 'run_1', count: 0 }],
      })
    )

    expect(projection.deliveryState).toBe('active')
    expect(projection.drift).toBe('missing-runtime-tracking')
  })

  it('flags workflow ahead of evidence when status claims progress without any', () => {
    const done = deriveIssueDeliveryProjection(
      baseInput({ workflowState: 'done' })
    )
    expect(done.deliveryState).toBe('not-started')
    expect(done.drift).toBe('workflow-ahead-of-evidence')
    expect(done.recommendedTransition).toBeUndefined()

    const canceled = deriveIssueDeliveryProjection(
      baseInput({ workflowState: 'canceled' })
    )
    expect(canceled.drift).toBeNull()
  })

  it('never drives drift or transitions from unknown workflow states', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        workflowState: 'awaiting-qa',
        runs: [
          {
            id: 'run_1',
            status: 'completed',
            result: 'completed',
            targets: [],
          },
        ],
      })
    )

    expect(projection.deliveryState).toBe('completed-evidence')
    expect(projection.drift).toBeNull()
    expect(projection.recommendedTransition).toBeUndefined()
  })

  it('counts open pull requests with unknown state as unresolved', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        workflowState: 'in-progress',
        pullRequests: [
          { url: 'https://example.test/pr/1', state: null },
          { url: 'https://example.test/pr/2', state: 'open' },
          { url: 'https://example.test/pr/3', state: 'closed' },
        ],
      })
    )

    expect(projection.evidence.openPullRequests).toEqual([
      'https://example.test/pr/1',
      'https://example.test/pr/2',
    ])
    expect(projection.deliveryState).toBe('active')
  })

  it.each(['pending', 'failed'])(
    'does not recommend completion with %s acceptance criteria',
    (status) => {
      const projection = deriveIssueDeliveryProjection(
        baseInput({
          pullRequests: [{ url: 'https://example.test/pr/1', state: 'merged' }],
          criteria: [{ status }],
        })
      )
      expect(projection.acceptance.satisfied).toBe(false)
      expect(projection.deliveryState).not.toBe('completed-evidence')
      expect(projection.recommendedTransition).toBeUndefined()
    }
  )

  it('does not let an older merge hide current verification or an open PR', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        runs: [{ id: 'new-run', status: 'verifying', targets: [] }],
        pullRequests: [
          { url: 'https://example.test/pr/1', state: 'merged' },
          { url: 'https://example.test/pr/2', state: 'open' },
        ],
      })
    )
    expect(projection.deliveryState).toBe('verifying')
    expect(projection.recommendedTransition?.to).not.toBe('done')
  })

  it('does not infer completion while checks are pending', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        pullRequests: [{ url: 'https://example.test/pr/1', state: 'merged' }],
        checks: [{ name: 'release', status: 'pending' }],
      })
    )
    expect(projection.deliveryState).not.toBe('completed-evidence')
    expect(projection.recommendedTransition).toBeUndefined()
  })

  it.each(['partial', 'failed', 'blocked', null])(
    'does not treat a terminated Run with result %s as completed evidence',
    (result) => {
      const projection = deriveIssueDeliveryProjection(
        baseInput({
          runs: [{ id: 'run_1', status: 'completed', result, targets: [] }],
        })
      )
      expect(projection.deliveryState).not.toBe('completed-evidence')
      expect(projection.recommendedTransition).toBeUndefined()
    }
  )

  it('excludes system tasks from semantic progress and completion gates while counting correction tasks', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        pullRequests: [{ url: 'https://example.test/pr/1', state: 'merged' }],
        tasks: [
          { status: 'pending', taskClass: 'system' },
          { status: 'completed', taskClass: 'system' },
          { status: 'completed', taskClass: 'work' },
          { status: 'completed', taskClass: 'correction' },
        ],
      })
    )
    expect(projection.evidence.semanticTasksPending).toBe(0)
    expect(projection.evidence.semanticTasksCompleted).toBe(2)
    expect(projection.deliveryState).toBe('completed-evidence')
  })

  it('shows a blocked Run as blocked rather than active', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        runs: [{ id: 'run_1', status: 'blocked', targets: [] }],
        tasks: [{ status: 'blocked' }],
      })
    )
    expect(projection.deliveryState).toBe('blocked')
  })

  it('flags a done workflow with unresolved work as ahead of evidence', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        workflowState: 'done',
        runs: [{ id: 'run_1', status: 'implementing', targets: [] }],
        tasks: [{ status: 'in-progress' }],
      })
    )
    expect(projection.drift).toBe('workflow-ahead-of-evidence')
    expect(projection.recommendedTransition).toBeUndefined()
  })

  it('distinguishes unavailable attribution evidence from an empty scan', () => {
    expect(
      deriveIssueDeliveryProjection(baseInput({ commits: null }))
        .attributionStatus
    ).toBe('unavailable')
    expect(deriveIssueDeliveryProjection(baseInput()).attributionStatus).toBe(
      'available'
    )
  })
})

describe('matchUnattributedCommits', () => {
  const commits = [
    {
      sha: 'aaa',
      paths: ['apps/api/src/routes.ts'],
      repository: 'repo_1',
      url: null,
    },
    {
      sha: 'bbb',
      paths: ['apps/web/src/page.tsx'],
      repository: 'repo_1',
      url: null,
    },
    {
      sha: 'ccc',
      paths: ['apps/apiary/keep.ts'],
      repository: 'repo_1',
      url: null,
    },
  ]

  it('matches paths under declared scope with segment boundaries', () => {
    expect(matchUnattributedCommits(['apps/api'], commits, [])).toEqual([
      commits[0],
    ])
  })

  it('excludes already attributed revisions', () => {
    expect(
      matchUnattributedCommits(['apps'], commits, ['aaa', 'bbb', 'ccc'])
    ).toEqual([])
  })

  it('returns no candidates without declared scope', () => {
    expect(matchUnattributedCommits([], commits, [])).toEqual([])
  })

  it('surfaces scope matches as attribution-gap drift', () => {
    const projection = deriveIssueDeliveryProjection(
      baseInput({
        workflowState: 'in-progress',
        runs: [{ id: 'run_1', status: 'implementing', targets: ['apps/api'] }],
        tasks: [{ status: 'in-progress' }],
        executionsPerRun: [{ runId: 'run_1', count: 1 }],
        commits,
        attributedShas: [],
      })
    )

    expect(projection.unattributed).toEqual([commits[0]])
    expect(projection.drift).toBe('attribution-gap')
  })
})
