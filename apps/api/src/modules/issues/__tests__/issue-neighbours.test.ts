import { describe, expect, it, vi } from 'vitest'

import {
  parseIssueNeighbourQuery,
  readIssueNeighbours,
} from '../issue-neighbours.js'

const issue = (id: string) => ({ id, identifier: id.toUpperCase() })

describe('Issue neighbours', () => {
  it('reads one Issue on each side and returns only its reference', async () => {
    const readPage = vi.fn(async (cursor: object) => ({
      data: {
        items: [
          { ...issue('ending_before' in cursor ? 'eng-1' : 'eng-3'), title: 'x' },
        ],
      },
      error: null,
    }))
    expect(await readIssueNeighbours('eng-2', readPage)).toEqual({
      data: { previous: issue('eng-1'), next: issue('eng-3') },
      error: null,
    })
  })

  it('takes the page size and cursor out of the list query', () => {
    expect(
      parseIssueNeighbourQuery({
        anchor: 'eng-2',
        view: 'system:active',
        limit: '100',
        starting_after: 'eng-9',
      })
    ).toEqual({ anchor: 'eng-2', list: { view: 'system:active' } })
    expect(() => parseIssueNeighbourQuery({ anchor: ['a', 'b'] })).toThrow()
  })
})
