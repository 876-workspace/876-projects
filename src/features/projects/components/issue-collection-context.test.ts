import { describe, expect, it } from 'vitest'
import { buildIssueCollection, issueInCollectionHref, readIssueCollection } from './issue-collection-context'

describe('workspace Issues collection navigation', () => {
  it('retains the view, sort and original cursor without exposing a redirect target', () => {
    const token = buildIssueCollection('/issues?view=example&order=manual', 'page_2', 'order=manual&starting_after=page_2', true)
    expect(readIssueCollection(token)).toEqual({
      back: '/issues?view=example&order=manual&cursor=page_2',
      query: 'order=manual&starting_after=page_2&hide_children=true',
    })
    expect(issueInCollectionHref('/issues', 'ISS-1', token)).toContain('/issues/ISS-1?collection=')
  })

  it('keeps the return destination in the Issues list and drops malformed input', () => {
    expect(readIssueCollection(JSON.stringify(['//other.test', 'order=manual']))?.back).toMatch(/^\/issues\?/)
    expect(readIssueCollection('garbage')).toBeNull()
    expect(buildIssueCollection('/projects', undefined, '', false)).toBeUndefined()
    expect(buildIssueCollection('/issues', undefined, 'x'.repeat(3700), false)).toBeUndefined()
  })
})
