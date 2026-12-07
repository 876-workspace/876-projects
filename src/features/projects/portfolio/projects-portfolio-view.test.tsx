/** @vitest-environment jsdom */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { PortfolioProjectItem } from '@876/projects/project-reads'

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

      fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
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

  it('puts all five lifecycle choices in the heading and keeps search in Filter', () => {
    renderPortfolio('q=console')
    expect(screen.queryByLabelText('Status')).toBeNull()
    expect(screen.getByRole('button', { name: 'Filter' })).toBeVisible()
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(
      screen.getByRole('heading', { name: 'Projects: Active' })
    ).toBeVisible()
    fireEvent.click(
      screen.getByRole('button', { name: 'Change projects view' })
    )
    for (const name of [
      'All projects',
      'Active',
      'Paused',
      'Completed',
      'Canceled',
    ])
      expect(screen.getByRole('menuitem', { name })).toBeInTheDocument()
    expect(
      screen.getByRole('menuitem', { name: 'All projects' })
    ).toHaveAttribute('href', '/projects?q=console&status=all')
    expect(screen.queryByLabelText('Overdue')).toBeNull()
  })
})

describe('project marks', () => {
  it.each(['list', 'board'] as const)(
    'shows image and initials marks in the %s layout',
    (initialLayout) => {
      const items = [
        {
          project: {
            id: 'prj_logo',
            key: 'LOGO',
            name: 'Logo Project',
            status: 'active',
            health: 'on-track',
            identity: {
              icon: {
                kind: 'image',
                url: '/api/projects/logo',
                alt: 'Logo Project',
                fallback: { kind: 'initials' },
              },
            },
          },
        },
        {
          project: {
            id: 'prj_plain',
            key: 'PLAIN',
            name: 'Plain Project',
            status: 'active',
            health: 'on-track',
          },
        },
      ].map((item) => ({
        ...item,
        teams: [],
        memberUserIds: [],
        blockedIssueCount: 0,
        lastUpdateAt: null,
        progress: {
          work: {
            started: 0,
            notStarted: 0,
            completed: 0,
            total: 0,
            countRatio: null,
          },
          runs: { active: 0, failed: 0 },
        },
      })) as unknown as PortfolioProjectItem[]

      const { container } = render(
        <ProjectsPortfolioView
          items={items}
          people={{}}
          availableTeams={[]}
          availableCustomers={[]}
          savedViews={[]}
          activeViewId="active"
          appliedFilters={{ v: 1 }}
          canEdit={false}
          initialLayout={initialLayout}
        />
      )

      const scope =
        initialLayout === 'list' ? within(screen.getByRole('table')) : screen
      expect(scope.getByAltText('Logo Project')).toHaveAttribute(
        'src',
        '/api/projects/logo'
      )
      expect(
        scope.getByRole('img', { name: 'Plain Project' })
      ).toHaveTextContent('PP')
      expect(scope.getByRole('link', { name: 'Logo Project' })).toHaveAttribute(
        'href',
        '/projects/prj_logo'
      )
      expect(
        scope.getByRole('link', { name: 'Plain Project' })
      ).toHaveAttribute('href', '/projects/prj_plain')

      if (initialLayout === 'list') {
        const phoneRows = container.querySelectorAll(
          '[data-slot="data-table-rows"] li.ds-mrow'
        )
        expect(phoneRows).toHaveLength(2)
        const firstLead = phoneRows[0]!.querySelector('.ds-mrow-lead')!
        expect(
          within(firstLead as HTMLElement).getByRole('link', {
            name: 'Logo Project',
          })
        ).toHaveAttribute('href', '/projects/prj_logo')
        expect(phoneRows[0]!.querySelector('.ds-mrow-meta')).toHaveTextContent(
          'No lead'
        )
        expect(
          phoneRows[0]!.querySelector('.ds-mrow-trailing')
        ).toHaveTextContent('0/0')
      }
    }
  )

  it('renders the empty state when there are no projects', () => {
    renderPortfolio()
    expect(screen.getByText('No projects yet')).toBeInTheDocument()
  })
})
