/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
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
