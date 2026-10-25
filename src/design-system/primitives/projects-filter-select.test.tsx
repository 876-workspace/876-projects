/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ push: vi.fn(), search: '' }))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push }),
  usePathname: () => '/issues',
  useSearchParams: () => new URLSearchParams(mocks.search),
}))

const { ProjectsFilterSelect } = await import('./projects-filter-select.js')

const OPTIONS = [
  { value: 'all', label: 'State: All', href: '/issues' },
  { value: 'in-progress', label: 'State: In Progress', href: '/issues?status=in-progress' },
  { value: 'done', label: 'State: Done', href: '/issues?status=done' },
]

beforeEach(() => {
  vi.clearAllMocks()
  mocks.search = ''
})

afterEach(cleanup)

describe('ProjectsFilterSelect', () => {
  it('navigates to the option href by default', () => {
    render(
      <ProjectsFilterSelect
        options={OPTIONS}
        value="all"
        ariaLabel="Filter by state"
      />
    )

    fireEvent.change(screen.getByLabelText('Filter by state'), {
      target: { value: 'done' },
    })

    expect(mocks.push).toHaveBeenCalledWith('/issues?status=done')
  })

  it('preserves other params in param mode and clears cursors', () => {
    mocks.search = 'project=prj_1&after=cur'
    render(
      <ProjectsFilterSelect
        options={OPTIONS}
        value="all"
        ariaLabel="Filter by state"
        paramKey="status"
        defaultValue="all"
      />
    )

    fireEvent.change(screen.getByLabelText('Filter by state'), {
      target: { value: 'in-progress' },
    })

    expect(mocks.push).toHaveBeenCalledWith(
      '/issues?project=prj_1&status=in-progress'
    )
  })

  it('removes the param for the default value in param mode', () => {
    mocks.search = 'project=prj_1&status=done'
    render(
      <ProjectsFilterSelect
        options={OPTIONS}
        value="done"
        ariaLabel="Filter by state"
        paramKey="status"
        defaultValue="all"
      />
    )

    fireEvent.change(screen.getByLabelText('Filter by state'), {
      target: { value: 'all' },
    })

    expect(mocks.push).toHaveBeenCalledWith('/issues?project=prj_1')
  })
})
