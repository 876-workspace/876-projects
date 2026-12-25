import { cleanup, render, screen } from '@testing-library/react'
import { useEffect } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const route = vi.hoisted(() => ({ segments: [] as string[] }))

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useSelectedLayoutSegments: () => route.segments,
}))

const { RecordChrome } = await import('./record-chrome.js')

afterEach(cleanup)

describe('a record layout', () => {
  it('keeps one header mounted from one issue tab to the next', () => {
    const mounted = vi.fn()
    function Header() {
      useEffect(mounted, [])
      return <h1>ENG-1</h1>
    }
    const show = (segments: string[], page: string) => {
      route.segments = segments
      return (
        <RecordChrome kind="issue" header={<Header />}>
          <p>{page}</p>
        </RecordChrome>
      )
    }

    const { rerender } = render(show([], 'Overview'))
    const heading = screen.getByRole('heading', { name: 'ENG-1' })
    for (const tab of ['runs', 'files']) {
      rerender(show([tab], tab))
      expect(screen.getByText(tab)).toBeInTheDocument()
      expect(screen.getByRole('heading', { name: 'ENG-1' })).toBe(heading)
    }
    expect(mounted).toHaveBeenCalledOnce()

    // The edit form draws its own page, without the record's header.
    rerender(show(['edit'], 'Edit issue'))
    expect(screen.queryByRole('heading', { name: 'ENG-1' })).toBeNull()
    expect(screen.getByText('Edit issue')).toBeInTheDocument()
  })
})
