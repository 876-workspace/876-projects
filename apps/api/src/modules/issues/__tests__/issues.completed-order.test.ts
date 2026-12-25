import { describe, expect, it } from 'vitest'
import { completedIssueCursorWhere } from '../issues.completed-order.js'

describe('Closed issue ordering', () => {
  it('continues past ties and eventually includes null dates', () => {
    expect(
      completedIssueCursorWhere({ completedAt: 20n, id: 'same' }, false)
    ).toEqual({
      OR: [
        { completedAt: { lt: 20n } },
        { completedAt: 20n, id: { lt: 'same' } },
        { completedAt: null },
      ],
    })
  })
  it('moves backwards before a null date through ended and undated rows', () => {
    expect(
      completedIssueCursorWhere({ completedAt: null, id: 'null' }, true)
    ).toEqual({
      OR: [
        { completedAt: { not: null } },
        { completedAt: null, id: { gt: 'null' } },
      ],
    })
    expect(
      completedIssueCursorWhere({ completedAt: null, id: 'null' }, false)
    ).toEqual({
      completedAt: null,
      id: { lt: 'null' },
    })
  })
})
