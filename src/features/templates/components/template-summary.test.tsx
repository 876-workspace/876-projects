import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { ProjectTemplate } from '@/features/templates/types'

import { ProjectsTemplateSummary } from './template-summary.js'

const template: ProjectTemplate = {
  object: 'projects.project-template',
  teamId: null,
  id: 'tmpl_1',
  key: 'website',
  name: 'Website launch',
  description: 'Launch a marketing site',
  currentVersion: 3,
  sourceProjectId: null,
  counts: { goals: 2, taskLists: 1, workItems: 9, dependencies: 4 },
  createdAt: 1791000000,
  updatedAt: 1791003600,
}

describe('ProjectsTemplateSummary', () => {
  it('renders the summary as a card with name and version', () => {
    render(<ProjectsTemplateSummary template={template} />)

    expect(
      screen.getByRole('heading', { name: 'Website launch' })
    ).toBeInTheDocument()
    expect(screen.getByText('v3')).toBeInTheDocument()
    expect(document.querySelector('[data-slot="card"]')).toBeInTheDocument()
  })
})
