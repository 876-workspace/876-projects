import { describe, expect, it } from 'vitest'
import { issueNeighboursInPage, parseIssueNeighbourQuery } from '../issue-neighbours.js'

const first = { id: 'issue_1', identifier: 'ENG-1' }
const second = { id: 'issue_2', identifier: 'ENG-2' }
const third = { id: 'issue_3', identifier: 'ENG-3' }
const sorted = [third, first, second]

describe('authorized Issues page neighbours', () => {
  it('uses the supplied order and exposes only the reference fields', () => {
    expect(issueNeighboursInPage([{ ...third, privateData: 'hidden' }, first, second] as (typeof first)[], 'ENG-1'))
      .toEqual({ previous: third, next: second })
  })
  it('returns one-sided neighbours at page boundaries', () => {
    expect(issueNeighboursInPage(sorted, 'issue_3')).toEqual({ previous: null, next: first })
    expect(issueNeighboursInPage(sorted, 'issue_2')).toEqual({ previous: first, next: null })
  })
  it('does not return records for an anchor missing from the scoped page', () => {
    expect(issueNeighboursInPage(sorted, 'HIDDEN-1')).toBeNull()
    expect(issueNeighboursInPage([], 'issue_1')).toBeNull()
  })
})


it('removes the two navigation fields before strict list query validation', () => {
  expect(parseIssueNeighbourQuery({
    anchor: 'ENG-1', hide_children: 'true', order: 'manual', starting_after: 'issue_3',
  })).toEqual({
    anchor: 'ENG-1',
    hideChildren: true,
    listQuery: { order: 'manual', starting_after: 'issue_3' },
  })
  expect(() => parseIssueNeighbourQuery({ anchor: ['ENG-1', 'ENG-2'] })).toThrow()
})
