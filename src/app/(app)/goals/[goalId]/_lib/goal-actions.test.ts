import { describe, expect, it } from 'vitest'

import { goalRecordActions } from './goal-actions'

describe('goalRecordActions', () => {
  it('puts Edit first and Clone in the overflow', () => {
    expect(
      goalRecordActions({
        editHref: '/goals/g1/edit',
        cloneHref: '/goals/g1/clone',
      }).map((action) => [action.label, action.placement])
    ).toEqual([
      ['Edit', 'primary'],
      ['Clone', 'overflow'],
    ])
  })

  it('leaves out actions the server gave no link for', () => {
    expect(goalRecordActions({})).toEqual([])
  })
})
