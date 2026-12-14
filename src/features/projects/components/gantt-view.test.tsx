import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Gantt } from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  refresh: vi.fn(),
  createLink: vi.fn(),
  warning: vi.fn(),
}))

vi.mock('@/lib/client', () => ({
  issuesClient: { update: mocks.update },
}))
vi.mock('@/lib/client/issue-links', () => ({
  issueLinksClient: { dependencies: { create: mocks.createLink } },
}))
vi.mock('sonner', () => ({ toast: { warning: mocks.warning } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

import { GanttView } from './gantt-view.js'

const DAY = 86400

function gantt(): Gantt {
  return {
    object: 'gantt',
    holidayDates: [],
    rows: [
      {
        object: 'gantt-row',
        id: 'row-1',
        kind: 'work-item',
        parentRowId: null,
        issueId: 'iss_1',
        name: 'Interview customers',
        plannedStart: 1788307200,
        plannedFinish: 1788307200 + DAY * 4,
        actualStart: null,
        actualFinish: null,
        percentComplete: 0,
        isCritical: false,
      },
    ],
    edges: [],
    criticalIssueIds: [],
    range: { start: 1788307200, end: 1788307200 + DAY * 4 },
    slack: [],
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.createLink.mockResolvedValue({ data: { id: 'dep_1' }, error: null })
  mocks.update.mockResolvedValue({
    data: { object: 'projects.issue' },
    error: null,
  })
})

describe('GanttView', () => {
  it('persists a keyboard move through the issue update route', async () => {
    render(<GanttView gantt={gantt()} issuesBaseHref="/issues" canEdit />)

    fireEvent.keyDown(
      screen.getByRole('button', { name: /Interview customers/ }),
      {
        key: 'ArrowRight',
      }
    )

    expect(mocks.update).toHaveBeenCalledTimes(1)
    expect(mocks.update).toHaveBeenCalledWith('iss_1', {
      plannedStartDate: 1788307200 + DAY,
      plannedFinishDate: 1788307200 + DAY * 5,
    })
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalled())
  })

  it('shows a Goal milestone in Summary only and restores Issues when toggled back', () => {
    const data = gantt()
    data.rows.unshift({
      ...data.rows[0]!,
      id: 'goal-1',
      issueId: null,
      kind: 'goal',
      name: 'Launch checkpoint',
      plannedFinish: data.rows[0]!.plannedStart,
    })
    render(<GanttView gantt={data} issuesBaseHref="/issues" canEdit />)
    fireEvent.click(screen.getByRole('button', { name: 'Summary only' }))
    expect(
      screen.getByRole('button', { name: 'Summary only' })
    ).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.getByRole('img', { name: /Launch checkpoint, milestone on/ })
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: 'Interview customers' })
    ).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Summary only' }))
    expect(
      screen.getByRole('link', { name: 'Interview customers' })
    ).toBeInTheDocument()
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('explains an empty summary without claiming the project has no work items', () => {
    render(<GanttView gantt={gantt()} issuesBaseHref="/issues" canEdit />)
    fireEvent.click(screen.getByRole('button', { name: 'Summary only' }))
    expect(
      screen.getByText('No Goals or task lists to summarize.')
    ).toBeInTheDocument()
  })

  it('warns after an advisory write and still refreshes', async () => {
    mocks.update.mockResolvedValue({
      data: { scheduleWarning: 'dependency-date-conflict' },
      error: null,
    })
    render(<GanttView gantt={gantt()} issuesBaseHref="/issues" canEdit />)
    fireEvent.keyDown(
      screen.getByRole('button', { name: /Interview customers/ }),
      { key: 'ArrowRight' }
    )
    await waitFor(() => expect(mocks.warning).toHaveBeenCalledWith(
      'Dates saved with a dependency conflict.'
    ))
    expect(mocks.refresh).toHaveBeenCalled()
  })

  it('shows a banner and does not refresh when the write fails', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: { code: 'error/not-found', message: 'That issue does not exist.' },
    })

    render(<GanttView gantt={gantt()} issuesBaseHref="/issues" canEdit />)

    fireEvent.keyDown(
      screen.getByRole('button', { name: /Interview customers/ }),
      {
        key: 'ArrowRight',
      }
    )

    expect(
      await screen.findByText('The new dates could not be saved')
    ).toBeInTheDocument()
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it('uses the owning Issue dependency route and refreshes the computed critical path', async () => {
    const state = gantt()
    state.rows.push({
      ...state.rows[0]!,
      id: 'row-2',
      issueId: 'iss_2',
      name: 'Deliver the brief',
    })
    render(<GanttView gantt={state} issuesBaseHref="/issues" canEdit />)
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Start dependency from Interview customers',
      })
    )
    fireEvent.click(
      screen.getByRole('button', {
        name: 'End dependency at Deliver the brief',
      })
    )
    expect(mocks.createLink).toHaveBeenCalledExactlyOnceWith('iss_1', {
      predecessorIssueId: 'iss_1',
      successorIssueId: 'iss_2',
      type: 'finish-to-start',
      lagMinutes: 0,
    })
    await waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1))
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('displays the server’s dependency validation failure and keeps the old graph', async () => {
    const state = gantt()
    state.rows.push({
      ...state.rows[0]!,
      id: 'row-2',
      issueId: 'iss_2',
      name: 'Deliver the brief',
    })
    mocks.createLink.mockResolvedValueOnce({
      data: null,
      error: { message: 'This would create a cycle.' },
    })
    render(<GanttView gantt={state} issuesBaseHref="/issues" canEdit />)
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Start dependency from Interview customers',
      })
    )
    fireEvent.click(
      screen.getByRole('button', {
        name: 'End dependency at Deliver the brief',
      })
    )
    expect(await screen.findByText('This would create a cycle.')).toBeVisible()
    expect(mocks.refresh).not.toHaveBeenCalled()
  })

  it('switches the presentation zoom without refetching', () => {
    const { container } = render(
      <GanttView gantt={gantt()} issuesBaseHref="/issues" canEdit />
    )
    const dayColumns = container.querySelectorAll('[data-gantt-column]').length

    fireEvent.click(screen.getByRole('button', { name: 'Month' }))

    expect(
      container.querySelectorAll('[data-gantt-column]').length
    ).toBeLessThan(dayColumns)
    expect(mocks.update).not.toHaveBeenCalled()
  })
})
