/** @vitest-environment jsdom */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  search: '',
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mocks.push,
    replace: mocks.replace,
    refresh: mocks.refresh,
  }),
  usePathname: () => '/projects',
  useSearchParams: () => new URLSearchParams(mocks.search),
}))

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string
    children: ReactNode
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}))

const { ProjectsPortfolioView } = await import('./projects-portfolio-view.js')

function renderPortfolio(search = '') {
  mocks.search = search
  return render(
    <ProjectsPortfolioView
      items={[]}
      people={{}}
      availableTeams={[]}
      availableCustomers={[]}
      savedViews={[]}
      activeViewId="active"
      appliedFilters={{ v: 1 }}
      canEdit={false}
    />
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.search = ''
})

afterEach(cleanup)

describe('ProjectsPortfolioView search and filter navigation', () => {
  it('uses router.replace for debounced search updates', () => {
    vi.useFakeTimers()
    try {
      renderPortfolio('status=all')

      fireEvent.change(screen.getByLabelText('Search projects'), {
        target: { value: 'console' },
      })

      expect(mocks.replace).not.toHaveBeenCalled()
      expect(mocks.push).not.toHaveBeenCalled()

      act(() => {
        vi.advanceTimersByTime(300)
      })

      expect(mocks.replace).toHaveBeenCalledTimes(1)
      expect(mocks.replace).toHaveBeenCalledWith(
        '/projects?status=all&q=console'
      )
      expect(mocks.push).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('opens the single Filter menu and keeps router.push for select and signal filter changes', () => {
    renderPortfolio('q=console')

    fireEvent.click(screen.getByRole('button', { name: 'Filter' }))

    fireEvent.change(screen.getByLabelText('Status'), {
      target: { value: 'paused' },
    })
    expect(mocks.push).toHaveBeenCalledWith('/projects?q=console&status=paused')
    expect(mocks.replace).not.toHaveBeenCalled()

    fireEvent.click(screen.getByLabelText('Overdue'))
    expect(mocks.push).toHaveBeenCalledWith('/projects?q=console&overdue=true')
    expect(mocks.replace).not.toHaveBeenCalled()
  })
})
