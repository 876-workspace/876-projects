import type { TimeEntry } from '@876/projects/shared/time/index'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  deleteEntry: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mocks.push,
    replace: mocks.replace,
    refresh: mocks.refresh,
  }),
}))
vi.mock('@/lib/client/time', () => ({
  timeClient: { deleteEntry: mocks.deleteEntry },
}))

const { TimeEntriesPanel } = await import('./time-entries-panel.js')
import type { ProjectsTimeRow } from './time-entry-rows.js'

const PROJECTS = [{ id: 'prj_1', name: 'Website rebuild' }]

function timeEntry(): TimeEntry {
  return {
    object: 'time-entry',
    id: 'tte_1',
    organizationId: 'org_1',
    workerId: 'usr_1',
    workDate: '2024-01-15',
    startedAt: 1704273300,
    endedAt: 1704278700,
    durationMinutes: 90,
    source: 'manual',
    note: null,
    contextService: 'projects',
    contextResource: 'project',
    contextId: 'prj_1',
    parentContextResource: 'project',
    parentContextId: 'prj_1',
    approvalStatus: 'draft',
    timesheetId: null,
    createdBy: 'usr_1',
    createdAt: 1704273300,
    updatedAt: 1704273300,
  }
}

function row(overrides: Partial<ProjectsTimeRow> = {}): ProjectsTimeRow {
  return {
    ...timeEntry(),
    contextLabel: 'Website rebuild',
    workerLabel: 'Ada Lovelace',
    locked: false,
    ...overrides,
  }
}

const PANEL = {
  projects: PROJECTS,
  baseHref: '/time?from=1&to=2',
  defaultDate: '2024-01-15',
  canEdit: true,
  createOpen: false,
  editingEntry: null,
  emptyTitle: 'No time logged in this period.',
} as const

beforeEach(() => {
  vi.clearAllMocks()
  mocks.deleteEntry.mockResolvedValue({
    data: { object: 'time-entry', id: 'tte_1', deleted: true },
    error: null,
  })
})

describe('TimeEntriesPanel', () => {
  it('shows the empty title when there is nothing to list', () => {
    render(<TimeEntriesPanel rows={[]} {...PANEL} />)

    expect(
      screen.getByText('No time logged in this period.')
    ).toBeInTheDocument()
  })

  it('lists rows with their project and worker context visible in desktop and phone views', () => {
    const { container } = render(<TimeEntriesPanel rows={[row()]} {...PANEL} />)

    const table = screen.getByRole('table')
    expect(
      within(table).getByRole('link', { name: 'Website rebuild' })
    ).toHaveAttribute('href', '/time?from=1&to=2/tte_1')

    const phoneRow = container.querySelector(
      '[data-slot="data-table-rows"] li.ds-mrow'
    )!
    expect(
      within(phoneRow.querySelector('.ds-mrow-lead') as HTMLElement).getByRole(
        'link',
        { name: 'Website rebuild' }
      )
    ).toHaveAttribute('href', '/time?from=1&to=2/tte_1')
    expect(phoneRow.querySelector('.ds-mrow-trailing')).toHaveTextContent(
      'draft'
    )
    expect(phoneRow.querySelector('.ds-mrow-meta')).toHaveTextContent(
      '2024-01-15'
    )
  })

  it('hides row actions entirely when the viewer cannot edit', () => {
    render(<TimeEntriesPanel rows={[row()]} {...PANEL} canEdit={false} />)

    expect(screen.queryByRole('button', { name: /Actions for/ })).toBeNull()
  })

  it('keeps Edit and Delete out of the ··· menu for locked rows', async () => {
    const user = userEvent.setup()
    render(<TimeEntriesPanel rows={[row({ locked: true })]} {...PANEL} />)

    const table = screen.getByRole('table')
    await user.click(
      within(table).getByRole('button', { name: 'Actions for Website rebuild' })
    )
    await screen.findByRole('menu')

    expect(screen.queryByRole('menuitem', { name: 'Edit' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Delete' })).toBeNull()
    expect(within(table).getByText('Locked')).toBeInTheDocument()
  })

  it('routes edits through the entry query param', async () => {
    const user = userEvent.setup()
    render(<TimeEntriesPanel rows={[row()]} {...PANEL} />)

    const table = screen.getByRole('table')
    await user.click(
      within(table).getByRole('button', { name: 'Actions for Website rebuild' })
    )
    await user.click(await screen.findByRole('menuitem', { name: 'Edit' }))

    expect(mocks.push).toHaveBeenCalledTimes(1)
    expect(mocks.push).toHaveBeenCalledWith(
      expect.stringContaining('entry=tte_1')
    )
  })

  it('does not navigate when choosing a row menu item', async () => {
    const user = userEvent.setup()
    render(<TimeEntriesPanel rows={[row()]} {...PANEL} />)

    const table = screen.getByRole('table')
    await user.click(
      within(table).getByRole('button', { name: 'Actions for Website rebuild' })
    )
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))

    expect(screen.getByText('Delete entry')).toBeInTheDocument()
    expect(mocks.push).not.toHaveBeenCalled()
  })

  it('deletes through the browser Time client and refreshes', async () => {
    const user = userEvent.setup()
    render(<TimeEntriesPanel rows={[row()]} {...PANEL} />)

    const table = screen.getByRole('table')
    await user.click(
      within(table).getByRole('button', { name: 'Actions for Website rebuild' })
    )
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(mocks.deleteEntry).toHaveBeenCalledWith('tte_1')
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('reports a delete the service refuses', async () => {
    const user = userEvent.setup()
    mocks.deleteEntry.mockResolvedValue({
      data: null,
      error: { code: 'time/entry-locked', message: 'Locked.' },
    })

    render(<TimeEntriesPanel rows={[row()]} {...PANEL} />)

    const table = screen.getByRole('table')
    await user.click(
      within(table).getByRole('button', { name: 'Actions for Website rebuild' })
    )
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    expect(
      screen.getByText('The entry could not be deleted')
    ).toBeInTheDocument()
  })
})
