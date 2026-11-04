import { describe, expect, it } from 'vitest'
import { derivePullRequestTriggers, isReadyForMerge, type PullRequestFacts } from '../code.triggers.js'

const facts = (overrides: Partial<PullRequestFacts> = {}): PullRequestFacts => ({
  state: 'open', draft: false, reviewState: 'NONE', checksState: 'UNKNOWN', mergeableState: null, ...overrides,
})

describe('derivePullRequestTriggers', () => {
  it('fires opened and ready for a new non-draft PR, opened and drafted for a draft', () => {
    expect(derivePullRequestTriggers(null, facts())).toEqual([
      'development.pull-request.opened', 'development.pull-request.ready',
    ])
    expect(derivePullRequestTriggers(null, facts({ draft: true }))).toEqual([
      'development.pull-request.opened', 'development.pull-request.drafted',
    ])
  })

  it('fires ready and drafted on the draft transition only', () => {
    expect(derivePullRequestTriggers(facts({ draft: true }), facts())).toEqual(['development.pull-request.ready'])
    expect(derivePullRequestTriggers(facts(), facts({ draft: true }))).toEqual(['development.pull-request.drafted'])
  })

  it('fires review and check events on change, not on replay', () => {
    const approved = facts({ reviewState: 'APPROVED' })
    expect(derivePullRequestTriggers(facts(), approved)).toEqual(['development.pull-request.approved'])
    expect(derivePullRequestTriggers(approved, approved)).toEqual([])
    expect(derivePullRequestTriggers(facts(), facts({ reviewState: 'CHANGES_REQUESTED' }))).toEqual(['development.pull-request.changes-requested'])
    expect(derivePullRequestTriggers(facts(), facts({ reviewState: 'PENDING' }))).toEqual(['development.pull-request.review-requested'])
    expect(derivePullRequestTriggers(facts(), facts({ checksState: 'FAILING' }))).toEqual(['development.pull-request.checks-failed'])
  })

  it('fires ready-for-merge once approved, green and not blocked', () => {
    const before = facts({ reviewState: 'APPROVED' })
    const after = facts({ reviewState: 'APPROVED', checksState: 'PASSING' })
    expect(derivePullRequestTriggers(before, after)).toEqual([
      'development.pull-request.checks-passed', 'development.pull-request.ready-for-merge',
    ])
    expect(isReadyForMerge({ ...after, mergeableState: 'dirty' })).toBe(false)
    expect(isReadyForMerge({ ...after, draft: true })).toBe(false)
  })

  it('fires merged for a PR first seen merged (out-of-order delivery) and closed for closed-unmerged', () => {
    expect(derivePullRequestTriggers(null, facts({ state: 'merged' }))).toEqual(['development.pull-request.merged'])
    expect(derivePullRequestTriggers(facts(), facts({ state: 'merged' }))).toEqual(['development.pull-request.merged'])
    expect(derivePullRequestTriggers(facts({ state: 'merged' }), facts({ state: 'merged' }))).toEqual([])
    expect(derivePullRequestTriggers(facts(), facts({ state: 'closed' }))).toEqual(['development.pull-request.closed'])
  })

  it('fires opened again when a closed PR reopens', () => {
    expect(derivePullRequestTriggers(facts({ state: 'closed' }), facts())).toContain('development.pull-request.opened')
  })
})
