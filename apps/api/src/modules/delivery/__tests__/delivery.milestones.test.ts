import { describe, expect, it, vi } from 'vitest'

vi.mock('../../run-tasks/index.js', () => ({ listRunPlanEvidence: vi.fn() }))
vi.mock('../../development-links/index.js', () => ({
  listRunDevelopmentEvidence: vi.fn(),
}))
vi.mock('../../tenants/index.js', () => ({ resolveOrganizationId: vi.fn() }))
vi.mock('../delivery.milestone-repository.js', () => ({
  listRunExecutionEvidence: vi.fn(),
  listRunReportEvidence: vi.fn(),
}))
import { deriveRunMilestones } from '../delivery.milestone-service.js'
import { listRunPlanEvidence } from '../../run-tasks/index.js'
import { listRunDevelopmentEvidence } from '../../development-links/index.js'
import { resolveOrganizationId } from '../../tenants/index.js'
import {
  listRunExecutionEvidence,
  listRunReportEvidence,
} from '../delivery.milestone-repository.js'

type Evidence = Parameters<typeof deriveRunMilestones>[2]
const empty = (): Evidence => ({
  tasks: [],
  executions: [],
  reports: [],
  links: [],
})
const report = (
  extra: Partial<Evidence['reports'][number]> = {}
): Evidence['reports'][number] => ({
  id: 'report',
  kind: 'verification',
  status: 'final',
  result: 'completed',
  submittedAt: 30n,
  finalizedAt: 40n,
  executionId: 'worker',
  execution: { runId: 'run' },
  ...extra,
})
const link = (
  extra: Partial<Evidence['links'][number]> = {}
): Evidence['links'][number] => ({
  id: 'link',
  kind: 'pull-request',
  state: 'open',
  runId: 'run',
  executionId: null,
  url: 'https://github.com/org/repo/pull/1',
  createdAt: 50n,
  updatedAt: 60n,
  ...extra,
})
const derive = (evidence: Partial<Evidence> = {}) =>
  deriveRunMilestones('org', ['run'], { ...empty(), ...evidence }).get('run')!

describe('earned Run milestones', () => {
  it('uses the first task attempt attributed to this Run as plan evidence', () => {
    expect(
      derive({
        tasks: [
          { runId: 'run', taskId: 'second', createdAt: 20n },
          { runId: 'run', taskId: 'first', createdAt: 10n },
          { runId: 'other', taskId: 'foreign', createdAt: 1n },
        ],
      })
    ).toEqual([
      {
        kind: 'plan-posted',
        at: 10,
        source: {
          type: 'run-task',
          id: 'first',
          url: '/v1/organizations/org/delivery/tasks/first',
        },
      },
    ])
  })
  it('requires a started child Execution for worker launched', () => {
    const executions: Evidence['executions'] = [
      { id: 'root', runId: 'run', parentExecutionId: null, startedAt: 1n },
      {
        id: 'queued',
        runId: 'run',
        parentExecutionId: 'root',
        startedAt: null,
      },
      { id: 'worker', runId: 'run', parentExecutionId: 'root', startedAt: 20n },
    ]
    expect(derive({ executions })).toEqual([
      {
        kind: 'worker-launched',
        at: 20,
        source: {
          type: 'execution',
          id: 'worker',
          url: '/v1/organizations/org/delivery/executions/worker',
        },
      },
    ])
  })
  it('links report filed to its report record and submission time', () => {
    expect(derive({ reports: [report({ kind: 'implementation' })] })).toEqual([
      {
        kind: 'report-filed',
        at: 30,
        source: {
          type: 'execution-report',
          id: 'report',
          url: '/v1/organizations/org/delivery/reports/report',
        },
      },
    ])
  })
  it.each([
    ['completed', 'verification-passed'],
    ['failed', 'verification-failed'],
  ] as const)(
    'derives %s verification only from a final verification report',
    (result, kind) => {
      expect(derive({ reports: [report({ result })] })[1]).toMatchObject({
        kind,
        at: 40,
        source: { id: 'report' },
      })
    }
  )
  it.each([
    { status: 'partial' },
    { status: 'superseded' },
    { result: 'partial' },
    { kind: 'implementation' },
    { finalizedAt: null },
  ])('does not award verification for insufficient evidence %j', (extra) => {
    expect(
      derive({ reports: [report(extra)] }).map((item) => item.kind)
    ).toEqual(['report-filed'])
  })
  it('derives PR opened and merged with source observation timestamps', () => {
    expect(derive({ links: [link({ state: 'merged' })] })).toEqual([
      {
        kind: 'pr-opened',
        at: 50,
        source: { type: 'development-link', id: 'link', url: link().url },
      },
      {
        kind: 'pr-merged',
        at: 60,
        source: { type: 'development-link', id: 'link', url: link().url },
      },
    ])
  })
  it('requires a succeeded deploy link and accepts execution-only attribution', () => {
    expect(
      derive({
        executions: [
          {
            id: 'worker',
            runId: 'run',
            parentExecutionId: null,
            startedAt: null,
          },
        ],
        links: [
          link({
            kind: 'deploy',
            state: 'succeeded',
            runId: null,
            executionId: 'worker',
          }),
        ],
      })
    ).toEqual([
      {
        kind: 'deployed',
        at: 60,
        source: { type: 'development-link', id: 'link', url: link().url },
      },
    ])
  })
  it.each(['failed', 'open', null])(
    'does not infer deployed from deploy state %s',
    (state) => {
      expect(derive({ links: [link({ kind: 'deploy', state })] })).toEqual([])
    }
  )
  it('ignores unattributed and unrelated links and never treats closed PRs as merged', () => {
    expect(
      derive({
        links: [
          link({ runId: null }),
          link({ runId: 'other' }),
          link({ state: 'closed' }),
        ],
      }).map((item) => item.kind)
    ).toEqual(['pr-opened'])
  })
  it("takes a worker's first of each kind from its own evidence only", () => {
    const found = deriveRunMilestones('org', ['run'], {
      tasks: [{ runId: 'run', taskId: 'task', createdAt: 1n }],
      executions: ['first', 'second'].map((id, index) => ({
        id,
        runId: 'run',
        parentExecutionId: 'root',
        startedAt: BigInt(10 + index),
      })),
      reports: [
        report({ id: 'report-first', executionId: 'first', submittedAt: 30n }),
        report({
          id: 'report-second',
          executionId: 'second',
          submittedAt: 31n,
        }),
      ],
      links: [
        link({ id: 'pr-first', executionId: 'first', createdAt: 50n }),
        link({ id: 'pr-second', executionId: 'second', createdAt: 51n }),
      ],
    })
    const sources = (key: string) =>
      found.get(key)!.map((item) => [item.kind, item.source.id])
    expect(sources('second')).toEqual([
      ['worker-launched', 'second'],
      ['report-filed', 'report-second'],
      ['verification-passed', 'report-second'],
      ['pr-opened', 'pr-second'],
    ])
    expect(sources('run')).toEqual([
      ['plan-posted', 'task'],
      ['worker-launched', 'first'],
      ['report-filed', 'report-first'],
      ['verification-passed', 'report-first'],
      ['pr-opened', 'pr-first'],
    ])
  })
  it('breaks equal-time ties by source id, independently of query order', () => {
    const reports = [report({ id: 'b' }), report({ id: 'a' })]
    expect(derive({ reports })).toEqual(
      derive({ reports: reports.toReversed() })
    )
    expect(derive({ reports })[0].source.id).toBe('a')
  })
})
