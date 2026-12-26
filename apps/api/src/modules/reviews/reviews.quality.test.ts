import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { QualityExecutionRow } from '../delivery/index.js'

const state = vi.hoisted(() => ({
  executions: [] as unknown[],
  reviews: [] as unknown[],
  remediations: [] as unknown[],
}))

vi.mock('../delivery/index.js', () => ({
  listQualityExecutions: vi.fn(
    async (
      _tenantId: string,
      filter: {
        projectId?: string
        since?: bigint
        until?: bigint
        briefIds?: string[]
        role?: string
        hasReport?: boolean
      } = {}
    ) =>
      (state.executions as QualityExecutionRow[]).filter(
        (row) =>
          (!filter.projectId || row.projectId === filter.projectId) &&
          (filter.since === undefined || row.createdAt >= filter.since) &&
          (filter.until === undefined || row.createdAt <= filter.until) &&
          (!filter.briefIds ||
            (row.briefId !== null && filter.briefIds.includes(row.briefId))) &&
          (!filter.role || row.role === filter.role) &&
          (!filter.hasReport || row.hasReport)
      )
  ),
  resolveEnabledTenant: async () => ({ data: { id: 't1' }, error: null }),
}))
vi.mock('../ai-catalog/index.js', () => ({
  resolveCatalogModel: async () => ({ modelFamily: 'fam' }),
}))
vi.mock('./reviews.repository.js', () => ({
  listReviewsWithFindingsForTenant: vi.fn(async () => state.reviews),
  listRemediationsForTenant: vi.fn(async () => state.remediations),
}))

import { listQualityExecutions } from '../delivery/index.js'
import * as repository from './reviews.repository.js'
import {
  computeModelQuality,
  modelQuality,
  listUnreviewedExecutions,
} from './reviews.quality.js'

beforeEach(() => {
  vi.mocked(listQualityExecutions).mockClear()
  vi.mocked(repository.listReviewsWithFindingsForTenant).mockClear()
  vi.mocked(repository.listRemediationsForTenant).mockClear()
})

let seq = 0
function exec(over: Partial<QualityExecutionRow> = {}): QualityExecutionRow {
  seq += 1
  return {
    id: `e${seq}`,
    role: 'implementer',
    briefId: `b${seq}`,
    taskId: null,
    taskClass: null,
    modelKey: 'm1',
    rawModelIdentifier: null,
    modelFamily: 'fam',
    harnessKey: 'h1',
    reasoningEffort: 'high',
    continuationOfExecutionId: null,
    projectId: 'p1',
    briefSize: 'S',
    briefKind: 'implementation',
    hasReport: true,
    snapshotGuidance: [],
    createdAt: BigInt(1000 + seq),
    usage: null,
    ...over,
  }
}
function review(
  executionId: string,
  verdict: string,
  findings: Array<Record<string, string | boolean>> = [],
  over: Record<string, unknown> = {}
) {
  seq += 1
  return {
    id: `r${seq}`,
    executionId,
    verdict,
    reviewerUserId: null,
    reviewerExecutionId: 'rev',
    createdAt: BigInt(2000 + seq),
    escaped: false,
    findings: findings.map((f, i) => ({
      id: `f${seq}_${i}`,
      severity: 'major',
      category: 'regression',
      cause: 'implementation',
      attribution: 'confirmed',
      escaped: false,
      ...f,
    })),
    ...over,
  }
}
const only = async (filter = {}) =>
  (await computeModelQuality('t1', { role: 'originating', ...filter })).groups

