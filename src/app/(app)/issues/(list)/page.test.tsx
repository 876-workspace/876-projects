/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  defaultViewRef: undefined as string | undefined,
  query: vi.fn(),
  omitCompletedStates: false,
  search: '',
  savedViews: [] as Array<{ id: string; name: string; filters: unknown }>,
}))

vi.mock('@/lib/personalization/view-preference-store', () => ({
  readPersonalViews: async () => ({
    data: {
      views: {
        'issues.status': { defaultViewRef: mocks.defaultViewRef ?? null, favoriteViewRefs: [] },
      },
      revision: 1,
    },
    error: null,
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
      ...(mocks.omitCompletedStates ? [] : [{ id: 'done', key: 'same-key', category: 'completed' }]),
      { id: 'canceled', category: 'canceled' },
    ],
  }),
}))
vi.mock('@/lib/clients/projects', () => {
  const list = async () => ({ data: { data: [] } })
  return {
    projects: {
      projects: { list },
      labels: { list },
      savedViews: { list: async () => ({ data: { data: mocks.savedViews } }) },
    },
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
  mocks.omitCompletedStates = false
  mocks.savedViews = []
  mocks.query.mockClear()
})

describe('Issues page status views', () => {
  it('uses the visible completed state ids and the requested close-time order', async () => {
    render(await IssuesPage({ searchParams: Promise.resolve({ status: 'completed', order: 'completed', group: 'none' }) }))
    expect(mocks.query).toHaveBeenCalledWith(expect.objectContaining({ statusIds: ['done'], order: 'completed' }))
  })

  it('does not broaden a completed-only view when no completed state is readable', async () => {
    mocks.omitCompletedStates = true
    render(await IssuesPage({ searchParams: Promise.resolve({ status: 'completed', order: 'completed' }) }))
    expect(mocks.query).not.toHaveBeenCalled()
    expect(screen.getByText('No completed issues.')).toBeVisible()
  })

  it('does not apply an implicit status to a workspace saved view', async () => {
    const filter = {
      v: 1,
      root: {
        kind: 'group',
        op: 'and',
        children: [{ kind: 'condition', field: 'status', operator: 'is', value: 'done' }],
      },
    }
    mocks.defaultViewRef = 'system:active'
    mocks.savedViews = [{ id: 'view_done', name: 'Finished work', filters: filter }]
    const view = render(await IssuesPage({ searchParams: Promise.resolve({ view: 'view_done' }) }))
    expect(mocks.query).toHaveBeenLastCalledWith(
      expect.objectContaining({ statusIds: undefined, filter })
    )
    view.rerender(await IssuesPage({
      searchParams: Promise.resolve({ view: 'view_done', status: 'started' }),
    }))
    expect(mocks.query).toHaveBeenLastCalledWith(
      expect.objectContaining({ statusIds: ['started'], filter })
    )
  })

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

  it('applies a readable saved default and uses an explicit route or active fallback otherwise', async () => {
    const filter = {
      v: 1,
      root: { kind: 'group', op: 'and', children: [
        { kind: 'condition', field: 'status', operator: 'is', value: 'done' },
      ] },
    }
    mocks.defaultViewRef = 'saved:view_done'
    mocks.savedViews = [{ id: 'view_done', name: 'Finished work', filters: filter }]
    const view = render(await IssuesPage({ searchParams: Promise.resolve({}) }))
    expect(mocks.query).toHaveBeenLastCalledWith(expect.objectContaining({ statusIds: undefined, filter }))
    expect(screen.getByRole('heading', { name: 'Issues: Finished work' })).toBeVisible()
    view.rerender(await IssuesPage({ searchParams: Promise.resolve({ view: 'all' }) }))
    expect(mocks.query).toHaveBeenLastCalledWith(expect.objectContaining({ statusIds: ['backlog', 'todo', 'started'] }))
    mocks.savedViews = []
    view.rerender(await IssuesPage({ searchParams: Promise.resolve({}) }))
    expect(mocks.query).toHaveBeenLastCalledWith(expect.objectContaining({ statusIds: ['backlog', 'todo', 'started'] }))
  })

  it.each([
    ['system:mine', 'assignee'],
    ['system:created', 'creator'],
  ])('applies built-in default %s to the authenticated viewer', async (ref, field) => {
    mocks.defaultViewRef = ref
    render(await IssuesPage({ searchParams: Promise.resolve({}) }))
    expect(mocks.query).toHaveBeenCalledWith(expect.objectContaining({ [field]: 'user_1' }))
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
