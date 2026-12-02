/** @vitest-environment jsdom */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import type { Label, Project } from '@876/projects/contracts'
import {
  createIssueFilter,
  decodeIssueFilterParam,
  encodeIssueFilterParam,
  type IssueFilter,
} from '@876/projects/contracts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import type { IssueGroupBy, IssueSearchParams } from '@/types/issues'

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  search: '',
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: mocks.push,
    replace: mocks.replace,
    refresh: vi.fn(),
  }),
  usePathname: () => '/issues',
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

const { IssueFilterBar } = await import('./issue-filter-bar.js')

function makeProject(): Project {
  return {
    object: 'projects.project',
    id: 'prj_1',
    tenantId: 'tnt_1',
    name: 'Console',
    key: 'CON',
    slug: 'console',
    description: null,
    leadUserId: null,
    leadMembershipId: null,
    visibility: 'organization',
    priority: 'none',
    startDatePrecision: 'day',
    targetDatePrecision: 'day',
    revision: 0,
    status: 'active',
    health: 'on-track',
    startDate: null,
    targetDate: null,
    nextIssueNumber: 1,
    customerId: null,
    defaultWorkItemTypeId: null,
    position: 0,
    archivedAt: null,
    createdAt: 1,
    updatedAt: 1,
    memberCount: 1,
    updateCadence: 'off',
    updateStale: false,
    nextUpdateDue: null,
    customFields: [],
  }
}

function makeLabel(): Label {
  return {
    object: 'projects.label',
    id: 'lbl_1',
    tenantId: 'tnt_1',
    name: 'bug',
    color: '#ff0000',
    description: null,
    createdAt: 1,
    updatedAt: 1,
  }
}

const MEMBERS = [{ userId: 'user_1', label: 'Alex' }]
const STATUS_OPTIONS = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'todo', label: 'To do' },
  { value: 'in-progress', label: 'In progress' },
]

function renderBar({
  action = '/issues',
  values = {},
  groupBy = 'none',
  search = '',
  allowUngrouped,
  filter,
  canCreate,
  statusOptions = STATUS_OPTIONS,
}: {
  action?: '/issues' | '/board'
  values?: IssueSearchParams
  groupBy?: IssueGroupBy
  search?: string
  allowUngrouped?: boolean
  filter?: IssueFilter
  canCreate?: boolean
  statusOptions?: ReadonlyArray<{ value: string; label: string }>
} = {}) {
  mocks.search = search
  return render(
    <IssueFilterBar
      action={action}
      values={values}
      groupBy={groupBy}
      projects={[makeProject()]}
      labels={[makeLabel()]}
      members={MEMBERS}
      states={[
        { key: 'todo', label: 'To do' },
        { key: 'in-progress', label: 'In progress' },
      ]}
      statusOptions={statusOptions}
      filter={filter}
      canCreate={canCreate}
      allowUngrouped={allowUngrouped}
    />
  )
}

function openFilterMenu() {
  fireEvent.click(screen.getByRole('button', { name: /^Filter/ }))
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.search = ''
})

afterEach(cleanup)

