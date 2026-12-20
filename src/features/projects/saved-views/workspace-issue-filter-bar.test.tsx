/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  createIssueFilter,
} from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
  usePathname: () => '/issues',
  useSearchParams: () => new URLSearchParams(),
}))

vi.mock('@/features/projects/components/issue-filter-bar', () => ({
  IssueFilterBar: () => <div data-testid="issue-filter-bar" />,
}))

import { WorkspaceIssueFilterBar } from './workspace-issue-filter-bar'

const fetchMock = vi.fn<typeof fetch>()

function renderBar(
  overrides: Partial<ComponentProps<typeof WorkspaceIssueFilterBar>> = {}
) {
  return render(
    <WorkspaceIssueFilterBar
      heading={{ label: 'Issues' }}
      toolbar={{
        action: '/issues',
        values: {},
        groupBy: 'none',
        projects: [],
        labels: [],
        members: [],
      }}
      snapshot={{
        filters: createIssueFilter([
          {
            kind: 'condition',
            field: 'priority',
            operator: 'is',
            value: 'high',
          },
        ]),
        display: { layout: 'list', groupBy: 'priority' },
      }}
      canEdit
      {...overrides}
    />
  )
}

beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  fetchMock.mockReset()
  mocks.push.mockReset()
  mocks.refresh.mockReset()
  vi.unstubAllGlobals()
})

describe('WorkspaceIssueFilterBar', () => {
  it('saves the current URL filter state as a tenant-scoped workspace view', async () => {
    fetchMock.mockResolvedValue(
      Response.json({ data: { id: 'view_created', name: 'High priority' }, error: null })
    )
    renderBar()

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    await waitFor(() =>
      expect(screen.getByRole('menuitem', { name: 'Save view' })).toBeEnabled()
    )
    fireEvent.click(screen.getByRole('menuitem', { name: 'Save view' }))
    fireEvent.change(screen.getByLabelText('View Name'), {
      target: { value: 'High priority' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/saved-views',
      expect.objectContaining({ method: 'POST' })
    )
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual({
      subjectType: 'issue',
      scopeType: 'tenant',
      name: 'High priority',
      visibility: 'personal',
      filters: createIssueFilter([
        {
          kind: 'condition',
          field: 'priority',
          operator: 'is',
          value: 'high',
        },
      ]),
      display: {
        layout: 'list',
        groupBy: 'priority',
      },
    })
    expect(mocks.push).toHaveBeenCalledWith('/issues?view=view_created')
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('renames the active view and deletes it through the saved-view endpoints', async () => {
    const view = {
      id: 'view_1',
      name: 'Triage',
      visibility: 'personal' as const,
    }
    fetchMock
      .mockResolvedValueOnce(Response.json({ data: { id: view.id, name: 'Renamed' }, error: null }))
      .mockResolvedValueOnce(Response.json({ data: { deleted: true }, error: null }))
    renderBar({ view })

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    await waitFor(() =>
      expect(screen.getByRole('menuitem', { name: 'Rename view' })).toBeEnabled()
    )
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename view' }))
    fireEvent.change(screen.getByLabelText('Rename saved view'), {
      target: { value: 'Renamed' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Confirm rename' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(fetchMock.mock.calls[0]).toEqual([
      '/api/saved-views/view_1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ name: 'Renamed' }),
      }),
    ])

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    await waitFor(() =>
      expect(screen.getByRole('menuitem', { name: 'Delete view' })).toBeEnabled()
    )
    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete view' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expect(fetchMock.mock.calls[1]).toEqual([
      '/api/saved-views/view_1',
      expect.objectContaining({ method: 'DELETE' }),
    ])
    expect(mocks.push).toHaveBeenCalledWith('/issues')
    expect(mocks.refresh).toHaveBeenCalledTimes(2)
  })

  it('does not expose saved-view actions without projects.edit', () => {
    renderBar({
      canEdit: false,
      view: { id: 'view_1', name: 'Triage', visibility: 'shared' },
    })

    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull()
    expect(screen.queryByText('Save view')).toBeNull()
    expect(screen.queryByText('Rename view')).toBeNull()
    expect(screen.queryByText('Delete view')).toBeNull()
  })

  it('does not expose edit actions for an active view without projects.edit', () => {
    renderBar({
      canEdit: false,
      view: { id: 'view_1', name: 'Triage', visibility: 'shared' },
    })

    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull()
    expect(screen.queryByText('Save as new view')).toBeNull()
    expect(screen.queryByText('Rename view')).toBeNull()
    expect(screen.queryByText('Delete view')).toBeNull()
  })

  it('rejects saving when the effective filters cannot be represented', () => {
    renderBar({ snapshot: null })

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Save view' }))

    expect(
      screen.getByRole('alert', { name: '' })
    ).toHaveTextContent('Remove search, archived or unsupported filters')
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('shows Save as new view and lets an editor share or make a view private', async () => {
    const view = {
      id: 'view_1',
      name: 'Triage',
      visibility: 'personal' as const,
    }
    fetchMock.mockResolvedValue(
      Response.json({ data: { ...view, visibility: 'shared' }, error: null })
    )
    renderBar({ view })

    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    expect(
      screen.getByRole('menuitem', { name: 'Save as new view' })
    ).toBeInTheDocument()
    fireEvent.click(
      await screen.findByRole('menuitem', { name: 'Share with team' })
    )

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(fetchMock.mock.calls[0]).toEqual([
      '/api/saved-views/view_1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ visibility: 'shared' }),
      }),
    ])
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
  })
})
