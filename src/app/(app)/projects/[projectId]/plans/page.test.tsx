/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  viewList: vi.fn(async () => ({ data: { data: [] as unknown[] }, error: null })),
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
  requireProjectsContext: async () => ({ orgId: 'org_1', userId: 'usr_1' }),
}))
vi.mock('@/lib/auth/access-context', () => ({ canAccess: () => false }))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    projects: {
      retrieve: async () => ({ data: { id: 'prj_1', name: 'Alpha' } }),
    },
    plans: { list: mocks.list },
    goals: { list: async () => ({ data: { data: [] }, error: null }) },
    savedViews: { list: mocks.viewList },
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
  mocks.viewList.mockClear()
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

  it('applies its own saved view to the owning Project query and supports an explicit cleared filter', async () => {
    mocks.viewList.mockResolvedValueOnce({ error: null, data: { data: [{
      id: 'sv_1', name: 'Completed design', subjectType: 'plan',
      scopeType: 'project', scopeId: 'prj_1', visibility: 'personal',
      filters: { v: 1, status: 'completed', kind: 'exploration', q: 'design' },
    }] } })
    render(await PlansPage({ params: Promise.resolve({ projectId: 'prj_1' }),
      searchParams: Promise.resolve({ view: 'sv_1', q: '' }) }))
    expect(mocks.viewList).toHaveBeenCalledWith('org_1', {
      subjectType: 'plan', scopeType: 'project', scopeId: 'prj_1', actorUserId: 'usr_1',
    })
    expect(mocks.list).toHaveBeenCalledExactlyOnceWith('org_1', 'prj_1',
      expect.objectContaining({ status: 'completed', kind: 'exploration', q: undefined }))
    expect(screen.getByRole('heading', { name: 'Plans: Completed design' })).toBeVisible()
  })

  it('does not query plans when an explicit saved view is hidden or from a different project', async () => {
    mocks.viewList.mockResolvedValueOnce({ error: null, data: { data: [{
      id: 'sv_other', name: 'Not ours', subjectType: 'plan',
      scopeType: 'project', scopeId: 'prj_2', visibility: 'personal',
      filters: { v: 1, status: 'all' },
    }] } })
    render(await PlansPage({ params: Promise.resolve({ projectId: 'prj_1' }),
      searchParams: Promise.resolve({ view: 'sv_other' }) }))
    expect(mocks.list).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Plans view unavailable')
  })

})
