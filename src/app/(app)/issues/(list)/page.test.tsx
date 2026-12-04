/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  defaultViewRef: undefined as string | undefined,
  query: vi.fn(),
  search: '',
}))

vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: () => ({
      value: JSON.stringify({
        defaultViewRef: mocks.defaultViewRef ?? null,
        favoriteViewRefs: [],
      }),
    }),
  }),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => '/issues',
  useSearchParams: () => new URLSearchParams(mocks.search),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireAppAccess: async () => ({ permissions: [] }),
  requireProjectsContext: async () => ({ orgId: 'org_1', userId: 'user_1' }),
}))
vi.mock('@/lib/auth/access-context', () => ({ canAccess: () => false }))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: async () => ({ labels: {} }),
}))
vi.mock('@/features/projects/workflow-state-options', () => ({
  loadWorkflowStateOptions: async () => ({
    states: [],
    scopedStates: [
      { id: 'backlog', category: 'backlog' },
      { id: 'todo', category: 'unstarted' },
      { id: 'started', key: 'same-key', category: 'started' },
      { id: 'done', key: 'same-key', category: 'completed' },
      { id: 'canceled', category: 'canceled' },
    ],
  }),
}))
vi.mock('@/lib/clients/projects', () => {
  const list = async () => ({ data: { data: [] } })
  return {
    projects: { projects: { list }, labels: { list }, savedViews: { list } },
  }
})
vi.mock('@/features/projects/components/issues-data', () => ({
  IssuesData: ({ query }: { query: unknown }) => {
    mocks.query(query)
    return null
  },
}))

import IssuesPage from './page'

afterEach(() => {
  cleanup()
  mocks.defaultViewRef = undefined
  mocks.search = ''
  mocks.query.mockClear()
})

describe('Issues page status views', () => {
  it('defaults to all three active workflow categories', async () => {
    render(await IssuesPage({ searchParams: Promise.resolve({}) }))
    expect(mocks.query).toHaveBeenCalledWith(
      expect.objectContaining({ statusIds: ['backlog', 'todo', 'started'] })
    )
    expect(screen.getByRole('heading', { name: 'Active issues' })).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: /^Filter/ }))
    expect(screen.queryByLabelText('State')).toBeNull()
    expect(screen.getByLabelText('Search issues')).toBeInTheDocument()
  })

  it('maps a personal default by state ID and lets explicit All override it', async () => {
    mocks.defaultViewRef = 'system:completed'
    const view = render(await IssuesPage({ searchParams: Promise.resolve({}) }))
    expect(mocks.query).toHaveBeenLastCalledWith(
      expect.objectContaining({ statusIds: ['done'] })
    )
    expect(
      screen.getByRole('heading', { name: 'Completed issues' })
    ).toBeVisible()
    fireEvent.click(screen.getByRole('button', { name: 'Change issues view' }))
    expect(
      screen.getByRole('menuitem', { name: 'Canceled issues' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('menuitem', { name: 'All issues' })
    ).toHaveAttribute('href', '/issues?status=all')

    mocks.search = 'status=all'
    view.rerender(
      await IssuesPage({ searchParams: Promise.resolve({ status: 'all' }) })
    )
    expect(mocks.query).toHaveBeenLastCalledWith(
      expect.objectContaining({ statusIds: undefined })
    )
    expect(screen.getByRole('heading', { name: 'All issues' })).toBeVisible()
  })
})