describe('IssueFilterBar', () => {
  it('shows one Filter trigger with the active filter count', () => {
    renderBar({
      values: { project: 'prj_1', priority: 'high', assignee: 'user_1' },
    })

    const button = screen.getByRole('button', { name: /Filter.*3/ })
    expect(button).toBeInTheDocument()
  })

  it('renders no chips and no Clear all when no filters are applied', () => {
    renderBar()

    expect(screen.getByRole('button', { name: 'Filter' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Clear all' })).toBeNull()
  })

  it('renders one chip per applied filter with the human label', () => {
    renderBar({
      values: {
        status: 'todo',
        project: 'prj_1',
        priority: 'high',
        assignee: 'user_1',
        label: 'lbl_1',
        order: 'updated',
      },
      groupBy: 'status',
      search: 'status=todo&group=status',
    })

    expect(screen.getByText('To do')).toBeInTheDocument()
    expect(screen.getByText('Console')).toBeInTheDocument()
    expect(screen.getByText('High')).toBeInTheDocument()
    expect(screen.getByText('Alex')).toBeInTheDocument()
    expect(screen.getByText('bug')).toBeInTheDocument()
    expect(screen.getByText('Recently updated')).toBeInTheDocument()
    expect(screen.getByText('Workflow state')).toBeInTheDocument()
  })

  it('drops only that param from a chip remove link and keeps the others', () => {
    renderBar({
      values: { project: 'prj_1', priority: 'high', assignee: 'user_1' },
      search: 'project=prj_1&priority=high&assignee=user_1',
    })

    expect(
      screen.getByRole('link', { name: 'Remove project filter' })
    ).toHaveAttribute('href', '/issues?priority=high&assignee=user_1')
  })

  it('clears the after/before cursors when a filter is removed', () => {
    renderBar({
      values: { project: 'prj_1' },
      search: 'project=prj_1&after=cur1&before=cur0',
    })

    expect(
      screen.getByRole('link', { name: 'Remove project filter' })
    ).toHaveAttribute('href', '/issues')
  })

  it('links Clear all back to the unfiltered list path', () => {
    renderBar({
      values: { project: 'prj_1', priority: 'high' },
      search: 'project=prj_1&priority=high',
    })

    expect(screen.getByRole('link', { name: 'Clear all' })).toHaveAttribute(
      'href',
      '/issues'
    )
  })

  it('lists every filter including workflow state in the single Filter menu', () => {
    renderBar()
    openFilterMenu()

    for (const label of [
      'State',
      'GitHub',
      'Project',
      'Priority',
      'Assignee',
      'Label',
      'Order',
      'Group',
    ]) {
      expect(screen.getByLabelText(label)).toBeInTheDocument()
    }
    expect(screen.queryByRole('button', { name: 'Apply filters' })).toBeNull()
  })

  it('omits the No grouping option when allowUngrouped is false', () => {
    renderBar({ action: '/board', groupBy: 'status', allowUngrouped: false })
    openFilterMenu()

    const groupSelect = screen.getByLabelText('Group')
    expect(
      within(groupSelect).queryByRole('option', { name: 'No grouping' })
    ).toBeNull()
    expect(
      within(groupSelect).getByRole('option', { name: 'Workflow state' })
    ).toBeInTheDocument()
  })

  it('offers No grouping by default', () => {
    renderBar()
    openFilterMenu()

    expect(
      within(screen.getByLabelText('Group')).getByRole('option', {
        name: 'No grouping',
      })
    ).toBeInTheDocument()
  })

  it('pushes the updated URL and clears cursors when a control changes', () => {
    renderBar({
      values: { project: 'prj_1' },
      search: 'project=prj_1&after=cur',
    })
    openFilterMenu()

    fireEvent.change(screen.getByLabelText('Priority'), {
      target: { value: 'high' },
    })

    expect(mocks.push).toHaveBeenCalledTimes(1)
    expect(mocks.push).toHaveBeenCalledWith(
      '/issues?project=prj_1&priority=high'
    )
  })

  it('submits the search input with the q param and clears cursors', () => {
    renderBar({ search: 'after=cur' })

    fireEvent.change(screen.getByLabelText('Search issues'), {
      target: { value: 'PROJ-12' },
    })
    fireEvent.submit(screen.getByRole('search'))

    expect(mocks.push).toHaveBeenCalledTimes(1)
    expect(mocks.push).toHaveBeenCalledWith('/issues?q=PROJ-12')
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it('uses router.replace for debounced live search updates without pushing history', () => {
    vi.useFakeTimers()
    try {
      renderBar({ search: 'project=prj_1&after=cur' })

      fireEvent.change(screen.getByLabelText('Search issues'), {
        target: { value: 'PROJ-185' },
      })

      expect(mocks.replace).not.toHaveBeenCalled()
      expect(mocks.push).not.toHaveBeenCalled()

      act(() => {
        vi.advanceTimersByTime(300)
      })

      expect(mocks.replace).toHaveBeenCalledTimes(1)
      expect(mocks.replace).toHaveBeenCalledWith(
        '/issues?project=prj_1&q=PROJ-185'
      )
      expect(mocks.push).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('builds a priority condition and applies it as the compact f param', () => {
    renderBar()
    openFilterMenu()

    fireEvent.change(screen.getByLabelText('Add condition'), {
      target: { value: 'priority' },
    })
    fireEvent.change(screen.getByLabelText('Value for Priority'), {
      target: { value: 'urgent' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))

    expect(mocks.push).toHaveBeenCalledTimes(1)
    const url = new URL(mocks.push.mock.calls[0][0], 'http://test')
    expect(url.pathname).toBe('/issues')
    const filter = decodeIssueFilterParam(url.searchParams.get('f') ?? '')
    expect(filter?.root.children).toEqual([
      {
        kind: 'condition',
        field: 'priority',
        operator: 'is',
        value: 'urgent',
      },
    ])
  })

  it('toggles the root group between AND and OR before applying', () => {
    renderBar()
    openFilterMenu()

    fireEvent.change(screen.getByLabelText('Add condition'), {
      target: { value: 'priority' },
    })
    fireEvent.change(screen.getByLabelText('Value for Priority'), {
      target: { value: 'high' },
    })
    fireEvent.change(screen.getByLabelText('Add condition'), {
      target: { value: 'status' },
    })
    fireEvent.change(screen.getByLabelText('Value for Status'), {
      target: { value: 'todo' },
    })
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Root group match' })).getByRole(
        'button',
        { name: 'or' }
      )
    )
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))

    const url = new URL(mocks.push.mock.calls[0][0], 'http://test')
    const filter = decodeIssueFilterParam(url.searchParams.get('f') ?? '')
    expect(filter?.root.op).toBe('or')
    expect(filter?.root.children).toHaveLength(2)
  })

  it('adds one nested group, toggles its operator and keeps both conditions', () => {
    renderBar()
    openFilterMenu()

    fireEvent.click(screen.getByRole('button', { name: 'Add group' }))
    fireEvent.change(screen.getByLabelText('Add condition in group 1'), {
      target: { value: 'assignee' },
    })
    fireEvent.change(screen.getByLabelText('Value for Assignee'), {
      target: { value: 'user_1' },
    })
    fireEvent.click(
      within(screen.getByRole('group', { name: 'Group 1 match' })).getByRole(
        'button',
        { name: 'or' }
      )
    )
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }))

    const url = new URL(mocks.push.mock.calls[0][0], 'http://test')
    const filter = decodeIssueFilterParam(url.searchParams.get('f') ?? '')
    expect(filter?.root.children[0]).toMatchObject({
      kind: 'group',
      op: 'or',
      children: [
        {
          kind: 'condition',
          field: 'assignee',
          operator: 'is',
          value: 'user_1',
        },
      ],
    })
  })

  it('renders a removable chip for an applied complex filter', () => {
    const filter = createIssueFilter([
      {
        kind: 'condition',
        field: 'priority',
        operator: 'is',
        value: 'urgent',
      },
    ])
    const encoded = encodeIssueFilterParam(filter)
    renderBar({ filter, search: `f=${encoded}&project=prj_1` })

    expect(screen.getByText('Priority is Urgent')).toBeInTheDocument()
    const remove = screen.getByRole('link', {
      name: 'Remove filter condition 1',
    })
    expect(remove).toHaveAttribute('href', '/issues?project=prj_1')
  })

  it('clears a complex filter through the builder Clear action', () => {
    const filter = createIssueFilter([
      {
        kind: 'condition',
        field: 'priority',
        operator: 'is',
        value: 'urgent',
      },
    ])
    renderBar({ filter, search: `f=${encodeIssueFilterParam(filter)}` })
    openFilterMenu()

    fireEvent.click(screen.getByRole('button', { name: 'Clear' }))

    expect(mocks.push).toHaveBeenCalledWith('/issues')
  })

  it('offers quick create only when the caller can create issues', () => {
    const { rerender } = renderBar()
    expect(screen.queryByRole('button', { name: 'Quick create' })).toBeNull()

    mocks.search = ''
    rerender(
      <IssueFilterBar
        action="/issues"
        values={{ project: 'prj_1', status: 'todo' }}
        groupBy="none"
        projects={[makeProject()]}
        labels={[makeLabel()]}
        members={MEMBERS}
        canCreate
      />
    )
    expect(
      screen.getByRole('button', { name: 'Quick create' })
    ).toBeInTheDocument()
  })
})
