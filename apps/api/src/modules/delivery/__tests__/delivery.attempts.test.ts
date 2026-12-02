import { describe, expect, it, vi } from 'vitest'
import {
  deriveRunAttempts,
  readRunAttempts,
} from '../delivery.attempt-service.js'
import { listRunAttemptEvidence } from '../delivery.attempt-repository.js'

type Evidence = Parameters<typeof deriveRunAttempts>[1]
const worker = (extra: Partial<Evidence[number]> = {}): Evidence[number] => ({
  id: 'first',
  runId: 'run',
  assignedIssueId: 'issue',
  briefId: 'brief',
  createdAt: 10n,
  briefRevision: null,
  status: 'completed',
  startedAt: 10n,
  reports: [],
  ...extra,
})

describe('Run issue attempts', () => {
  it('reports a launch cancelled before it started as canceled', () => {
    const report = [{ sequence: 1, result: 'failed' }]
    const outcomes = deriveRunAttempts(
      ['run'],
      [
        worker({ status: 'canceled', startedAt: null, reports: report }),
        worker({
          id: 'unreported',
          createdAt: 20n,
          status: 'canceled',
          startedAt: null,
        }),
        worker({
          id: 'stopped',
          createdAt: 30n,
          status: 'canceled',
          startedAt: 31n,
          reports: report,
        }),
      ]
    )
      .get('run')
      ?.map((attempt) => attempt.outcome)
    expect(outcomes).toEqual(['canceled', 'canceled', 'failed'])
  })

  it('numbers each issue independently and records the Brief revision and report outcomes', () => {
    const rows = [
      worker({
        id: 'second',
        createdAt: 20n,
        briefId: 'retry',
        briefRevision: { revision: 2 },
        reports: [
          { sequence: 1, result: 'failed' },
          { sequence: 2, result: 'completed' },
        ],
      }),
      worker({ id: 'other', assignedIssueId: 'other', createdAt: 15n }),
      worker({
        reports: [
          { sequence: 1, result: 'partial' },
          { sequence: 2, result: null },
        ],
      }),
      worker({ id: 'foreign', runId: 'elsewhere' }),
    ]
    const expected = deriveRunAttempts(['run'], rows).get('run')
    expect(expected).toEqual([
      {
        issueId: 'issue',
        executionId: 'first',
        number: 1,
        outcome: 'partial',
        briefId: 'brief',
        briefRevision: null,
      },
      {
        issueId: 'other',
        executionId: 'other',
        number: 1,
        outcome: null,
        briefId: 'brief',
        briefRevision: null,
      },
      {
        issueId: 'issue',
        executionId: 'second',
        number: 2,
        outcome: 'completed',
        briefId: 'retry',
        briefRevision: 2,
      },
    ])
    expect(deriveRunAttempts(['run'], rows.toReversed()).get('run')).toEqual(
      expected
    )
  })
  it('breaks equal creation timestamps by execution ID and keeps runs separate', () => {
    const result = deriveRunAttempts(
      ['run', 'other'],
      [
        worker({ id: 'b' }),
        worker({ id: 'a' }),
        worker({ id: 'c', runId: 'other' }),
      ]
    )
    expect(result.get('run')?.map((a) => [a.executionId, a.number])).toEqual([
      ['a', 1],
      ['b', 2],
    ])
    expect(result.get('other')?.[0].number).toBe(1)
  })
  it('scopes evidence to attributed child executions and excludes superseded reports', async () => {
    const findMany = vi.fn().mockResolvedValue([])
    const db = { execution: { findMany } } as unknown as NonNullable<
      Parameters<typeof listRunAttemptEvidence>[2]
    >
    await listRunAttemptEvidence('tenant', ['run'], db)
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tenantId: 'tenant',
          runId: { in: ['run'] },
          parentExecutionId: { not: null },
          assignedIssueId: { not: null },
        },
        select: expect.objectContaining({
          reports: expect.objectContaining({
            where: { tenantId: 'tenant', status: { not: 'superseded' } },
          }),
        }),
      })
    )
    expect(await readRunAttempts('tenant', [])).toEqual(new Map())
  })
})
