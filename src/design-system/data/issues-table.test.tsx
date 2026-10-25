import { renderToStaticMarkup } from 'react-dom/server'
import type { Issue } from '@876/projects/contracts'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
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
})
