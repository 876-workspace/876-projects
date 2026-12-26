import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import type { PhoneListPageResult } from './types'
import { usePhoneListPages } from './use-phone-list-pages'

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
    expect(load).toHaveBeenLastCalledWith('b', {
      signal: expect.any(AbortSignal),
    })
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
    expect(load).toHaveBeenCalledTimes(2)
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
    expect(load).toHaveBeenLastCalledWith(undefined, {
      signal: expect.any(AbortSignal),
    })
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

  it('aborts the running request when the key changes and on unmount', async () => {
    const signals: AbortSignal[] = []
    const first = deferred<PhoneListPageResult<Item>>()
    const second = deferred<PhoneListPageResult<Item>>()
    const load = vi.fn(
      (_cursor: string | undefined, ctx?: { signal: AbortSignal }) => {
        if (ctx) signals.push(ctx.signal)
        return signals.length === 1 ? first.promise : second.promise
      }
    )
    const { result, rerender, unmount } = renderHook(
      ({ resetKey }) => usePhoneListPages({ load, toRow, resetKey }),
      { initialProps: { resetKey: 'all' } }
    )
    rerender({ resetKey: 'paid' })
    expect(signals[0]?.aborted).toBe(true)
    await act(async () => first.resolve(page(['stale'], false)))
    expect(result.current.rows).toEqual([])
    unmount()
    expect(signals.at(-1)?.aborted).toBe(true)
  })

  it('starts from initial rows without fetching the first page', async () => {
    const load = vi.fn(async (cursor: string | undefined) =>
      cursor ? page(['c'], false) : page(['x'], false)
    )
    const { result } = renderHook(() =>
      usePhoneListPages({
        load,
        toRow,
        resetKey: 'all',
        initial: { rows: [{ id: 'a' }, { id: 'b' }], hasMore: true },
      })
    )
    expect(result.current.pending).toBe(false)
    expect(result.current.rows.map((row) => row.id)).toEqual(['a', 'b'])
    expect(load).not.toHaveBeenCalled()
    act(() => result.current.loadMore())
    await waitFor(() => expect(result.current.rows).toHaveLength(3))
    expect(load).toHaveBeenLastCalledWith('b', {
      signal: expect.any(AbortSignal),
    })
  })

  it('keeps the rows when a background refresh fails, with when they loaded', async () => {
    const load = vi
      .fn()
      .mockResolvedValueOnce(page(['a', 'b'], false))
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'error/service-unavailable', message: 'down' },
      })
    const { result } = renderHook(() =>
      usePhoneListPages({ load, toRow, resetKey: 'all' })
    )
    await waitFor(() => expect(result.current.rows).toHaveLength(2))
    const fetchedAt = result.current.fetchedAt
    expect(typeof fetchedAt).toBe('number')
    act(() => result.current.refresh())
    expect(result.current.rows).toHaveLength(2)
    await waitFor(() => expect(result.current.error).not.toBeNull())
    expect(result.current.rows.map((row) => row.id)).toEqual(['a', 'b'])
    expect(result.current.fetchedAt).toBe(fetchedAt)
  })
})
