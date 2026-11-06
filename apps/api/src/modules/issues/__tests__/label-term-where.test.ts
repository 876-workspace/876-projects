import { describe, expect, it } from 'vitest'

import { issueLabelTermWhere } from '../label-term-where.js'

describe('issueLabelTermWhere', () => {
  it('matches a group id against any child', () => {
    expect(issueLabelTermWhere('lbl_g')).toEqual({
      OR: [{ labelId: 'lbl_g' }, { label: { parentId: 'lbl_g' } }],
    })
  })

  it('matches a group name against the parent name', () => {
    const where = issueLabelTermWhere('Area')
    expect(JSON.stringify(where)).toContain('"parent":{"name"')
  })
})
