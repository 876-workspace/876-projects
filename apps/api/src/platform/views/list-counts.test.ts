import { planViews } from '@876/projects/views'
import { describe, expect, it, vi } from 'vitest'

import { listCounts } from './list-counts.js'

const count = (views?: string) => {
  const resolve = vi.fn(async () => ({ data: {}, error: null }))
  const result = listCounts({
    resource: planViews,
    params: { views },
    resolve,
    countAll: async (wheres) => wheres.map(() => 1),
    groupColumns: {},
    countBy: async () => [],
  })
  return { resolve, result }
}

describe('listCounts', () => {
  it('counts the view references as sent, saved views too', async () => {
    const { resolve, result } = count('system:active,saved:view_1')
    const { data } = await result
    expect(resolve.mock.calls).toEqual([
      [{ view: 'system:active', filter: undefined }],
      [{ view: 'saved:view_1', filter: undefined }],
    ])
    expect(data).toEqual({
      object: 'view_counts',
      data: [
        { view: 'system:active', count: 1 },
        { view: 'saved:view_1', count: 1 },
      ],
    })
  })

  it('counts every standard view by reference when none is named', async () => {
    const { resolve, result } = count()
    await result
    expect(resolve).toHaveBeenCalledWith({
      view: 'system:active',
      filter: undefined,
    })
  })
})
