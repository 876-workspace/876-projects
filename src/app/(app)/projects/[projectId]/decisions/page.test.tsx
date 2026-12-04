/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  list: vi.fn(async () => ({ data: { data: [] }, error: null })),
}))

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/projects/prj_1/decisions',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: async () => ({}),
  requireProjectsContext: async () => ({ orgId: 'org_1' }),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: {
      retrieve: async () => ({ data: { id: 'prj_1', name: 'Alpha' } }),
    },
    delivery: { decisions: { listForProject: mocks.list } },
    knowledge: {
      glossaryTerms: { list: async () => ({ data: { data: [] } }) },
    },
  },
}))
vi.mock('../_components/project-breadcrumb.js', () => ({
  ProjectBreadcrumb: () => null,
}))
vi.mock('../_components/project-tabs.js', () => ({ ProjectTabs: () => null }))

import ProjectDecisionsPage from './page'

afterEach(() => {
  cleanup()
  mocks.list.mockClear()
})

function page(status?: string) {
  return ProjectDecisionsPage({
    params: Promise.resolve({ projectId: 'prj_1' }),
    searchParams: Promise.resolve({ status }),
  })
}

describe('Project Decisions status views', () => {
  it('keeps the Inbox default and offers lifecycle choices in the heading', async () => {
    render(await page())
    expect(
      screen.getByRole('heading', { name: 'Alpha Decisions: Inbox' })
    ).toBeVisible()
    expect(screen.queryByRole('navigation')).toBeNull()
    fireEvent.click(
      screen.getByRole('button', { name: 'Change alpha decisions view' })
    )
    for (const name of [
      'Inbox',
      'All decisions',
      'Proposed',
      'Accepted',
      'Rejected',
      'Replaced',
    ])
      expect(screen.getByRole('menuitem', { name })).toBeInTheDocument()
  })

  it.each([
    ['accepted', ['accepted']],
    ['all', ['proposed', 'accepted', 'rejected', 'superseded']],
  ] as const)(
    'loads the %s status view from the server',
    async (status, statuses) => {
      render(await page(status))
      expect(mocks.list).toHaveBeenCalledExactlyOnceWith('org_1', 'prj_1', {
        status: statuses,
      })
      fireEvent.click(screen.getByRole('button', { name: 'Filter' }))
      expect(screen.queryByRole('checkbox')).toBeNull()
    }
  )
})
