/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const replaceMock = vi.fn()
let currentSearch = ''
let currentPathname = '/m/contracts'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock }),
  usePathname: () => currentPathname,
  useSearchParams: () => new URLSearchParams(currentSearch),
}))

import { QuerySearchBar } from './query-search-bar'

beforeEach(() => {
  vi.useFakeTimers()
  replaceMock.mockReset()
  currentSearch = ''
  currentPathname = '/m/contracts'
})

afterEach(() => {
  vi.useRealTimers()
  cleanup()
})

describe('QuerySearchBar', () => {
  it('debounces query updates, defaults to current pathname, and drops pagination cursors', () => {
    currentSearch = 'status=open&after=cur_1&cursor=c2'
    render(<QuerySearchBar param="q" placeholder="Search contracts…" />)

    const input = screen.getByRole('textbox', { name: 'Search contracts…' })
    fireEvent.change(input, { target: { value: 'acme' } })

    expect(replaceMock).not.toHaveBeenCalled()
    vi.advanceTimersByTime(300)

    expect(replaceMock).toHaveBeenCalledWith('/m/contracts?status=open&q=acme')
  })

  it('applies immediately on Enter and respects explicit basePath and paramKey', () => {
    currentSearch = 'query=old&starting_after=tok'
    render(
      <QuerySearchBar
        basePath="/runs/ai-catalog"
        paramKey="query"
        placeholder="Search catalog…"
        ariaLabel="Search AI catalog"
      />
    )

    const input = screen.getByRole('textbox', { name: 'Search AI catalog' })
    expect(input).toHaveValue('old')

    fireEvent.change(input, { target: { value: '   ' } })
    fireEvent.keyDown(input, { key: 'Enter' })

    expect(replaceMock).toHaveBeenCalledTimes(1)
    expect(replaceMock).toHaveBeenCalledWith('/runs/ai-catalog')
  })
})
