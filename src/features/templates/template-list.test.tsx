// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { TemplateList } from './template-list.js'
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
    sourceProjectId: null,
    counts: { goals: 4, taskLists: 2, workItems: 12, dependencies: 3 },
    createdAt: Date.UTC(2026, 0, 5) / 1000,
    updatedAt: Date.UTC(2026, 2, 4) / 1000,
    ...overrides,
  }
}

describe('TemplateList', () => {
  afterEach(cleanup)

  it('encodes the template id in the href', () => {
    render(
      <TemplateList
        templates={[makeTemplate({ id: 'tpl/one two' })]}
        hrefBase="/app/templates"
      />
    )

    expect(
      within(screen.getByRole('table')).getByRole('link', {
        name: 'Agile sprint',
      })
    ).toHaveAttribute('href', '/app/templates/tpl%2Fone%20two')
  })

  it('trims a trailing slash on hrefBase', () => {
    render(
      <TemplateList templates={[makeTemplate()]} hrefBase="/app/templates/" />
    )

    expect(
      within(screen.getByRole('table')).getByRole('link', {
        name: 'Agile sprint',
      })
    ).toHaveAttribute('href', '/app/templates/tpl_agile')
  })

  it('singularizes each count of one', () => {
    render(
      <TemplateList
        templates={[
          makeTemplate({
            counts: {
              goals: 1,
              taskLists: 1,
              workItems: 1,
              dependencies: 1,
            },
          }),
        ]}
        hrefBase="/app/templates"
      />
    )

    expect(
      within(screen.getByRole('table')).getByText(
        '1 goal · 1 task list · 1 work item · 1 dependency'
      )
    ).toBeInTheDocument()
  })

  it('renders empty counts as zero, not an em dash', () => {
    render(
      <TemplateList
        templates={[
          makeTemplate({
            counts: {
              goals: 0,
              taskLists: 0,
              workItems: 0,
              dependencies: 0,
            },
          }),
        ]}
        hrefBase="/app/templates"
      />
    )

    expect(
      within(screen.getByRole('table')).getByText(
        '0 goals · 0 task lists · 0 work items · 0 dependencies'
      )
    ).toBeInTheDocument()
  })

  it('renders the updated date', () => {
    render(
      <TemplateList templates={[makeTemplate()]} hrefBase="/app/templates" />
    )

    expect(
      within(screen.getByRole('table')).getByText('Mar 4, 2026')
    ).toBeInTheDocument()
  })
})