describe('computeModelQuality', () => {
  beforeEach(() => {
    state.executions = []
    state.reviews = []
    state.remediations = []
  })

  it('counts reviewed coverage and first-pass rate', async () => {
    const a = exec()
    const b = exec()
    state.executions = [a, b]
    state.reviews = [review(a.id, 'accepted')]
    const [g] = await only()
    expect(g).toMatchObject({
      executions: 2,
      reviewed: 1,
      reviewCoverage: 0.5,
      firstPassRate: 1,
    })
    const res = await computeModelQuality('t1', { role: 'originating' })
    expect(res.notes).toContain('Small samples: do not rank models on them.')
    expect(res.notes).toContain('Unreviewed work is unknown, not successful.')
  })

  it('keeps first-pass at 0 and attributes repairs to the correcting model', async () => {
    const first = exec({ briefId: 'bx' })
    const fix = exec({ briefId: 'bx', modelKey: 'm2', taskClass: 'correction' })
    state.executions = [first, fix]
    state.reviews = [review(first.id, 'changes_requested', [{}, {}])]
    state.remediations = [
      { id: 'x1', findingId: 'f', executionId: fix.id, outcome: 'verified' },
      { id: 'x2', findingId: 'g', executionId: fix.id, outcome: 'verified' },
    ]
    const [orig] = await only()
    expect(orig).toMatchObject({
      modelKey: 'm1',
      findings: 2,
      firstPassRate: 0,
      repairAttempts: 0,
    })
    const res = await computeModelQuality('t1', { role: 'correcting' })
    expect(res.groups).toHaveLength(1)
    expect(res.groups[0]).toMatchObject({
      modelKey: 'm2',
      repairRate: 1,
      findings: 0,
    })
    expect(res.groups[0].byWork.corrective).toBe(1)
    expect((await only())[0].firstPassRate).toBe(0)
  })

  it('excludes non-implementation causes and unknown attribution', async () => {
    const a = exec()
    state.executions = [a]
    state.reviews = [
      review(a.id, 'changes_requested', [
        { cause: 'environment' },
        { attribution: 'unknown' },
        {},
      ]),
    ]
    const [g] = await only()
    expect(g.findings).toBe(1)
    expect(g.excludedFindings).toMatchObject({ environment: 1, unknown: 1 })
  })

  it('reports usage separately and null without observations', async () => {
    const usage = {
      inputTokens: 10,
      outputTokens: 5,
      apiValue: '0.5',
      currency: 'USD',
    }
    const first = exec({ briefId: 'bu', usage })
    const fix = exec({
      briefId: 'bu',
      taskClass: 'correction',
      usage: { ...usage, inputTokens: 3 },
    })
    const none = exec()
    state.executions = [first, fix, none]
    const g = (await only()).find(
      (x) => x.usage.firstAttempt?.inputTokens === 10
    )!
    expect(g.usage.firstAttempt).toMatchObject({
      measured: true,
      inputTokens: 10,
      apiValue: '0.5',
      currency: 'USD',
    })
    expect(g.usage.corrections).toMatchObject({ inputTokens: 3 })
    state.executions = [none]
    expect((await only())[0].usage).toEqual({
      firstAttempt: null,
      corrections: null,
    })
  })

  it('pushes project and window into the query and scopes reviews to the Executions read', async () => {
    const first = exec({ briefId: 'bw', createdAt: 100n })
    const retry = exec({ briefId: 'bw', createdAt: 5000n })
    state.executions = [first, retry]
    await only({ project: 'p1', since: 4000n, until: 9000n })
    expect(listQualityExecutions).toHaveBeenCalledWith('t1', {
      projectId: 'p1',
      since: 4000n,
      until: 9000n,
    })
    // Attempts before the window are still needed to find the first attempt.
    expect(listQualityExecutions).toHaveBeenCalledWith('t1', {
      briefIds: ['bw'],
    })
    expect(repository.listReviewsWithFindingsForTenant).toHaveBeenCalledWith(
      't1',
      [retry.id]
    )
    expect(repository.listRemediationsForTenant).toHaveBeenCalledWith('t1', [
      retry.id,
    ])
    // The retry is not the first attempt, so it is rework and not first-pass.
    expect((await only({ since: 4000n }))[0].reworkExecutions).toBe(1)
  })

  it('rejects an unreadable since or until', async () => {
    const result = await modelQuality('org', {
      role: 'originating',
      until: 'soon',
    })
    expect(result.data).toBeNull()
    expect(result.error?.description).toBe('until is not a valid date.')
  })

  it('filters by brief size, harness, effort and window', async () => {
    const a = exec({
      briefSize: 'L',
      harnessKey: 'h2',
      reasoningEffort: 'low',
      createdAt: 5000n,
    })
    const b = exec()
    state.executions = [a, b]
    expect((await only({ briefSize: 'L' }))[0].executions).toBe(1)
    expect(await only({ harness: 'h9' })).toEqual([])
    expect((await only({ effort: 'low' }))[0].harnessKey).toBe('h2')
    expect((await only({ since: 4000n }))[0].executions).toBe(1)
  })

  it('uses the effective verdict: human over agent, inconclusive ignored', async () => {
    const a = exec()
    state.executions = [a]
    state.reviews = [
      review(a.id, 'changes_requested'),
      review(a.id, 'accepted', [], {
        reviewerUserId: 'u',
        reviewerExecutionId: null,
      }),
      review(a.id, 'inconclusive'),
    ]
    const [g] = await only()
    expect(g).toMatchObject({
      firstPassAccepted: 1,
      reviewers: { human: 1, agent: 0 },
    })
  })

  it('lets a later human accepted review override a machine review in the effective verdict', async () => {
    const a = exec()
    state.executions = [a]
    state.reviews = [
      review(
        a.id,
        'inconclusive',
        [{ cause: 'unknown', attribution: 'unknown' }],
        {
          provenance: 'machine',
          reviewerExecutionId: null,
        }
      ),
    ]
    expect((await only())[0]).toMatchObject({ reviewed: 0, unreviewed: 1 })

    state.reviews = [
      ...state.reviews,
      review(a.id, 'accepted', [], {
        provenance: 'manual',
        reviewerUserId: 'u',
        reviewerExecutionId: null,
      }),
    ]
    expect((await only())[0]).toMatchObject({
      reviewed: 1,
      firstPassAccepted: 1,
      reviewers: { human: 1, agent: 0 },
    })

    // Even a machine review that carried a verdict would not decide the work.
    state.reviews = [
      review(a.id, 'changes_requested', [], {
        provenance: 'machine',
        reviewerExecutionId: null,
        createdAt: 9000n,
      }),
      ...state.reviews.slice(1),
    ]
    expect((await only())[0]).toMatchObject({
      reviewed: 1,
      firstPassAccepted: 1,
    })
  })

  it('computes the escape rate from escaped findings over accepted Executions', async () => {
    const runs = [exec(), exec(), exec(), exec()]
    state.executions = runs
    state.reviews = [
      ...runs.map((r) => review(r.id, 'accepted')),
      review(
        runs[0].id,
        'changes_requested',
        [{ escaped: true, attribution: 'probable' }],
        { escaped: true }
      ),
    ]
    const res = await computeModelQuality('t1', { role: 'originating' })
    expect(res.groups[0]).toMatchObject({
      acceptedExecutions: 4,
      escapedFindings: 1,
      escapeRate: 0.25,
    })
    expect(res.notes).toContain(
      'Escaped defects are bugs reported after acceptance; a low count can also mean few bugs were reported.'
    )
  })

  it('has a null escape rate without accepted Executions', async () => {
    const a = exec()
    state.executions = [a]
    state.reviews = [review(a.id, 'changes_requested')]
    const [g] = await only()
    expect(g).toMatchObject({ acceptedExecutions: 0, escapeRate: null })
  })

  it('splits results by guidance revision with a none bucket', async () => {
    const snap = (revisionId: string) => [
      { slug: 'models/gemini-flash', revisionId, kind: 'model' },
    ]
    const r1 = [
      exec({ snapshotGuidance: snap('r1') }),
      exec({ snapshotGuidance: snap('r1') }),
    ]
    const r2 = [
      exec({ snapshotGuidance: snap('r2') }),
      exec({ snapshotGuidance: snap('r2') }),
      exec({ snapshotGuidance: snap('r2') }),
    ]
    const none = exec()
    state.executions = [...r1, ...r2, none]
    state.reviews = [
      review(r1[0].id, 'accepted'),
      review(r2[0].id, 'changes_requested', [{}]),
    ]
    const res = await computeModelQuality('t1', {
      role: 'originating',
      guidance: 'models/gemini-flash',
    })
    expect(res.groups[0].byGuidanceRevision).toEqual({
      r1: { executions: 2, reviewed: 1, firstPassRate: 1, findings: 0 },
      r2: { executions: 3, reviewed: 1, firstPassRate: 0, findings: 1 },
      none: { executions: 1, reviewed: 0, firstPassRate: null, findings: 0 },
    })
    expect(res.notes).toContain(
      'Comparing guidance revisions shows a change in results, not proof that the guidance caused it.'
    )
    const plain = await computeModelQuality('t1', { role: 'originating' })
    expect(plain.groups[0].byGuidanceRevision).toBeUndefined()
    expect(plain.notes).not.toContain(
      'Comparing guidance revisions shows a change in results, not proof that the guidance caused it.'
    )
  })

  it('counts reviewer executions as review and leaks no account fields', async () => {
    const r = exec({ role: 'reviewer' })
    state.executions = [r]
    const [g] = await only()
    expect(g.byWork).toEqual({ implementation: 0, corrective: 0, review: 1 })
    expect(g.executions).toBe(0)
    expect(JSON.stringify(g)).not.toMatch(/account|userId/i)
  })

  it('lists unreviewed executions with a report, newest first', async () => {
    const a = exec()
    const b = exec()
    const c = exec({ hasReport: false })
    const d = exec()
    state.executions = [a, b, c, d]
    state.reviews = [review(d.id, 'accepted')]
    const { items } = await listUnreviewedExecutions('t1', {})
    expect(items.map((i) => i.executionId)).toEqual([b.id, a.id])
  })
})
