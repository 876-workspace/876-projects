/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import type { Issue } from '@876/projects/contracts'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'

const navMocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  search: '',
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: navMocks.push,
    replace: navMocks.replace,
    refresh: navMocks.refresh,
  }),
  usePathname: () => '/issues',
  useSearchParams: () => new URLSearchParams(navMocks.search),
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

import { ListViewPreferenceProvider } from '@/design-system/data/list-view-switcher'
import { IssueSelectionProvider } from '@/features/projects/issue-selection'
import { SavedViewsRail } from '@/features/projects/saved-views/saved-views-rail'

import { IssueFilterBar } from './issue-filter-bar'
import { IssuesGrid } from './issues-grid'
import { IssuesViewLayout } from './issues-grid-controls'
import {
  computeIssuesGridFooter,
  sortIssuesGridRows,
} from './issues-grid-model'

function makeIssue(overrides: Partial<Issue> = {}): Issue {
  return {
    object: 'projects.issue',
    id: 'iss_1',
    tenantId: 'tnt_1',
    projectId: 'prj_1',
    projectKey: 'PROJ',
    number: 242,
    identifier: 'PROJ-242',
    title: 'Console design system grid view',
    summary: null,
    description: null,
    status: 'in-progress',
    typeKey: 'task',
    workKind: null,
    type: null,
    state: {
      object: 'projects.workflow-state',
      id: 'st_1',
      tenantId: 'tnt_1',
      key: 'in-progress',
      name: 'In progress',
      category: 'started',
      color: '#3b82f6',
      description: null,
      position: 1,
      isDefault: false,
      archivedAt: null,
      createdAt: 1700000000,
      updatedAt: 1700000000,
    },
    goal: null,
    taskListId: null,
    cycleId: null,
    customFields: [],
    priority: 'high',
    assigneeUserId: 'usr_1',
    creatorUserId: 'usr_1',
    parentIssueId: null,
    estimate: 5,
    dueDate: 1795996800,
    plannedStartDate: null,
    plannedFinishDate: null,
    plannedDurationMinutes: null,
    percentComplete: null,
    blocked: false,
    relationCount: 0,
    dependencyCount: 0,
    position: 0,
    revision: 1,
    labels: [],
    commentCount: 0,
    subIssueCount: 3,
    startedAt: null,
    completedAt: null,
    canceledAt: null,
    createdAt: 1795000000,
    updatedAt: 1795500000,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  navMocks.search = ''
  window.localStorage.clear()
})

afterEach(cleanup)

describe('issues-grid-model', () => {
  it('computes loaded-page count, estimate sum/avg, and sub-issue sum from real API fields only', () => {
    const footer = computeIssuesGridFooter([
      makeIssue({ id: 'iss_1', estimate: 5, subIssueCount: 3 }),
      makeIssue({ id: 'iss_2', estimate: 3, subIssueCount: 1 }),
      makeIssue({ id: 'iss_3', estimate: null, subIssueCount: 0 }),
    ])

    expect(footer.recordCount).toBe(3)
    expect(footer.estimatedCount).toBe(2)
    expect(footer.estimateSum).toBe(8)
    expect(footer.estimateAverage).toBe(4)
    expect(footer.subIssuesSum).toBe(4)
    expect(footer.hasSubIssues).toBe(true)
  })

  it('sorts issues by estimate, priority, due date, and identifier', () => {
    const first = makeIssue({
      id: 'iss_1',
      number: 10,
      identifier: 'PROJ-10',
      priority: 'low',
      estimate: 2,
      dueDate: 1796000000,
    })
    const second = makeIssue({
      id: 'iss_2',
      number: 2,
      identifier: 'PROJ-2',
      priority: 'urgent',
      estimate: 8,
      dueDate: 1795000000,
    })

    expect(
      sortIssuesGridRows([first, second], 'estimate-desc').map((i) => i.id)
    ).toEqual(['iss_2', 'iss_1'])
    expect(
      sortIssuesGridRows([first, second], 'priority-desc').map((i) => i.id)
    ).toEqual(['iss_2', 'iss_1'])
    expect(
      sortIssuesGridRows([first, second], 'due-asc').map((i) => i.id)
    ).toEqual(['iss_2', 'iss_1'])
    expect(
      sortIssuesGridRows([first, second], 'identifier-asc').map((i) => i.id)
    ).toEqual(['iss_2', 'iss_1'])
  })
})

