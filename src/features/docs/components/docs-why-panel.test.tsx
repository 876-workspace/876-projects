/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { DocsWhy } from '@876/projects/contracts'
import { DocsWhyPanel } from './docs-why-panel'

const data: DocsWhy = {
  object: 'projects.docs-why',
  decisions: [
    {
      id: 'decision',
      displayId: 'PLAN/D01',
      title: 'Use evidence',
      status: 'accepted',
      supersededBy: null,
      background: [
        {
          documentId: 'pdoc',
          label: 'Research (research/a.md)',
          planId: 'plan',
        },
      ],
    },
    {
      id: 'old',
      displayId: 'PLAN/D02',
      title: 'Previous approach',
      status: 'superseded',
      supersededBy: { id: 'decision', displayId: 'PLAN/D01' },
      background: [],
    },
  ],
  statements: [],
  changedBy: [
    {
      runId: 'run',
      title: 'Implement evidence',
      completedAt: 1794614400,
      issueIdentifier: 'PROJ-1',
      hasWalkthrough: true,
    },
  ],
}

describe('DocsWhyPanel', () => {
  it('renders Decisions, background, supersession and a Run with its walkthrough link', () => {
    render(<DocsWhyPanel data={data} projectId="project" />)
    const panel = within(
      screen.getByRole('region', { name: 'Why it is this way' })
    )
    expect(
      panel.getByRole('link', { name: 'PLAN/D01 Use evidence · accepted' })
    ).toHaveAttribute('href', '/projects/project/decisions/decision')
    expect(
      panel.getByRole('link', { name: 'Research (research/a.md)' })
    ).toHaveAttribute('href', '/projects/project/plans/plan#pdoc')
    expect(
      panel.getByRole('link', {
        name: 'PLAN/D02 Previous approach · superseded',
      })
    ).toHaveClass('line-through')
    expect(panel.getByRole('link', { name: 'PLAN/D01' })).toHaveAttribute(
      'href',
      '/projects/project/decisions/decision'
    )
    expect(
      panel.getByRole('link', { name: 'Implement evidence' })
    ).toHaveAttribute('href', '/runs/run')
    expect(panel.getByText(/PROJ-1/)).toBeInTheDocument()
    expect(
      panel.getByRole('link', { name: 'How it works now' })
    ).toHaveAttribute('href', '/runs/run?section=reports#reports')
  })

  it('shows the empty line without empty subgroup headings', () => {
    render(
      <DocsWhyPanel
        data={{
          object: 'projects.docs-why',
          decisions: [],
          statements: [],
          changedBy: [],
        }}
        projectId="project"
      />
    )
    expect(
      screen.getByText('No decision is linked to this page yet.')
    ).toBeInTheDocument()
    expect(screen.queryByText('Decisions')).not.toBeInTheDocument()
    expect(screen.queryByText('Changed by')).not.toBeInTheDocument()
  })

  it('renders redacted background as text with no Plan link', () => {
    render(
      <DocsWhyPanel
        projectId="project"
        data={{
          ...data,
          changedBy: [],
          decisions: [
            {
              ...data.decisions[0]!,
              background: [
                {
                  documentId: 'pdoc',
                  label: 'A document of a plan you cannot open',
                  planId: null,
                },
              ],
            },
          ],
        }}
      />
    )
    expect(
      screen.getByText('A document of a plan you cannot open')
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('link', {
        name: 'A document of a plan you cannot open',
      })
    ).not.toBeInTheDocument()
    expect(screen.queryByText('How it works now')).not.toBeInTheDocument()
  })
})
