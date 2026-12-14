import { fireEvent, render, screen, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { createIssueFilter } from '@876/projects/contracts'
import { WorkspaceIssueFilterBar } from './workspace-issue-filter-bar'

const router = vi.hoisted(() => ({ refresh: vi.fn(), push: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('../components/issue-filter-bar.js', () => ({
  IssueFilterBar: ({
    titleView,
    filterFooter,
  }: {
    titleView: ReactNode
    filterFooter: ReactNode
  }) => (
    <>
      <header>{titleView}</header>
      <aside>{filterFooter}</aside>
    </>
  ),
}))
vi.mock('@/design-system/data/view-heading', () => ({
  ViewHeading: ({ menuActions }: { menuActions: ReactNode }) => (
    <>{menuActions}</>
  ),
}))
vi.mock('@/design-system/overlays/dropdown-menu', () => ({
  DropdownMenuItem: ({
    children,
    onClick,
  }: {
    children: ReactNode
    onClick: () => void
  }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
}))

const common = {
  heading: { label: 'Issues' },
  toolbar: {
    action: '/issues' as const,
    values: {},
    groupBy: 'none' as const,
    projects: [],
    labels: [],
    members: [],
  },
  snapshot: {
    filters: createIssueFilter(),
    display: { layout: 'list' as const },
  },
  userId: 'viewer',
  canEdit: true,
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

it('offers save from the title and filter bar and creates a personal workspace view on submit', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(
      Response.json({ data: { id: 'view-1' } }, { status: 201 })
    )
  vi.stubGlobal('fetch', fetchMock)
  render(<WorkspaceIssueFilterBar {...common} />)
  expect(screen.getAllByRole('button', { name: 'Save view' })).toHaveLength(2)
  fireEvent.click(screen.getAllByRole('button', { name: 'Save view' })[0]!)
  const dialog = screen.getByRole('dialog')
  fireEvent.change(within(dialog).getByRole('textbox', { name: 'Name' }), {
    target: { value: 'My view' },
  })
  expect(fetchMock).not.toHaveBeenCalled()
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }))
  await vi.waitFor(() =>
    expect(router.push).toHaveBeenCalledWith('/issues?view=view-1')
  )
  expect(fetchMock.mock.calls[0]![0]).toBe('/api/saved-views')
  expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toMatchObject({
    name: 'My view',
    subjectType: 'issue',
    scopeType: 'tenant',
    visibility: 'personal',
  })
})

it('does not expose edit actions without projects.edit or make someone else’s shared view personal', () => {
  const view = {
    id: 'shared',
    name: 'Shared view',
    visibility: 'shared' as const,
    ownerUserId: 'someone',
  }
  const output = render(
    <WorkspaceIssueFilterBar {...common} view={view} canEdit={false} />
  )
  expect(screen.queryByText('Delete view')).not.toBeInTheDocument()
  output.rerender(<WorkspaceIssueFilterBar {...common} view={view} />)
  expect(screen.getAllByText('Save as new view')).toHaveLength(2)
  expect(screen.getAllByText('Rename view')).toHaveLength(2)
  expect(screen.queryByText('Make personal')).not.toBeInTheDocument()
})

it('requires an explicit confirmation before deleting and preserves the current view on failure', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(Response.json({ error: 'Denied' }, { status: 403 }))
  vi.stubGlobal('fetch', fetchMock)
  render(
    <WorkspaceIssueFilterBar
      {...common}
      view={{
        id: 'mine',
        name: 'Mine',
        visibility: 'personal',
        ownerUserId: 'viewer',
      }}
    />
  )
  fireEvent.click(screen.getAllByRole('button', { name: 'Delete view' })[0]!)
  expect(fetchMock).not.toHaveBeenCalled()
  fireEvent.click(
    within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete' })
  )
  expect(await screen.findByRole('alert')).toHaveTextContent('Denied')
  expect(router.push).not.toHaveBeenCalled()
})
