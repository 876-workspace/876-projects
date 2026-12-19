import { describe, expect, it } from 'vitest'

import { heldRows } from './held-rows'

describe('heldRows', () => {
  it('returns every held row as one last page', async () => {
    const load = heldRows([{ id: 'a' }, { id: 'b' }])
    await expect(load(undefined)).resolves.toEqual({
      data: { data: [{ id: 'a' }, { id: 'b' }], has_more: false },
      error: null,
    })
  })

  it('returns a copy, so the list can append without touching the source', async () => {
    const rows = [{ id: 'a' }]
    const result = await heldRows(rows)(undefined)
    expect(result.data?.data).not.toBe(rows)
  })
})
