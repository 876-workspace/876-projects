/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  usePathname: () => '/projects/p1/plans',
}))

import { ProjectsTabStrip } from './projects-tab-strip.js'

const tabs = [
  { label: 'Overview', href: '/projects/p1', exact: true },
  { label: 'Activity', href: '/projects/p1/activity' },
  { label: 'Plans', href: '/projects/p1/plans' },
]

afterEach(cleanup)

describe('ProjectsTabStrip', () => {
  it('links every section and marks the current route', () => {
    render(<ProjectsTabStrip tabs={tabs} />)

    expect(screen.getByRole('link', { name: 'Activity' })).toHaveAttribute(
      'href',
      '/projects/p1/activity'
    )
    expect(screen.getByRole('link', { name: 'Plans' })).toHaveAttribute(
      'aria-current',
      'page'
    )
  })

  it('matches the index tab exactly, not by prefix', () => {
    render(<ProjectsTabStrip tabs={tabs} />)

    expect(screen.getByRole('link', { name: 'Overview' })).not.toHaveAttribute(
      'aria-current',
      'page'
    )
  })

  it('renders every tab inside a labelled navigation rail', () => {
    render(<ProjectsTabStrip tabs={tabs} />)

    const nav = screen.getByRole('navigation', { name: 'Detail sections' })
    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(3)
    for (const link of links) {
      expect(nav).toContainElement(link)
    }
  })

  it('renders underline tabs keyed off aria-current', () => {
    render(<ProjectsTabStrip tabs={tabs} />)

    // The underline is drawn by .projects-tab[aria-current='page']::after,
    // so every tab shares one class and only the current one is marked.
    for (const name of ['Plans', 'Activity'])
      expect(screen.getByRole('link', { name })).toHaveClass('projects-tab')
    expect(screen.getByRole('link', { name: 'Plans' })).toHaveAttribute(
      'aria-current',
      'page'
    )
    expect(screen.getByRole('link', { name: 'Activity' })).not.toHaveAttribute(
      'aria-current'
    )
  })

  it('updates overflow cues as the track scrolls and resizes', () => {
    const { unmount } = render(<ProjectsTabStrip tabs={tabs} />)
    const track = screen.getByRole('navigation')
      .firstElementChild as HTMLElement
    Object.defineProperties(track, {
      scrollWidth: { configurable: true, value: 600 },
      clientWidth: { configurable: true, value: 200 },
      scrollLeft: { configurable: true, writable: true, value: 0 },
    })

    fireEvent(window, new Event('resize'))
    expect(track.dataset.fadeLeft).toBe('false')
    expect(track.dataset.fadeRight).toBe('true')

    track.scrollLeft = 200
    fireEvent.scroll(track)
    expect(track.dataset.fadeLeft).toBe('true')
    expect(track.dataset.fadeRight).toBe('true')

    track.scrollLeft = 400
    fireEvent.scroll(track)
    expect(track.dataset.fadeRight).toBe('false')

    Object.defineProperty(track, 'clientWidth', { value: 600 })
    track.scrollLeft = 0
    fireEvent(window, new Event('resize'))
    expect(track.dataset.fadeLeft).toBe('false')
    expect(track.dataset.fadeRight).toBe('false')

    unmount()
    track.scrollLeft = 200
    fireEvent.scroll(track)
    expect(track.dataset.fadeLeft).toBe('false')
  })

  it('scrolls the selected link into view', () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')
    render(<ProjectsTabStrip tabs={tabs} />)
    expect(scroll).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' })
    expect(scroll.mock.instances.at(-1)).toBe(
      screen.getByRole('link', { name: 'Plans' })
    )
    scroll.mockRestore()
  })
})