describe('IssuesGrid', () => {
  it('renders numbered rows, status pills, assignee chips, loaded-page numeric footer, selection, and phone list fallback', () => {
    const issues = [
      makeIssue({
        id: 'iss_1',
        identifier: 'PROJ-242',
        title: 'Build Runs grid',
        estimate: 5,
        subIssueCount: 2,
      }),
      makeIssue({
        id: 'iss_2',
        identifier: 'PROJ-243',
        title: 'Build Issues grid',
        status: 'done',
        state: null,
        priority: 'medium',
        assigneeUserId: 'usr_2',
        estimate: 3,
        subIssueCount: 1,
      }),
    ]

    const { container } = render(
      <IssueSelectionProvider visibleIds={issues.map((i) => i.id)}>
        <IssuesGrid
          issues={issues}
          issuesHref="/issues"
          properties={[
            'identifier',
            'status',
            'priority',
            'assignee',
            'dueDate',
            'estimate',
            'subIssueProgress',
            'updated',
          ]}
          userLabels={{ usr_1: 'Ada Lovelace', usr_2: 'Grace Hopper' }}
          selectable
        />
      </IssueSelectionProvider>
    )

    const table = container.querySelector<HTMLElement>('[data-slot="data-grid-table"]')!
    expect(table).toBeInTheDocument()
    const bodyRows = [...table.querySelectorAll('tbody tr')]
    expect(bodyRows).toHaveLength(2)
    expect(bodyRows[0]!.querySelectorAll('td')[1]).toHaveTextContent('1')
    expect(bodyRows[1]!.querySelectorAll('td')[1]).toHaveTextContent('2')
    expect(within(table).getByText('In progress')).toBeInTheDocument()
    expect(within(table).getByText('Done')).toBeInTheDocument()

    const chips = table.querySelectorAll('[data-slot="assignee-chip"]')
    expect(chips).toHaveLength(2)
    expect(chips[0]).toHaveTextContent('Ada Lovelace')
    expect(chips[1]).toHaveTextContent('Grace Hopper')

    const footer = container.querySelector('[data-slot="data-table-footer"]')!
    expect(footer).toHaveTextContent('2 issues (loaded page)')
    expect(footer).toHaveTextContent('Page sum 8')
    expect(footer).toHaveTextContent('Page sum 3')

    // Selecting a row checkbox updates IssueSelectionProvider without throwing.
    const checkboxes = within(table).getAllByRole('checkbox', {
      name: 'Select row',
    })
    fireEvent.click(checkboxes[0]!)
    expect(checkboxes[0]).toBeChecked()

    // Phone list fallback renders .ds-mrow rows and loaded-page footer metrics.
    expect(
      container.querySelectorAll('[data-slot="data-table-rows"] li.ds-mrow')
    ).toHaveLength(2)
    expect(
      container.querySelector('[data-slot="data-table-phone-footer"]')
    ).toHaveTextContent('2 issues (loaded page)')
  })

  it('groups issues inline when groupBy is set', () => {
    const issues = [
      makeIssue({ id: 'iss_1', priority: 'urgent', title: 'Urgent bug' }),
      makeIssue({ id: 'iss_2', priority: 'low', title: 'Minor polish' }),
    ]

    const { container } = render(
      <IssuesGrid
        issues={issues}
        issuesHref="/issues"
        groupBy="priority"
      />
    )

    const groupRows = container.querySelectorAll('[data-slot="data-grid-group"]')
    expect(groupRows).toHaveLength(2)
    expect(groupRows[0]).toHaveTextContent('Urgent')
    expect(groupRows[1]).toHaveTextContent('Low')
  })
})

describe('Issues grid view switching and SavedViewsRail', () => {
  it('switches toolbar to Hide fields / Filter / Group / Sort and mounts left SavedViewsRail in grid mode', async () => {
    const sections = [
      {
        label: 'DEFAULT VIEWS',
        views: [
          { value: 'all', label: 'All Issues', href: '/issues' },
          { value: 'mine', label: 'My Issues', href: '/issues?view=mine' },
        ],
      },
      {
        label: 'SAVED VIEWS',
        views: [
          { value: 'sv_1', label: 'Active Bugs', href: '/issues?view=sv_1' },
        ],
      },
    ]

    const { container } = render(
      <ListViewPreferenceProvider
        resource="issues.layout"
        options={['list', 'grid']}
        defaultView="list"
      >
        <IssueFilterBar
          title="Issues"
          action="/issues"
          values={{}}
          groupBy="none"
          projects={[]}
          labels={[]}
          members={[]}
        />
        <IssuesViewLayout
          savedViewsRail={
            <SavedViewsRail
              sections={sections}
              activeValue="sv_1"
              label="Issue views"
            />
          }
        >
          <div>List content</div>
        </IssuesViewLayout>
      </ListViewPreferenceProvider>
    )

    // Default list view: SavedViewsRail is not mounted; Display menu is shown.
    expect(
      container.querySelector('[data-slot="saved-views-rail"]')
    ).toBeNull()
    expect(screen.getByRole('button', { name: 'Display' })).toBeInTheDocument()

    // Switch to Grid view via Console's ListViewSwitcher.
    fireEvent.click(screen.getByRole('button', { name: 'Grid view' }))

    await waitFor(() =>
      expect(
        window.localStorage.getItem('projects:view-preference:issues.layout')
      ).toContain('system:grid')
    )
    expect(
      screen.getByRole('button', { name: /^Hide fields/ })
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Filter/ })).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Group issues' })
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Sort issues' })
    ).toBeInTheDocument()

    const rail = container.querySelector<HTMLElement>('[data-slot="saved-views-rail"]')!
    expect(rail).toBeInTheDocument()
    const activeSaved = within(rail).getByRole('link', { name: 'Active Bugs' })
    expect(activeSaved).toHaveAttribute('aria-current', 'page')
    expect(activeSaved).toHaveAttribute('href', '/issues?view=sv_1')
  })
})
