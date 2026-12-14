// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type {
  Gantt,
  GanttEdge,
  GanttRow,
  GanttZoom,
} from '@876/projects/contracts'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ProjectGantt, type GanttReschedule } from './project-gantt.js'

const DAY = 86400
const ISSUES_BASE = '/issues'

/** Sep 2026, in UTC, so every zoom assertion is stable across machines. */
function day(offset: number): number {
  return Date.UTC(2026, 8, 1) / 1000 + offset * DAY
}

function row(overrides: Partial<GanttRow> & Pick<GanttRow, 'id'>): GanttRow {
  return {
    object: 'gantt-row',
    kind: 'work-item',
    parentRowId: null,
    issueId: null,
    name: 'Work item',
    plannedStart: null,
    plannedFinish: null,
    actualStart: null,
    actualFinish: null,
    percentComplete: 0,
    isCritical: false,
    ...overrides,
  }
}

const rows: GanttRow[] = [
  row({
    id: 'row-goal-1',
    kind: 'goal',
    name: 'Discovery',
    plannedStart: day(0),
    plannedFinish: day(4),
  }),
  row({
    id: 'row-list-1',
    kind: 'task-list',
    parentRowId: 'row-goal-1',
    name: 'Research',
    plannedStart: day(0),
    plannedFinish: day(2),
  }),
  row({
    id: 'row-item-1',
    kind: 'work-item',
    parentRowId: 'row-list-1',
    issueId: 'iss_1',
    name: 'Interview customers',
    plannedStart: day(0),
    plannedFinish: day(4),
    actualStart: day(1),
    actualFinish: day(3),
    percentComplete: 50,
    isCritical: true,
  }),
  row({
    id: 'row-item-2',
    kind: 'work-item',
    parentRowId: 'row-list-1',
    issueId: 'iss_2',
    name: 'Draft the brief',
    plannedStart: day(5),
    plannedFinish: day(7),
  }),
  row({
    id: 'row-sub-1',
    kind: 'sub-item',
    parentRowId: 'row-item-2',
    issueId: 'iss_3',
    name: 'Outline the sections',
    plannedStart: day(5),
    plannedFinish: day(6),
  }),
  row({
    id: 'row-list-2',
    kind: 'task-list',
    name: 'Delivery',
    plannedStart: day(5),
    plannedFinish: day(9),
  }),
]

const edges: GanttEdge[] = [
  {
    object: 'gantt-edge',
    id: 'edge_1',
    predecessorIssueId: 'iss_1',
    successorIssueId: 'iss_2',
    type: 'finish-to-start',
    lagMinutes: 0,
  },
  {
    object: 'gantt-edge',
    id: 'edge_2',
    predecessorIssueId: 'iss_2',
    successorIssueId: 'iss_3',
    type: 'finish-to-start',
    lagMinutes: 0,
  },
]

function makeGantt(overrides: Partial<Gantt> = {}): Gantt {
  return {
    object: 'gantt',
    holidayDates: [],
    rows,
    edges,
    criticalIssueIds: ['iss_1'],
    range: { start: day(0), end: day(9) },
    slack: [],
    ...overrides,
  }
}

function renderGantt({
  gantt = makeGantt(),
  zoom = 'day',
  canEdit = true,
}: {
  gantt?: Gantt
  zoom?: GanttZoom
  canEdit?: boolean
} = {}) {
  const onZoomChange = vi.fn<(zoom: GanttZoom) => void>()
  const onReschedule = vi.fn<(change: GanttReschedule) => void>()
  const onLinkDependency = vi.fn()

  const view = render(
    <ProjectGantt
      gantt={gantt}
      issuesBaseHref={ISSUES_BASE}
      zoom={zoom}
      onZoomChange={onZoomChange}
      onReschedule={onReschedule}
      onLinkDependency={onLinkDependency}
      canEdit={canEdit}
    />
  )

  return { onZoomChange, onReschedule, onLinkDependency, ...view }
}

function rowIds(container: HTMLElement): (string | null)[] {
  return Array.from(container.querySelectorAll('[data-gantt-row]')).map(
    (element) => element.getAttribute('data-gantt-row')
  )
}

function barFor(id: string): HTMLElement {
  const bar = document.querySelector(`[data-gantt-bar="${id}"]`)
  if (!bar) throw new Error(`Missing bar for row ${id}`)
  return bar as HTMLElement
}

