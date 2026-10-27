import { renderToStaticMarkup } from 'react-dom/server'
import type { Issue } from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'

import { ProjectsBoard, ProjectsBoardCard } from './projects-board.js'

function makeIssue(overrides: Partial<Issue> = {}): Issue {
  return {
    id: 'iss_1',
    identifier: 'PROJ-1',
    title: 'Ship the release',
    status: 'in-progress',
    state: { name: 'In Progress', category: 'started' },
    priority: 'high',
    assigneeUserId: 'usr_1',
    ...overrides,
  } as Issue
}

describe('ProjectsBoardCard', () => {
  it('renders identifier, title, status, and priority', () => {
    const markup = renderToStaticMarkup(
      <ProjectsBoardCard issue={makeIssue()} issuesHref="/issues" />
    )

    expect(markup).toContain('href="/issues/PROJ-1"')
    expect(markup).toContain('Ship the release')
    expect(markup).toContain('In Progress')
    expect(markup).toContain('High')
    expect(markup).toContain('grid-cols-[auto_minmax(0,1fr)]')
  })

  it('shows the assignee label when mapped', () => {
    const markup = renderToStaticMarkup(
      <ProjectsBoardCard
        issue={makeIssue()}
        issuesHref="/issues"
        assigneeLabels={{ usr_1: 'Raheem S' }}
      />
    )

    expect(markup).toContain('Raheem S')
  })

  it('labels numeric and date properties for screen readers', () => {
    const markup = renderToStaticMarkup(
      <ProjectsBoardCard
        issue={makeIssue()}
        issuesHref="/issues"
        properties={['dueDate', 'estimate', 'subIssueProgress', 'updated']}
      />
    )
    expect(markup).toContain('Due date:')
    expect(markup).toContain('Estimate:')
    expect(markup).toContain('Sub-issues:')
    expect(markup).toContain('Updated:')
  })
})

describe('ProjectsBoard', () => {
  it('renders grouped columns with counts', () => {
    const markup = renderToStaticMarkup(
      <ProjectsBoard
        groups={[
          { key: 'todo', label: 'To do', issues: [makeIssue()] },
          { key: 'done', label: 'Done', issues: [] },
        ]}
        issuesHref="/issues"
      />
    )

    expect(markup).toContain('To do')
    expect(markup).toContain('Done')
    expect(markup).toContain('Ship the release')
    expect(markup).toContain('No items')
  })

  it('renders a quiet empty state without groups', () => {
    const markup = renderToStaticMarkup(
      <ProjectsBoard groups={[]} issuesHref="/issues" />
    )

    expect(markup).toContain('No work items match these filters.')
  })
})
