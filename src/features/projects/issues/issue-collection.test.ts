import { encodeFilterParam } from '@876/projects/views'
import { describe, expect, it } from 'vitest'

import { issueInListHref, readIssueCollection } from './issue-collection'

const filter = {
  logic: 'and' as const,
  conditions: [
    { field: 'priority', operator: 'is-any-of' as const, value: ['urgent'] },
  ],
}

describe('an Issue opened from a list', () => {
  it('knows the list it came from, for next, previous and back', () => {
    const href = issueInListHref('PROJ-7', {
      params: new URLSearchParams({
        view: 'system:mine',
        filter: encodeFilterParam(filter),
        q: 'login',
      }),
      scope: { project: 'prj_1' },
    })
    const url = new URL(href, 'https://p.test')
    expect(url.pathname).toBe('/issues/PROJ-7')

    const list = readIssueCollection(url.searchParams)!
    expect(list.query).toEqual({
      view: 'system:mine',
      filter,
      sort: undefined,
      q: 'login',
      project: 'prj_1',
    })
    const back = new URL(list.back, 'https://p.test')
    expect(back.pathname).toBe('/projects/prj_1/issues')
    expect(back.searchParams.get('view')).toBe('system:mine')
    expect(list.hrefFor('PROJ-7')).toBe(href)
  })

  it('has no neighbours when the filter did not travel with it', () => {
    const list = readIssueCollection({ c_view: 'system:all', c_ctx: 'x' })!
    expect(list.query).toBeNull()
    expect(readIssueCollection({ q: 'login' })).toBeNull()
  })
})
