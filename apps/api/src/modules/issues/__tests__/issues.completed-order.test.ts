import { describe, expect, it } from 'vitest'
import {
  completedIssueCursorWhere,
  completedIssueOrder,
} from '../issues.completed-order.js'

describe('Closed issue ordering', () => {
  it('puts newest completions first and reverses both date and tie-breaker to page backwards', () => {
    expect(completedIssueOrder()).toEqual([
      { completedAt: { sort: 'desc', nulls: 'last' } },
      { id: 'desc' },
    ])
    expect(completedIssueOrder(true)).toEqual([
      { completedAt: { sort: 'asc', nulls: 'first' } },
      { id: 'asc' },
    ])
  })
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
