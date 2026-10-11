import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}))

import { IssuesTable } from './issues-table'

const ISSUES = [
  {
    id: 'i1',
    identifier: 'PROJ-1',
    title: 'Fix the login redirect',
    status: 'in-progress',
    priority: 'high',
    projectKey: 'PROJ',
    assigneeUserId: null,
    labels: [],
    updatedAt: 1760000000,
  },
  {
    id: 'i2',
    identifier: 'PROJ-2',
    title: 'Archive old workspaces',
    status: 'done',
    priority: 'low',
    projectKey: 'PROJ',
    assigneeUserId: 'user_9',
    labels: [{ id: 'l1', name: 'cleanup', color: '#1e9e4a' }],
    updatedAt: 1760000000,
  },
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
})
