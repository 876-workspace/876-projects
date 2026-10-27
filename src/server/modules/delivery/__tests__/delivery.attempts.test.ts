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
  brief: null,
  reports: [],
  ...extra,
})

describe('Run issue attempts', () => {
  it('numbers each issue independently and retains retry lineage and report outcomes', () => {
    const rows = [
      worker({
        id: 'second',
        createdAt: 20n,
        briefId: 'retry',
        brief: { predecessorBriefId: 'brief', continuationReason: 'retry' },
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
        predecessorBriefId: null,
        continuationReason: null,
      },
      {
        issueId: 'other',
        executionId: 'other',
        number: 1,
        outcome: null,
        briefId: 'brief',
        predecessorBriefId: null,
        continuationReason: null,
      },
      {
        issueId: 'issue',
        executionId: 'second',
        number: 2,
        outcome: 'completed',
        briefId: 'retry',
        predecessorBriefId: 'brief',
        continuationReason: 'retry',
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
