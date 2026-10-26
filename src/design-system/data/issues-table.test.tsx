import { renderToStaticMarkup } from 'react-dom/server'
import {
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react'
import type { Issue } from '@876/projects/contracts'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { IssueSelectionProvider } from '@/features/projects/issue-selection'

const navigation = vi.hoisted(() => ({
  push: vi.fn(),
  back: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => navigation,
}))

import { IssuesTable } from './issues-table.js'

function makeIssue(overrides: Partial<Issue> = {}): Issue {
  return {
    id: 'i1',
    identifier: 'PROJ-1',
    title: 'Fix the login redirect',
    status: 'in-progress',
    priority: 'high',
    projectKey: 'PROJ',
    assigneeUserId: null,
    labels: [],
    updatedAt: 1760000000,
    ...overrides,
  } as Issue
}

const ISSUES = [
  makeIssue(),
  makeIssue({
    id: 'i2',
    identifier: 'PROJ-2',
    title: 'Archive old workspaces',
    status: 'done',
    priority: 'low',
    assigneeUserId: 'user_9',
    labels: [
      {
        id: 'l1',
        name: 'cleanup',
        color: '#1e9e4a',
      } as Issue['labels'][number],
    ],
  }),
]

const THREE_ISSUES = [
  ...ISSUES,
  makeIssue({
    id: 'i3',
    identifier: 'PROJ-3',
    title: 'Ship the release notes',
    status: 'todo',
    priority: 'medium',
  }),
]

function renderSelectable(issues: readonly Issue[] = THREE_ISSUES) {
  return render(
    <IssueSelectionProvider visibleIds={issues.map((issue) => issue.id)}>
      <IssuesTable issues={issues} issuesHref="/issues" selectable />
    </IssueSelectionProvider>
  )
}

afterEach(cleanup)

describe('IssuesTable', () => {
  it('renders rows with status and priority text', () => {
    const markup = renderToStaticMarkup(
      <IssuesTable issues={ISSUES} issuesHref="/issues" />
    )

    expect(markup).toContain('href="/issues/PROJ-1"')
    expect(markup).toContain('Fix the login redirect')
    expect(markup).toContain('In Progress')
    expect(markup).toContain('High')
    expect(markup).toContain('Done')
    expect(markup).toContain('cleanup')
  })

  it('shows the project column only when asked', () => {
    const without = renderToStaticMarkup(
      <IssuesTable issues={ISSUES} issuesHref="/issues" />
    )
    const withProject = renderToStaticMarkup(
      <IssuesTable issues={ISSUES} issuesHref="/issues" showProject />
    )

    expect(without).not.toContain('>Project<')
    expect(withProject).toContain('>Project<')
  })

  it('renders a quiet empty state', () => {
    const markup = renderToStaticMarkup(
      <IssuesTable issues={[]} issuesHref="/issues" />
    )

    expect(markup).toContain('No issues yet')
  })

  it('shows a type icon for bugs and a kind icon for classified tasks', () => {
    const markup = renderToStaticMarkup(
      <IssuesTable
        issues={[
          makeIssue({ id: 'bug', typeKey: 'bug', workKind: null }),
          makeIssue({
            id: 'task',
            identifier: 'PROJ-9',
            typeKey: 'task',
            workKind: 'cleanup',
          }),
        ]}
        issuesHref="/issues"
      />
    )

    expect(markup).toContain('🐛')
    expect(markup).toContain('aria-label="Bug"')
    expect(markup).toContain('🧹')
    expect(markup).toContain('aria-label="Cleanup"')
    expect(markup).toContain('grid-cols-[auto_minmax(0,1fr)]')
  })

  it('renders no icon for an unclassified task', () => {
    const markup = renderToStaticMarkup(
      <IssuesTable
        issues={[makeIssue({ typeKey: 'task', workKind: null })]}
        issuesHref="/issues"
      />
    )

    expect(markup).not.toContain('role="img"')
  })

  it('renders only the chosen properties', () => {
    const markup = renderToStaticMarkup(
      <IssuesTable
        issues={ISSUES}
        issuesHref="/issues"
        properties={['status']}
      />
    )

    expect(markup).toContain('>Status<')
    expect(markup).not.toContain('>ID<')
    expect(markup).not.toContain('>Priority<')
    expect(markup).not.toContain('>Assignee<')
    expect(markup).not.toContain('>Updated<')
    expect(markup).not.toContain('cleanup')
  })

  it('renders optional property columns when selected', () => {
    const markup = renderToStaticMarkup(
      <IssuesTable
        issues={[
          makeIssue({
            dueDate: 1700000000,
            estimate: 3,
            parentIssueId: 'PROJ-9',
            subIssueCount: 2,
          }),
        ]}
        issuesHref="/issues"
        properties={[
          'identifier',
          'dueDate',
          'estimate',
          'labels',
          'parent',
          'subIssueProgress',
        ]}
      />
    )

    expect(markup).toContain('>Due<')
    expect(markup).toContain('>Estimate<')
    expect(markup).toContain('>Labels<')
    expect(markup).toContain('>Parent<')
    expect(markup).toContain('>Sub-issues<')
    expect(markup).toContain('PROJ-9')
    expect(markup).toContain('3')
  })
})

describe('IssuesTable selection', () => {
  it('selects a row from its checkbox without navigating', () => {
    renderSelectable()

    const checkbox = screen.getByLabelText('Select PROJ-1')
    fireEvent.click(checkbox)

    expect(checkbox).toBeChecked()
    expect(screen.getByRole('row', { name: /PROJ-1/ })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    expect(navigation.push).not.toHaveBeenCalled()
  })

  it('selects a range in both directions with shift-click', () => {
    renderSelectable()

    fireEvent.click(screen.getByLabelText('Select PROJ-1'))
    fireEvent.click(screen.getByLabelText('Select PROJ-3'), {
      shiftKey: true,
    })

    expect(screen.getByLabelText('Select PROJ-1')).toBeChecked()
    expect(screen.getByLabelText('Select PROJ-2')).toBeChecked()
    expect(screen.getByLabelText('Select PROJ-3')).toBeChecked()

    fireEvent.click(screen.getByLabelText('Select PROJ-3'))
    fireEvent.click(screen.getByLabelText('Select PROJ-1'), {
      shiftKey: true,
    })

    expect(screen.getByLabelText('Select PROJ-1')).toBeChecked()
    expect(screen.getByLabelText('Select PROJ-2')).toBeChecked()
    expect(screen.getByLabelText('Select PROJ-3')).toBeChecked()
  })

  it('toggles the focused row with x and clears with Escape', () => {
    renderSelectable()
    const row = screen.getByRole('row', { name: /PROJ-1/ })
    row.focus()

    fireEvent.keyDown(row, { key: 'x' })
    expect(screen.getByLabelText('Select PROJ-1')).toBeChecked()

    fireEvent.keyDown(row, { key: 'Escape' })
    expect(screen.getByLabelText('Select PROJ-1')).not.toBeChecked()
  })

  it('extends the selection with shift+arrow and moves focus', () => {
    renderSelectable()
    const firstRow = screen.getByRole('row', { name: /PROJ-1/ })
    const secondRow = screen.getByRole('row', { name: /PROJ-2/ })

    fireEvent.click(screen.getByLabelText('Select PROJ-1'))
    firstRow.focus()
    fireEvent.keyDown(firstRow, { key: 'ArrowDown', shiftKey: true })

    expect(secondRow).toHaveFocus()
    expect(screen.getByLabelText('Select PROJ-1')).toBeChecked()
    expect(screen.getByLabelText('Select PROJ-2')).toBeChecked()
  })

  it('selects all with Ctrl+A only while focus is inside the table', () => {
    renderSelectable()

    const row = screen.getByRole('row', { name: /PROJ-1/ })
    row.focus()
    fireEvent.keyDown(row, { key: 'a', ctrlKey: true })

    expect(screen.getByLabelText('Select PROJ-1')).toBeChecked()
    expect(screen.getByLabelText('Select PROJ-2')).toBeChecked()
    expect(screen.getByLabelText('Select PROJ-3')).toBeChecked()

    fireEvent.keyDown(row, { key: 'Escape' })
    const selectToggle = screen.getByRole('button', { name: 'Select' })
    selectToggle.focus()
    fireEvent.keyDown(selectToggle, { key: 'a', ctrlKey: true })

    expect(screen.getByLabelText('Select PROJ-1')).not.toBeChecked()
  })

  it('shows mobile checkboxes only after the Select toggle', () => {
    renderSelectable()

    expect(screen.getAllByLabelText('Select PROJ-1')).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: 'Select' }))
    expect(screen.getAllByLabelText('Select PROJ-1')).toHaveLength(2)

    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.getAllByLabelText('Select PROJ-1')).toHaveLength(1)
  })

  it('keeps J/K and Enter navigation working', () => {
    renderSelectable()
    const firstRow = screen.getByRole('row', { name: /PROJ-1/ })
    const secondRow = screen.getByRole('row', { name: /PROJ-2/ })

    firstRow.focus()
    fireEvent.keyDown(firstRow, { key: 'j' })
    expect(secondRow).toHaveFocus()

    fireEvent.keyDown(secondRow, { key: 'k' })
    expect(firstRow).toHaveFocus()

    fireEvent.keyDown(firstRow, { key: 'Enter' })
    expect(navigation.push).toHaveBeenCalledWith('/issues/PROJ-1')
  })

  it('opens the actions menu on right-click', async () => {
    render(
      <IssueSelectionProvider
        visibleIds={THREE_ISSUES.map((issue) => issue.id)}
      >
        <IssuesTable
          issues={THREE_ISSUES}
          issuesHref="/issues"
          selectable
          actions={{
            statuses: [
              { key: 'todo', label: 'To do' },
              { key: 'done', label: 'Done' },
            ],
            currentUserId: 'user_1',
          }}
        />
      </IssueSelectionProvider>
    )

    fireEvent.contextMenu(screen.getByRole('row', { name: /PROJ-1/ }))

    expect(await screen.findByText('Assign to me')).toBeInTheDocument()
  })
})
