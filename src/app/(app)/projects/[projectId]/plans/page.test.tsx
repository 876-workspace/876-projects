/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  list: vi.fn(async () => ({
    data: { data: [], has_more: false },
    error: null,
  })),
}))

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/projects/prj_1/plans',
  useSearchParams: () => new URLSearchParams(),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: async () => ({}),
  requireProjectsContext: async () => ({ orgId: 'org_1' }),
}))
vi.mock('@/lib/auth/access-context', () => ({ canAccess: () => false }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: {
      retrieve: async () => ({ data: { id: 'prj_1', name: 'Alpha' } }),
    },
    plans: { list: mocks.list },
  },
}))
vi.mock('../_components/project-breadcrumb.js', () => ({
  ProjectBreadcrumb: () => null,
}))
vi.mock('../_components/project-tabs.js', () => ({ ProjectTabs: () => null }))

import PlansPage from './page'

afterEach(() => {
  cleanup()
  mocks.list.mockClear()
})

describe('Project Plans status views', () => {
  it.each([
    [undefined, 'active', 'Plans: Active'],
    ['completed', 'completed', 'Plans: Completed'],
    ['all', undefined, 'All plans'],
  ])(
    'queries the matching lifecycle view for %s',
    async (status, apiStatus, title) => {
      render(
        await PlansPage({
          params: Promise.resolve({ projectId: 'prj_1' }),
          searchParams: Promise.resolve({ status, kind: 'project', q: 'Plan' }),
        })
      )
      expect(mocks.list).toHaveBeenCalledExactlyOnceWith(
        'org_1',
        'prj_1',
        expect.objectContaining({
          status: apiStatus,
          kind: 'project',
          q: 'Plan',
        })
      )
      expect(screen.getByRole('heading', { name: title })).toBeVisible()
    }
  )
})
