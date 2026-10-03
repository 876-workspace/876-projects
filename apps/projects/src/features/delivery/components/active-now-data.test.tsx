import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ list: vi.fn(), active: vi.fn() }))

vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { active: { list: mocks.list } } },
}))

vi.mock('@/lib/client/delivery', () => ({
  deliveryClient: { active: mocks.active },
}))

afterEach(() => {
  vi.useRealTimers()
})

const { ActiveNowData } = await import('./active-now-data')

function item(id: string, blocked = false) {
  return {
    issue: { id, identifier: id, title: `Title ${id}` },
    run: { id: `run-${id}`, number: 1 },
    blocked,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.list.mockResolvedValue({ data: { data: [item('A-1')] }, error: null })
})

describe('ActiveNowData', () => {
  it('reads the shared active dataset with a bounded limit', async () => {
    render(await ActiveNowData({ orgId: 'org_1', limit: 5 }))

    expect(mocks.list).toHaveBeenCalledWith('org_1', { limit: 5 })
    expect(screen.getByText('A-1')).toBeInTheDocument()
  })

  it('marks blocked work in text rather than color alone', async () => {
    mocks.list.mockResolvedValue({
      data: { data: [item('A-2', true)] },
      error: null,
    })

    render(await ActiveNowData({ orgId: 'org_1' }))

    expect(screen.getByText('Blocked')).toBeInTheDocument()
  })

  it('renders an empty state as text when nothing is active', async () => {
    mocks.list.mockResolvedValue({ data: { data: [] }, error: null })

    render(await ActiveNowData({ orgId: 'org_1' }))

    expect(screen.getByText('Nothing active right now')).toBeInTheDocument()
  })

  it('banners a failure while preserving the section shell', async () => {
    mocks.list.mockResolvedValue({
      data: null,
      error: { code: 'projects/tenant-not-found', message: 'No org.' },
    })

    render(await ActiveNowData({ orgId: 'org_1' }))

    expect(
      screen.getByText('Active work could not be loaded')
    ).toBeInTheDocument()
  })
})

describe('Active Now polling', () => {
  it('retains successful rows when a refresh fails and recovers on the next interval', async () => {
    vi.useFakeTimers()
    mocks.active
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'network/offline', message: 'Offline' },
      })
      .mockResolvedValueOnce({ data: { data: [item('A-2')] }, error: null })
    const view = render(await ActiveNowData({ orgId: 'org_1', limit: 5 }))
    await act(() => vi.advanceTimersByTimeAsync(20000))
    expect(screen.getByText('A-1')).toBeInTheDocument()
    expect(screen.getByText('Offline')).toBeInTheDocument()
    await act(() => vi.advanceTimersByTimeAsync(20000))
    expect(screen.queryByText('A-1')).not.toBeInTheDocument()
    expect(screen.getByText('A-2')).toBeInTheDocument()
    expect(screen.queryByText('Offline')).not.toBeInTheDocument()
    view.unmount()
    await act(() => vi.advanceTimersByTimeAsync(20000))
    expect(mocks.active).toHaveBeenCalledTimes(2)
  })

  it('pauses while hidden and refreshes when visible without overlapping requests', async () => {
    vi.useFakeTimers()
    let hidden = true
    const visibility = vi
      .spyOn(document, 'hidden', 'get')
      .mockImplementation(() => hidden)
    let resolve!: (value: unknown) => void
    mocks.active.mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done
        })
    )
    const view = render(await ActiveNowData({ orgId: 'org_1' }))
    await act(() => vi.advanceTimersByTimeAsync(20000))
    expect(mocks.active).not.toHaveBeenCalled()
    hidden = false
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await act(() => vi.advanceTimersByTimeAsync(40000))
    expect(mocks.active).toHaveBeenCalledTimes(1)
    await act(async () => {
      resolve({ data: { data: [] }, error: null })
    })
    expect(screen.getByText('Nothing active right now')).toBeInTheDocument()
    view.unmount()
    visibility.mockRestore()
  })
})
