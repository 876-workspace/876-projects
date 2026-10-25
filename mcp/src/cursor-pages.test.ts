import { describe, expect, it, vi } from 'vitest'

import type { ClientError } from '@876/projects/contracts'

import {
  collectCursorPages,
  PAGINATION_STALLED_CODE,
  type CursorPage,
} from './cursor-pages.js'

type Item = { id: string; bytes?: number }

type PageResult =
  { data: CursorPage<Item>; error: null } | { data: null; error: ClientError }

function page(
  ids: string[],
  hasMore: boolean,
  totalCount: number | null = null
): PageResult {
  return {
    data: {
      data: ids.map((id) => ({ id })),
      has_more: hasMore,
      total_count: totalCount,
    },
    error: null,
  }
}

function ids(count: number, prefix = 'cmt'): string[] {
  return Array.from({ length: count }, (_, index) => `${prefix}_${index + 1}`)
}

/**
 * Wires the collector to an in-memory list that behaves like the
 * cursor APIs: exclusive `startingAfter`, honest `has_more`, and a
 * caller-controlled `total_count` so tests can lie about the total.
 */
async function collectIds(
  list: string[],
  input: {
    pageSize?: number
    maxTotal?: number
    startingAfter?: string
    totalCount?: number | null
    sizeBudget?: { maxBytes: number; sizeOf: (item: Item) => number }
  } = {}
) {
  const fetchPage = vi.fn(
    async (query: {
      limit: number
      startingAfter?: string
    }): Promise<PageResult> => {
      const start =
        query.startingAfter === undefined
          ? 0
          : list.indexOf(query.startingAfter) + 1
      const slice = list.slice(start, start + query.limit)
      return {
        data: {
          data: slice.map((id) => ({ id })),
          has_more: start + slice.length < list.length,
          total_count:
            input.totalCount === undefined ? list.length : input.totalCount,
        },
        error: null,
      }
    }
  )
  const result = await collectCursorPages<Item>({
    fetchPage,
    pageSize: input.pageSize ?? 100,
    maxTotal: input.maxTotal ?? 1000,
    ...(input.startingAfter !== undefined
      ? { startingAfter: input.startingAfter }
      : {}),
    ...(input.sizeBudget !== undefined ? { sizeBudget: input.sizeBudget } : {}),
  })
  return { result, fetchPage }
}

