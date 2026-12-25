// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { TemplateSummary } from './template-summary.js'
import type { ProjectTemplate } from './types.js'

function makeTemplate(overrides?: Partial<ProjectTemplate>): ProjectTemplate {
  return {
    object: 'projects.project-template',
    teamId: null,
    id: 'tpl_agile',
    key: 'agile-sprint',
    name: 'Agile sprint',
    description: 'Two-week delivery cadence',
    currentVersion: 3,
    sourceProjectId: 'prj_apollo',
    counts: { goals: 4, taskLists: 2, workItems: 12, dependencies: 3 },
    createdAt: Date.UTC(2026, 0, 5) / 1000,
    updatedAt: Date.UTC(2026, 2, 4) / 1000,
    ...overrides,
  }
}

describe('TemplateSummary', () => {
  afterEach(cleanup)

  it('renders the created and updated dates', () => {
    render(<TemplateSummary template={makeTemplate()} />)

    expect(screen.getByText('Jan 5, 2026')).toBeInTheDocument()
    expect(screen.getByText('Mar 4, 2026')).toBeInTheDocument()
  })
})
