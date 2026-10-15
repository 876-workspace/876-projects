import { describe, expect, it, vi } from 'vitest'

import { collectCursorPages } from './cursor-pages'

type Item = { id: string }

function page(
  ids: string[],
  hasMore: boolean,
  totalCount: number | null = null
) {
  return {
    data: {
      data: ids.map((id) => ({ id })),
      has_more: hasMore,
      total_count: totalCount,
    },
    error: null,
  }
}

describe('collectCursorPages', () => {
  it('returns a single complete page', async () => {
    const fetchPage = vi.fn(async () => page(['a', 'b'], false, 2))

    const result = await collectCursorPages<Item>({
      fetchPage,
      pageSize: 100,
      maxTotal: 1000,
    })

    expect(result.error).toBeNull()
    expect(result.data?.items.map((item) => item.id)).toEqual(['a', 'b'])
    expect(result.data?.totalCount).toBe(2)
    expect(result.data?.truncated).toBe(false)
    expect(fetchPage).toHaveBeenCalledWith({ limit: 100 })
  })

  it('chains cursors until the collection ends', async () => {
    const fetchPage = vi.fn(
      async (input: { limit: number; startingAfter?: string }) =>
        input.startingAfter === undefined
          ? page(['a'], true, 2)
          : page(['b'], false, 2)
    )

    const result = await collectCursorPages<Item>({
      fetchPage,
      pageSize: 100,
      maxTotal: 1000,
    })

    expect(result.error).toBeNull()
    expect(result.data?.items.map((item) => item.id)).toEqual(['a', 'b'])
    expect(result.data?.truncated).toBe(false)
    expect(fetchPage).toHaveBeenLastCalledWith({
      limit: 100,
      startingAfter: 'a',
    })
  })

  it('stops at the cap and reports truncation against the total', async () => {
    const fetchPage = vi.fn(async () => page(['a'], true, 5000))

    const result = await collectCursorPages<Item>({
      fetchPage,
      pageSize: 100,
      maxTotal: 1,
    })

    expect(result.error).toBeNull()
    expect(result.data?.items).toHaveLength(1)
    expect(result.data?.truncated).toBe(true)
    expect(fetchPage).toHaveBeenCalledTimes(1)
  })

  it('falls back to the page flag when the total is unknown', async () => {
    const fetchPage = vi.fn(async () => page([], true, null))

    const result = await collectCursorPages<Item>({
      fetchPage,
      pageSize: 100,
      maxTotal: 1000,
    })

    expect(result.error).toBeNull()
    expect(result.data?.items).toEqual([])
    expect(result.data?.truncated).toBe(true)
  })

  it('passes page errors through without partial data', async () => {
    const fetchPage = vi.fn(async () => ({
      data: null,
      error: { code: 'projects/not-found', message: 'missing' },
    }))

    const result = await collectCursorPages<Item>({
      fetchPage,
      pageSize: 100,
      maxTotal: 1000,
    })

    expect(result.data).toBeNull()
    expect(result.error).toEqual({
      code: 'projects/not-found',
      message: 'missing',
    })
  })
})