describe('collectCursorPages', () => {
  it.each([0, 1, 99, 100, 101, 1000, 1001])(
    'collects %i items with exact completion state',
    async (count) => {
      const list = ids(count)
      const { result, fetchPage } = await collectIds(list, { pageSize: 100 })

      expect(result.error).toBeNull()
      const expected = list.slice(0, Math.min(count, 1000))
      expect(result.data?.items.map((item) => item.id)).toEqual(expected)
      // No duplicates, no omissions within the emitted window.
      expect(new Set(result.data?.items.map((item) => item.id)).size).toBe(
        expected.length
      )
      expect(result.data?.totalCount).toBe(count)
      expect(result.data?.startedAfter).toBeNull()
      if (count > 1000) {
        expect(result.data?.stoppedBy).toBe('item-cap')
        expect(result.data?.hasMore).toBe(true)
        expect(result.data?.next).toBe('cmt_1000')
        expect(fetchPage).toHaveBeenCalledTimes(10)
      } else {
        expect(result.data?.stoppedBy).toBe('exhausted')
        expect(result.data?.hasMore).toBe(false)
        expect(result.data?.next).toBeNull()
      }
    }
  )

  it('treats a resumed final page as complete despite the global total', async () => {
    // The regression case: 9 comments, resume after cmt_8, one page left.
    const { result, fetchPage } = await collectIds(ids(9), {
      startingAfter: 'cmt_8',
    })

    expect(result.error).toBeNull()
    expect(result.data?.items.map((item) => item.id)).toEqual(['cmt_9'])
    expect(result.data?.startedAfter).toBe('cmt_8')
    expect(result.data?.totalCount).toBe(9)
    expect(result.data?.stoppedBy).toBe('exhausted')
    expect(result.data?.hasMore).toBe(false)
    expect(result.data?.next).toBeNull()
    expect(fetchPage).toHaveBeenCalledWith({
      limit: 100,
      startingAfter: 'cmt_8',
    })
  })

  it('resumes across additional pages and keeps the cursor usable', async () => {
    const { result } = await collectIds(ids(250), {
      pageSize: 100,
      startingAfter: 'cmt_50',
      maxTotal: 150,
    })

    expect(result.error).toBeNull()
    expect(result.data?.items).toHaveLength(150)
    expect(result.data?.items[0]?.id).toBe('cmt_51')
    expect(result.data?.items[149]?.id).toBe('cmt_200')
    expect(result.data?.startedAfter).toBe('cmt_50')
    expect(result.data?.stoppedBy).toBe('item-cap')
    expect(result.data?.hasMore).toBe(true)
    expect(result.data?.next).toBe('cmt_200')
  })

  it('resuming to the natural end reports completion', async () => {
    const { result } = await collectIds(ids(250), {
      pageSize: 100,
      startingAfter: 'cmt_50',
    })

    expect(result.error).toBeNull()
    expect(result.data?.items).toHaveLength(200)
    expect(result.data?.stoppedBy).toBe('exhausted')
    expect(result.data?.hasMore).toBe(false)
    expect(result.data?.next).toBeNull()
  })

  it('treats an exact cap at the natural end as complete', async () => {
    const { result, fetchPage } = await collectIds(ids(100), {
      pageSize: 100,
      maxTotal: 100,
    })

    expect(result.error).toBeNull()
    expect(result.data?.items).toHaveLength(100)
    expect(result.data?.stoppedBy).toBe('exhausted')
    expect(result.data?.hasMore).toBe(false)
    expect(result.data?.next).toBeNull()
    expect(fetchPage).toHaveBeenCalledTimes(1)
  })

  it('shrinks the final fetch to the remaining cap', async () => {
    const { result, fetchPage } = await collectIds(ids(250), {
      pageSize: 100,
      maxTotal: 150,
    })

    expect(result.error).toBeNull()
    expect(result.data?.items).toHaveLength(150)
    expect(result.data?.hasMore).toBe(true)
    expect(result.data?.next).toBe('cmt_150')
    expect(fetchPage).toHaveBeenLastCalledWith({
      limit: 50,
      startingAfter: 'cmt_100',
    })
  })

  it('clamps the cap to the intake ceiling', async () => {
    const { result } = await collectIds(ids(1001), { maxTotal: 5000 })

    expect(result.error).toBeNull()
    expect(result.data?.items).toHaveLength(1000)
    expect(result.data?.stoppedBy).toBe('item-cap')
    expect(result.data?.hasMore).toBe(true)
    expect(result.data?.next).toBe('cmt_1000')
  })

  it('completes when the total is unknown', async () => {
    const { result } = await collectIds(ids(150), {
      pageSize: 100,
      totalCount: null,
    })

    expect(result.error).toBeNull()
    expect(result.data?.items).toHaveLength(150)
    expect(result.data?.totalCount).toBeNull()
    expect(result.data?.stoppedBy).toBe('exhausted')
    expect(result.data?.hasMore).toBe(false)
    expect(result.data?.next).toBeNull()
  })

  it('ignores a total that lies low', async () => {
    const { result } = await collectIds(ids(3), {
      pageSize: 2,
      totalCount: 2,
    })

    expect(result.error).toBeNull()
    expect(result.data?.items.map((item) => item.id)).toEqual([
      'cmt_1',
      'cmt_2',
      'cmt_3',
    ])
    expect(result.data?.stoppedBy).toBe('exhausted')
    expect(result.data?.hasMore).toBe(false)
  })

  it('completes when records are deleted mid-traversal', async () => {
    const before = ids(150)
    const after = [...before.slice(0, 100), ...before.slice(110)]
    const fetchPage = vi.fn(
      async (query: {
        limit: number
        startingAfter?: string
      }): Promise<PageResult> => {
        const list = query.startingAfter === undefined ? before : after
        const start =
          query.startingAfter === undefined
            ? 0
            : list.indexOf(query.startingAfter) + 1
        const slice = list.slice(start, start + query.limit)
        return {
          data: {
            data: slice.map((id) => ({ id })),
            has_more: start + slice.length < list.length,
            total_count: list.length,
          },
          error: null,
        }
      }
    )

    const result = await collectCursorPages<Item>({
      fetchPage,
      pageSize: 100,
      maxTotal: 1000,
    })

    expect(result.error).toBeNull()
    expect(result.data?.items.map((item) => item.id)).toEqual(after)
    expect(result.data?.stoppedBy).toBe('exhausted')
    expect(result.data?.hasMore).toBe(false)
    expect(result.data?.next).toBeNull()
  })

  it('fails when has_more arrives with an empty page', async () => {
    const fetchPage = vi.fn(async () => page([], true, 9))

    const result = await collectCursorPages<Item>({
      fetchPage,
      pageSize: 100,
      maxTotal: 1000,
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe(PAGINATION_STALLED_CODE)
  })

  it('fails when the cursor stops advancing', async () => {
    const fetchPage = vi.fn(
      async (query: { limit: number; startingAfter?: string }) =>
        query.startingAfter === undefined
          ? page(['a'], true, 3)
          : page(['a'], true, 3)
    )

    const result = await collectCursorPages<Item>({
      fetchPage,
      pageSize: 100,
      maxTotal: 1000,
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe(PAGINATION_STALLED_CODE)
    expect(result.error?.message).toContain('a')
  })

  it('fails when a continued page has no identity', async () => {
    const fetchPage = vi.fn(
      async (query: {
        limit: number
        startingAfter?: string
      }): Promise<PageResult> =>
        query.startingAfter === undefined
          ? page(['a'], true, 2)
          : {
              data: {
                data: [{ id: undefined as unknown as string }],
                has_more: true,
                total_count: 2,
              },
              error: null,
            }
    )

    const result = await collectCursorPages<Item>({
      fetchPage,
      pageSize: 100,
      maxTotal: 1000,
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe(PAGINATION_STALLED_CODE)
  })

  it('stops at the size budget with a resumable cursor', async () => {
    const { result } = await collectIds(ids(10), {
      pageSize: 10,
      sizeBudget: { maxBytes: 25, sizeOf: () => 10 },
    })

    expect(result.error).toBeNull()
    expect(result.data?.items.map((item) => item.id)).toEqual([
      'cmt_1',
      'cmt_2',
    ])
    expect(result.data?.stoppedBy).toBe('size-budget')
    expect(result.data?.hasMore).toBe(true)
    expect(result.data?.next).toBe('cmt_2')

    const resumed = await collectIds(ids(10), {
      pageSize: 10,
      startingAfter: result.data?.hasMore ? result.data.next : undefined,
      sizeBudget: { maxBytes: 100, sizeOf: () => 10 },
    })
    expect(resumed.result.error).toBeNull()
    expect(resumed.result.data?.items.map((item) => item.id)).toEqual(
      ids(10).slice(2)
    )
    expect(resumed.result.data?.hasMore).toBe(false)
  })

  it('always emits the first item so an oversized record still advances', async () => {
    const { result } = await collectIds(ids(3), {
      pageSize: 3,
      sizeBudget: { maxBytes: 5, sizeOf: () => 10 },
    })

    expect(result.error).toBeNull()
    expect(result.data?.items.map((item) => item.id)).toEqual(['cmt_1'])
    expect(result.data?.stoppedBy).toBe('size-budget')
    expect(result.data?.hasMore).toBe(true)
    expect(result.data?.next).toBe('cmt_1')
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