describe('ProjectGantt', () => {
  afterEach(cleanup)

  it.each([
    ['day', 210, -180, 150, 30],
    ['week', 98, 0, 154, 14],
    ['month', 28, -20, 136, 4],
  ] as const)(
    'aligns weekends and configured holidays when zoomed to %s',
    (zoom, period, offset, left, width) => {
      const { container } = renderGantt({
        gantt: makeGantt({ holidayDates: ['2026-09-04', '2027-01-01'] }),
        zoom,
      })
      const shading = container.querySelector<HTMLElement>(
        '[data-gantt-nonworking]'
      )
      expect(shading?.style.backgroundSize).toBe(`${period}px 100%`)
      expect(shading?.style.backgroundPositionX).toBe(`${offset}px`)
      const holiday = container.querySelector<HTMLElement>(
        '[data-gantt-holiday="2026-09-04"]'
      )
      expect(holiday?.style.left).toBe(`${left}px`)
      expect(holiday?.style.width).toBe(`${width}px`)
      expect(
        container.querySelector('[data-gantt-holiday="2027-01-01"]')
      ).toBeNull()
      expect(
        screen.getByText('Shaded: Saturdays, Sundays and configured holidays.')
      ).toBeInTheDocument()
    }
  )

  it('renders the row hierarchy in payload order', () => {
    const { container } = renderGantt()

    expect(rowIds(container)).toEqual([
      'row-goal-1',
      'row-list-1',
      'row-item-1',
      'row-item-2',
      'row-sub-1',
      'row-list-2',
    ])
  })

  it('draws authoritative positive slack without shifting the planned bar', () => {
    const { container } = renderGantt({
      gantt: makeGantt({
        slack: [
          { issueId: 'iss_2', earliestFinish: day(8), latestFinish: day(13) },
        ],
      }),
    })
    const gap = container.querySelector<HTMLElement>(
      '[data-gantt-slack="iss_2"]'
    )
    expect(gap).toHaveStyle({ left: '300px', width: '150px' })
    expect(gap).toHaveAttribute('title', 'Schedule slack: 5d')
    expect(barFor('row-item-2')).toHaveStyle({ left: '210px' })
    expect(barFor('row-item-2')).toHaveAccessibleName(/schedule slack 5d/)
    expect(
      container.querySelector('[data-gantt-slack="iss_1"]')
    ).not.toBeInTheDocument()
  })

  it('isolates the critical path and expands its ancestor groups independently', () => {
    const { container } = renderGantt()
    expect(container.querySelectorAll('[data-gantt-connector]')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'Collapse Discovery' }))
    expect(rowIds(container)).toEqual(['row-goal-1', 'row-list-2'])
    const toggle = screen.getByRole('button', { name: 'Critical path only' })
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-pressed', 'true')
    expect(rowIds(container)).toEqual([
      'row-goal-1',
      'row-list-1',
      'row-item-1',
    ])
    expect(container.querySelectorAll('[data-gantt-connector]')).toHaveLength(0)
    fireEvent.click(toggle)
    expect(rowIds(container)).toEqual(['row-goal-1', 'row-list-2'])
  })

  it('explains when the isolated view has no critical work items', () => {
    renderGantt({
      gantt: makeGantt({
        criticalIssueIds: [],
        rows: rows.map((item) => ({ ...item, isCritical: false })),
      }),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Critical path only' }))
    expect(
      screen.getByText('No critical work items in this schedule.')
    ).toBeInTheDocument()
  })

  it('links a work item row to the issues base href', () => {
    renderGantt()

    expect(
      screen.getByRole('link', { name: 'Interview customers' })
    ).toHaveAttribute('href', `${ISSUES_BASE}/iss_1`)
  })

  it('collapsing a goal hides every descendant row', () => {
    const { container } = renderGantt()

    fireEvent.click(screen.getByRole('button', { name: 'Collapse Discovery' }))

    expect(rowIds(container)).toEqual(['row-goal-1', 'row-list-2'])
  })

  it('expanding a collapsed goal restores its descendants', () => {
    const { container } = renderGantt()

    fireEvent.click(screen.getByRole('button', { name: 'Collapse Discovery' }))
    fireEvent.click(screen.getByRole('button', { name: 'Expand Discovery' }))

    expect(rowIds(container)).toHaveLength(6)
  })

  it('marks critical rows on the row and on the bar', () => {
    const { container } = renderGantt()

    expect(screen.getAllByText('Critical path')).toHaveLength(1)
    expect(container.querySelectorAll('[data-critical="true"]')).toHaveLength(1)
    expect(barFor('row-item-1')).toHaveAttribute('data-critical', 'true')
  })

  it('renders one bar per scheduled row', () => {
    const { container } = renderGantt()

    expect(container.querySelectorAll('[data-gantt-bar]')).toHaveLength(6)
    expect(container.querySelectorAll('[data-gantt-progress]')).toHaveLength(6)
  })

  it('renders the actual overlay only for rows with actual dates', () => {
    const { container } = renderGantt()

    expect(container.querySelectorAll('[data-gantt-actual]')).toHaveLength(1)
  })

  it('draws one connector per dependency edge', () => {
    const { container } = renderGantt()

    expect(container.querySelectorAll('[data-gantt-connector]')).toHaveLength(
      edges.length
    )
  })

  it('labels the day zoom columns with the month group and the day number', () => {
    const { container } = renderGantt({ zoom: 'day' })

    expect(container.querySelectorAll('[data-gantt-column]')).toHaveLength(14)
    expect(screen.getAllByText('Sep 2026').length).toBeGreaterThan(0)
  })

  it('labels the week zoom columns with the week start date', () => {
    const { container } = renderGantt({ zoom: 'week' })

    expect(container.querySelectorAll('[data-gantt-column]')).toHaveLength(4)
    expect(screen.getAllByText('Aug 31').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Sep 7').length).toBeGreaterThan(0)
  })

  it('labels the month zoom columns with month names under a year group', () => {
    const { container } = renderGantt({ zoom: 'month' })

    expect(container.querySelectorAll('[data-gantt-column]')).toHaveLength(2)
    expect(screen.getAllByText('2026').length).toBeGreaterThan(0)
    expect(screen.queryByText('Sep 2026')).toBeNull()
  })

  it('reports the chosen zoom through onZoomChange', () => {
    const { onZoomChange } = renderGantt({ zoom: 'day' })

    fireEvent.click(screen.getByRole('button', { name: 'Week' }))

    expect(onZoomChange).toHaveBeenCalledTimes(1)
    expect(onZoomChange).toHaveBeenCalledWith('week')
  })

  it('moves a bar one day forward with the right arrow key', () => {
    const { onReschedule } = renderGantt()

    fireEvent.keyDown(barFor('row-item-1'), { key: 'ArrowRight' })

    expect(onReschedule).toHaveBeenCalledTimes(1)
    expect(onReschedule).toHaveBeenCalledWith({
      issueId: 'iss_1',
      plannedStart: day(0) + DAY,
      plannedFinish: day(4) + DAY,
    })
  })

  it('moves a bar one day back with the left arrow key', () => {
    const { onReschedule } = renderGantt()

    fireEvent.keyDown(barFor('row-item-1'), { key: 'ArrowLeft' })

    expect(onReschedule).toHaveBeenCalledWith({
      issueId: 'iss_1',
      plannedStart: day(0) - DAY,
      plannedFinish: day(4) - DAY,
    })
  })

  it('resizes a bar end with shift and an arrow key', () => {
    const { onReschedule } = renderGantt()

    fireEvent.keyDown(barFor('row-item-1'), {
      key: 'ArrowRight',
      shiftKey: true,
    })

    expect(onReschedule).toHaveBeenCalledWith({
      issueId: 'iss_1',
      plannedStart: day(0),
      plannedFinish: day(4) + DAY,
    })
  })

  it('moves a bar one week at week zoom', () => {
    const { onReschedule } = renderGantt({ zoom: 'week' })

    fireEvent.keyDown(barFor('row-item-1'), { key: 'ArrowRight' })

    expect(onReschedule).toHaveBeenCalledWith({
      issueId: 'iss_1',
      plannedStart: day(0) + DAY * 7,
      plannedFinish: day(4) + DAY * 7,
    })
  })

  it('reschedules once when a bar is dragged two grid units', () => {
    const { onReschedule } = renderGantt()
    const bar = barFor('row-item-1')

    fireEvent.pointerDown(bar, { clientX: 100 })
    fireEvent.pointerMove(window, { clientX: 160 })
    fireEvent.pointerUp(window, { clientX: 160 })

    expect(onReschedule).toHaveBeenCalledTimes(1)
    expect(onReschedule).toHaveBeenCalledWith({
      issueId: 'iss_1',
      plannedStart: day(0) + DAY * 2,
      plannedFinish: day(4) + DAY * 2,
    })
  })

  it('moves an existing connector during a bar drag but does not write until drop', () => {
    const { container, onReschedule } = renderGantt()
    const edge = container.querySelector('[data-gantt-connector="edge_1"]')
    const before = edge?.getAttribute('d')
    fireEvent.pointerDown(barFor('row-item-1'), { clientX: 100 })
    fireEvent.pointerMove(window, { clientX: 160 })
    expect(edge?.getAttribute('d')).not.toBe(before)
    expect(onReschedule).not.toHaveBeenCalled()
    fireEvent.pointerUp(window, { clientX: 160 })
    expect(onReschedule).toHaveBeenCalledTimes(1)
  })

  it('resizes from the right edge handle without moving the start', () => {
    const { onReschedule } = renderGantt()
    const handle = document.querySelector('[data-gantt-resize="row-item-1"]')
    if (!handle) throw new Error('Missing resize handle')

    fireEvent.pointerDown(handle, { clientX: 200 })
    fireEvent.pointerUp(window, { clientX: 230 })

    expect(onReschedule).toHaveBeenCalledTimes(1)
    expect(onReschedule).toHaveBeenCalledWith({
      issueId: 'iss_1',
      plannedStart: day(0),
      plannedFinish: day(4) + DAY,
    })
  })

  it('does not reschedule when a drag ends where it started', () => {
    const { onReschedule } = renderGantt()

    fireEvent.pointerDown(barFor('row-item-1'), { clientX: 100 })
    fireEvent.pointerUp(window, { clientX: 100 })

    expect(onReschedule).not.toHaveBeenCalled()
  })

  it('draws a dependency to another bar without rescheduling either Issue', () => {
    const { onLinkDependency, onReschedule, container } = renderGantt({
      gantt: makeGantt({ edges: [] }),
    })
    const source = screen.getByRole('button', {
      name: 'Start dependency from Interview customers',
    })
    const target = screen.getByRole('button', {
      name: 'End dependency at Draft the brief',
    })
    fireEvent.pointerDown(source, {
      clientX: 100,
      clientY: 40,
      button: 0,
      pointerId: 1,
    })
    fireEvent.pointerMove(window, { clientX: 145, clientY: 85, pointerId: 1 })
    expect(
      container.querySelector('[data-gantt-link-preview]')
    ).toBeInTheDocument()
    expect(onLinkDependency).not.toHaveBeenCalled()
    fireEvent.pointerUp(target, { clientX: 145, clientY: 85, pointerId: 1 })
    expect(onLinkDependency).toHaveBeenCalledExactlyOnceWith({
      predecessorIssueId: 'iss_1',
      successorIssueId: 'iss_2',
    })
    expect(onReschedule).not.toHaveBeenCalled()
    expect(
      container.querySelector('[data-gantt-link-preview]')
    ).not.toBeInTheDocument()
  })

  it('offers a keyboard selection and stops cancel, self-link and already-linked pairs', () => {
    const { onLinkDependency } = renderGantt()
    const source = screen.getByRole('button', {
      name: 'Start dependency from Interview customers',
    })
    fireEvent.click(source)
    expect(source).toHaveAttribute('aria-pressed', 'true')
    fireEvent.keyDown(source, { key: 'Escape' })
    expect(source).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(source)
    fireEvent.click(
      screen.getByRole('button', {
        name: 'End dependency at Interview customers',
      })
    )
    fireEvent.click(source)
    fireEvent.click(
      screen.getByRole('button', { name: 'End dependency at Draft the brief' })
    )
    expect(onLinkDependency).not.toHaveBeenCalled()
    fireEvent.click(source)
    fireEvent.click(
      screen.getByRole('button', {
        name: 'End dependency at Outline the sections',
      })
    )
    expect(onLinkDependency).toHaveBeenCalledExactlyOnceWith({
      predecessorIssueId: 'iss_1',
      successorIssueId: 'iss_3',
    })
  })

  it('renders no drag handles when the viewer cannot edit', () => {
    const { container } = renderGantt({ canEdit: false })

    expect(container.querySelectorAll('[data-gantt-resize]')).toHaveLength(0)
    expect(
      screen.queryByRole('button', { name: /Start dependency/ })
    ).not.toBeInTheDocument()
    expect(barFor('row-item-1')).toHaveAttribute('role', 'img')
    expect(
      screen.getByRole('img', { name: /Interview customers, planned/ })
    ).toBeInTheDocument()
  })

  it('ignores arrow keys when the viewer cannot edit', () => {
    const { onReschedule } = renderGantt({ canEdit: false })

    fireEvent.keyDown(barFor('row-item-1'), { key: 'ArrowRight' })

    expect(onReschedule).not.toHaveBeenCalled()
  })

  it('renders an empty state when the gantt has no rows', () => {
    renderGantt({
      gantt: makeGantt({ rows: [], edges: [], criticalIssueIds: [] }),
    })

    expect(
      screen.getByText(/No work items to schedule yet/)
    ).toBeInTheDocument()
  })

  it('explains that no planned dates exist when nothing is scheduled', () => {
    const { container } = renderGantt({
      gantt: makeGantt({
        rows: [row({ id: 'row-unscheduled', name: 'Unscheduled work' })],
        edges: [],
        criticalIssueIds: [],
        range: { start: null, end: null },
      }),
    })

    expect(container.querySelectorAll('[data-gantt-bar]')).toHaveLength(0)
    expect(screen.getByText(/has planned dates yet/)).toBeInTheDocument()
  })

  it('scrolls the grid horizontally rather than the page', () => {
    const { container } = renderGantt()
    const grid = container.querySelector('[data-gantt-grid]')

    expect(grid).not.toBeNull()
    expect(grid?.className).toContain('overflow-x-auto')
  })
})
