import { describe, expect, it } from 'vitest'

import { activityHref, parseActivityParams } from './activity-params'

describe('a history on a record opened from a list', () => {
  it('keeps the list in its filter and paging links', () => {
    const params = parseActivityParams({
      c_view: 'system:mine',
      c_project: 'prj_1',
      section: 'activity',
    })
    expect(
      activityHref('/issues/PROJ-7/activity', { ...params, kind: 'changes' })
    ).toBe(
      '/issues/PROJ-7/activity?activity=changes&c_view=system%3Amine&c_project=prj_1'
    )
  })
})
