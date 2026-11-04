import { describe, expect, it } from 'vitest'
import {
  computeMergeReadiness,
  type ReadinessInput,
} from '../code.readiness.js'

const HEAD = 'a'.repeat(40)
const base = (over: Partial<ReadinessInput> = {}): ReadinessInput => ({
  state: 'open',
  draft: false,
  headSha: HEAD,
  mergeableState: 'clean',
  reviewState: 'APPROVED',
  reviewers: [{ login: 'ada', kind: 'user', bot: false, state: 'APPROVED' }],
  checksState: 'PASSING',
  checks: { total: 2, pending: 0, failed: 0, headSha: HEAD, unresolved: [] },
  verification: { state: 'not_required' },
  ...over,
})

const codes = (input: ReadinessInput) =>
  computeMergeReadiness(input).blockers.map((b) => b.code)

describe('computeMergeReadiness', () => {
  const table: [string, Partial<ReadinessInput>, string[]][] = [
    ['all gates satisfied', {}, []],
    ['verification passed', { verification: { state: 'passed' } }, []],
    ['draft flag', { draft: true }, ['draft']],
    ['draft mergeable state', { mergeableState: 'draft' }, ['draft']],
    ['closed', { state: 'closed' }, ['closed']],
    ['dirty', { mergeableState: 'dirty' }, ['conflicts']],
    ['behind', { mergeableState: 'behind' }, ['behind']],
    ['unknown', { mergeableState: 'unknown' }, ['mergeability-unknown']],
    [
      'null mergeable state',
      { mergeableState: null },
      ['mergeability-unknown'],
    ],
    [
      'checks pending',
      {
        checksState: 'PENDING',
        checks: {
          total: 2,
          pending: 1,
          failed: 0,
          headSha: HEAD,
          unresolved: [{ name: 'build', status: 'pending' }],
        },
      },
      ['checks-pending'],
    ],
    [
      'checks failing with blocked rules',
      {
        mergeableState: 'blocked',
        checksState: 'FAILING',
        checks: {
          total: 2,
          pending: 0,
          failed: 1,
          headSha: HEAD,
          unresolved: [{ name: 'lint', status: 'failing' }],
        },
      },
      ['checks-failing'],
    ],
    [
      'stale check head',
      {
        checks: {
          total: 1,
          pending: 0,
          failed: 0,
          headSha: 'b'.repeat(40),
          unresolved: [],
        },
      },
      ['checks-stale'],
    ],
    [
      'changes requested',
      {
        mergeableState: 'blocked',
        reviewState: 'CHANGES_REQUESTED',
        reviewers: [
          { login: 'bo', kind: 'user', bot: false, state: 'CHANGES_REQUESTED' },
        ],
      },
      ['changes-requested'],
    ],
    [
      'review required',
      {
        mergeableState: 'blocked',
        reviewState: 'PENDING',
        reviewers: [
          { login: 'cy', kind: 'user', bot: false, state: 'PENDING' },
        ],
      },
      ['review-required'],
    ],
    [
      'blocked without a more specific reason',
      { mergeableState: 'blocked' },
      ['branch-protection'],
    ],
    [
      'verification pending',
      { verification: { state: 'pending' } },
      ['verification-pending'],
    ],
    [
      'verification failed',
      { verification: { state: 'failed' } },
      ['verification-failed'],
    ],
  ]
  it.each(table)('%s', (_name, over, expected) => {
    const result = computeMergeReadiness(base(over))
    expect(result.blockers.map((b) => b.code)).toEqual(expected)
    expect(result.state).toBe(expected.length ? 'blocked' : 'ready')
    for (const b of result.blockers) expect(b.message).toMatch(/\.$/)
  })

  it('merged ignores every other gate', () => {
    expect(
      computeMergeReadiness(
        base({ state: 'merged', draft: true, mergeableState: 'dirty' })
      )
    ).toEqual({ state: 'merged', blockers: [], warnings: [] })
  })

  it('unstable is a warning, not a blocker', () => {
    const result = computeMergeReadiness(base({ mergeableState: 'unstable' }))
    expect(result.state).toBe('ready')
    expect(result.warnings.map((w) => w.code)).toEqual(['unstable'])
  })

  it('a failing check under clean or unstable state warns and names the check', () => {
    const result = computeMergeReadiness(
      base({
        mergeableState: 'unstable',
        checksState: 'FAILING',
        checks: {
          total: 1,
          pending: 0,
          failed: 1,
          headSha: HEAD,
          unresolved: [{ name: 'optional-e2e', status: 'failing' }],
        },
      })
    )
    expect(result.state).toBe('ready')
    expect(result.warnings[0]?.message).toContain('optional-e2e')
  })

  it('names the failing check in the message', () => {
    const r = computeMergeReadiness(
      base({
        mergeableState: 'blocked',
        checksState: 'FAILING',
        checks: {
          total: 1,
          pending: 0,
          failed: 1,
          headSha: HEAD,
          unresolved: [{ name: 'lint', status: 'failing' }],
        },
      })
    )
    expect(r.blockers[0]?.message).toContain('lint')
  })

  it('names the reviewer and check', () => {
    const r = computeMergeReadiness(
      base({
        mergeableState: 'blocked',
        reviewers: [
          { login: 'bo', kind: 'user', bot: false, state: 'CHANGES_REQUESTED' },
        ],
      })
    )
    expect(r.blockers[0]?.message).toContain('@bo')
  })

  it('unknown is never ready even when everything else passes', () => {
    expect(codes(base({ mergeableState: 'unknown' }))).toContain(
      'mergeability-unknown'
    )
  })

  it('bot reviewers never decide changes requested', () => {
    expect(
      codes(
        base({
          reviewers: [
            {
              login: 'bot[bot]',
              kind: 'user',
              bot: true,
              state: 'CHANGES_REQUESTED',
            },
          ],
        })
      )
    ).toEqual([])
  })
})
