// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { TemplatePreviewTable } from './template-preview-table.js'
import type { TemplatePreview } from './types.js'

const STARTS_AT = Date.UTC(2026, 2, 2) / 1000
const ENDS_AT = Date.UTC(2026, 2, 13) / 1000
const DUE_AT = Date.UTC(2026, 2, 9) / 1000

function makePreview(overrides?: Partial<TemplatePreview>): TemplatePreview {
  return {
    object: 'projects.template-preview',
    startDate: STARTS_AT,
    goals: [
      { ref: 'goal-1', name: 'Discovery', start: STARTS_AT, end: ENDS_AT },
    ],
    workItems: [
      { ref: 'item-1', title: 'Kickoff', start: STARTS_AT, due: DUE_AT },
    ],
    missing: { workItemTypes: [], workflowStates: [], labels: [] },
    ...overrides,
  }
}

function tables(): [HTMLElement, HTMLElement] {
  const [goals, workItems] = screen.getAllByRole('table')
  if (!goals || !workItems)
    throw new Error('Expected a goals and a work items table')
  return [goals, workItems]
}

describe('TemplatePreviewTable', () => {
  afterEach(cleanup)

  it('renders the start date the offsets were computed from', () => {
    render(<TemplatePreviewTable preview={makePreview()} />)

    expect(screen.getByText('Starts Mar 2, 2026')).toBeInTheDocument()
  })

  it('renders each goal with its computed start and end dates', () => {
    render(<TemplatePreviewTable preview={makePreview()} />)

    const [goals] = tables()

    expect(within(goals).getByText('Discovery')).toBeInTheDocument()
    expect(within(goals).getByText('Mar 2, 2026')).toBeInTheDocument()
    expect(within(goals).getByText('Mar 13, 2026')).toBeInTheDocument()
  })

  it('renders an em dash for a goal with no computed dates', () => {
    render(
      <TemplatePreviewTable
        preview={makePreview({
          goals: [
            { ref: 'goal-1', name: 'Discovery', start: null, end: null },
          ],
        })}
      />
    )

    const [goals] = tables()

    expect(within(goals).getAllByText('—')).toHaveLength(2)
  })

  it('renders each work item with its computed start and due dates', () => {
    render(<TemplatePreviewTable preview={makePreview()} />)

    const [, workItems] = tables()

    expect(within(workItems).getByText('Kickoff')).toBeInTheDocument()
    expect(within(workItems).getByText('Mar 2, 2026')).toBeInTheDocument()
    expect(within(workItems).getByText('Mar 9, 2026')).toBeInTheDocument()
  })

  it('renders an em dash for a work item with no computed dates', () => {
    render(
      <TemplatePreviewTable
        preview={makePreview({
          workItems: [
            { ref: 'item-1', title: 'Kickoff', start: null, due: null },
          ],
        })}
      />
    )

    const [, workItems] = tables()

    expect(within(workItems).getAllByText('—')).toHaveLength(2)
  })

  it('renders the goals table before the work items table', () => {
    render(<TemplatePreviewTable preview={makePreview()} />)

    const [goals, workItems] = tables()

    expect(within(goals).queryByText('Kickoff')).toBeNull()
    expect(within(workItems).queryByText('Discovery')).toBeNull()
  })

  it('renders every goal and work item row', () => {
    render(
      <TemplatePreviewTable
        preview={makePreview({
          goals: [
            {
              ref: 'goal-1',
              name: 'Discovery',
              start: STARTS_AT,
              end: ENDS_AT,
            },
            { ref: 'goal-2', name: 'Build', start: ENDS_AT, end: null },
          ],
          workItems: [
            { ref: 'item-1', title: 'Kickoff', start: STARTS_AT, due: DUE_AT },
            { ref: 'item-2', title: 'Review', start: null, due: DUE_AT },
            { ref: 'item-3', title: 'Ship', start: DUE_AT, due: ENDS_AT },
          ],
        })}
      />
    )

    const [goals, workItems] = tables()

    expect(within(goals).getAllByRole('row')).toHaveLength(3)
    expect(within(workItems).getAllByRole('row')).toHaveLength(4)
  })

  it('renders no notice when nothing is missing', () => {
    render(<TemplatePreviewTable preview={makePreview()} />)

    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('renders a destructive notice listing the missing keys', () => {
    render(
      <TemplatePreviewTable
        preview={makePreview({
          missing: {
            workItemTypes: ['Bug', 'Spike'],
            workflowStates: ['In review'],
            labels: ['urgent'],
          },
        })}
      />
    )

    const notice = screen.getByRole('alert')

    expect(notice).toHaveAttribute('data-tone', 'negative')
    expect(screen.getByText('Work item types: Bug, Spike')).toBeInTheDocument()
    expect(screen.getByText('Workflow states: In review')).toBeInTheDocument()
    expect(screen.getByText('Labels: urgent')).toBeInTheDocument()
  })

  it('renders only the missing groups that have keys', () => {
    render(
      <TemplatePreviewTable
        preview={makePreview({
          missing: {
            workItemTypes: [],
            workflowStates: [],
            labels: ['urgent'],
          },
        })}
      />
    )

    expect(screen.getByText('Labels: urgent')).toBeInTheDocument()
    expect(screen.queryByText(/Work item types:/)).toBeNull()
    expect(screen.queryByText(/Workflow states:/)).toBeNull()
  })

  it('renders a no-goals row when the definition has no goals', () => {
    render(<TemplatePreviewTable preview={makePreview({ goals: [] })} />)

    const [goals, workItems] = tables()

    expect(within(goals).getByText('No goals')).toBeInTheDocument()
    expect(within(workItems).getByText('Kickoff')).toBeInTheDocument()
  })

  it('renders a no-work-items row when the definition has no work items', () => {
    render(<TemplatePreviewTable preview={makePreview({ workItems: [] })} />)

    const [goals, workItems] = tables()

    expect(within(workItems).getByText('No work items')).toBeInTheDocument()
    expect(within(goals).getByText('Discovery')).toBeInTheDocument()
  })
})
