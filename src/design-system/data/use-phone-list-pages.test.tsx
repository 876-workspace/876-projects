import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { usePhoneListPages, type PhoneListPageResult } from './use-phone-list-pages'

type Item = { id: string }

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => (resolve = done))
  return { promise, resolve }
}

const page = (ids: string[], hasMore: boolean): PhoneListPageResult<Item> => ({
  data: { data: ids.map((id) => ({ id })), has_more: hasMore },
  error: null,
})

const toRow = (item: Item) => item

describe('usePhoneListPages', () => {
  it('loads the first page, then appends the next from the last row id', async () => {
    const load = vi.fn(async (cursor: string | undefined) =>
      cursor ? page(['c', 'd'], false) : page(['a', 'b'], true)
    )
    const { result } = renderHook(() =>
      usePhoneListPages({ load, toRow, resetKey: 'all' })
    )
    expect(result.current.pending).toBe(true)
    await waitFor(() => expect(result.current.pending).toBe(false))
    expect(result.current.rows.map((row) => row.id)).toEqual(['a', 'b'])
    expect(result.current.hasMore).toBe(true)
    act(() => result.current.loadMore())
    await waitFor(() => expect(result.current.rows).toHaveLength(4))
    expect(load).toHaveBeenLastCalledWith('b')
    expect(result.current.hasMore).toBe(false)
  })

  it('never asks for the same next page twice while one is loading', async () => {
    const next = deferred<PhoneListPageResult<Item>>()
    const load = vi.fn((cursor: string | undefined) =>
      cursor ? next.promise : Promise.resolve(page(['a'], true))
    )
    const { result } = renderHook(() =>
      usePhoneListPages({ load, toRow, resetKey: 'all' })
    )
    await waitFor(() => expect(result.current.pending).toBe(false))
    act(() => {
      result.current.loadMore()
      result.current.loadMore()
    })
    act(() => result.current.loadMore())
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2))
    expect(result.current.loadingMore).toBe(true)
    await act(async () => next.resolve(page(['b'], false)))
    expect(result.current.rows.map((row) => row.id)).toEqual(['a', 'b'])
  })

  it('drops rows that are already shown', async () => {
    const load = vi.fn(async (cursor: string | undefined) =>
      cursor ? page(['b', 'c'], false) : page(['a', 'b'], true)
    )
    const { result } = renderHook(() =>
      usePhoneListPages({ load, toRow, resetKey: 'all' })
    )
    await waitFor(() => expect(result.current.pending).toBe(false))
    act(() => result.current.loadMore())
    await waitFor(() => expect(result.current.hasMore).toBe(false))
    expect(result.current.rows.map((row) => row.id)).toEqual(['a', 'b', 'c'])
  })

  it('starts over when the view, filter or search changes', async () => {
    const load = vi.fn(async (cursor: string | undefined) =>
      cursor ? page(['c'], false) : page(['a', 'b'], true)
    )
    const { result, rerender } = renderHook(
      ({ resetKey }) => usePhoneListPages({ load, toRow, resetKey }),
      { initialProps: { resetKey: 'all' } }
    )
    await waitFor(() => expect(result.current.pending).toBe(false))
    act(() => result.current.loadMore())
    await waitFor(() => expect(result.current.rows).toHaveLength(3))
    load.mockImplementation(async () => page(['x'], false))
    rerender({ resetKey: 'overdue' })
    expect(result.current.pending).toBe(true)
    expect(result.current.rows).toEqual([])
    await waitFor(() => expect(result.current.pending).toBe(false))
    expect(result.current.rows.map((row) => row.id)).toEqual(['x'])
    expect(load).toHaveBeenLastCalledWith(undefined)
  })

  it('ignores a next page that arrives after a reset', async () => {
    const next = deferred<PhoneListPageResult<Item>>()
    const load = vi.fn((cursor: string | undefined) =>
      cursor ? next.promise : Promise.resolve(page(['a'], true))
    )
    const { result, rerender } = renderHook(
      ({ resetKey }) => usePhoneListPages({ load, toRow, resetKey }),
      { initialProps: { resetKey: 'all' } }
    )
    await waitFor(() => expect(result.current.pending).toBe(false))
    act(() => result.current.loadMore())
    rerender({ resetKey: 'paid' })
    await waitFor(() => expect(result.current.pending).toBe(false))
    await act(async () => next.resolve(page(['stale'], false)))
    expect(result.current.rows.map((row) => row.id)).toEqual(['a'])
  })

  it('uses a server cursor rather than a filtered-out last row', async () => {
    const load = vi.fn(async (cursor: string | undefined) =>
      cursor ? page(['b'], false) : {
        data: { data: [{ id: 'a' }], has_more: true, nextCursor: 'opaque-next' },
        error: null,
      }
    )
    const { result } = renderHook(() => usePhoneListPages({ load, toRow, resetKey: 'filter' }))
    await waitFor(() => expect(result.current.pending).toBe(false))
    act(() => result.current.loadMore())
    await waitFor(() => expect(load).toHaveBeenLastCalledWith('opaque-next'))
    await waitFor(() => expect(result.current.rows).toHaveLength(2))
  })

  it('keeps the rows and reports a failed next page', async () => {
    const load = vi.fn(async (cursor: string | undefined) =>
      cursor
        ? ({ data: null, error: { message: 'Network down' } } as const)
        : page(['a'], true)
    )
    const { result } = renderHook(() =>
      usePhoneListPages({ load, toRow, resetKey: 'all' })
    )
    await waitFor(() => expect(result.current.pending).toBe(false))
    act(() => result.current.loadMore())
    await waitFor(() =>
      expect(result.current.loadMoreError?.message).toBe('Network down')
    )
    expect(result.current.rows.map((row) => row.id)).toEqual(['a'])
  })
})
