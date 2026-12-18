import { render, screen } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { DEFAULT_ISSUE_DISPLAY } from '@876/projects/contracts'

const OUTAGE = {
  code: 'projects/api-unavailable',
  message:
    '876 Projects API at https://876-projects-api.eight76.workers.dev is unavailable (500). Check the hosting/database, or point eight76 at another server with `eight76 login --url <url>`.',
}

const mocks = vi.hoisted(() => ({
  issues: vi.fn(),
  labels: vi.fn(),
  projects: vi.fn(),
  members: vi.fn(),
  states: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))
vi.mock('@/lib/auth/require-projects-context', () => ({
  requireProjectsContext: async () => ({ orgId: 'org', userId: 'user' }),
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    issues: { list: mocks.issues, collectionQuery: () => ({}) },
    labels: { list: mocks.labels },
    projects: { list: mocks.projects },
  },
}))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: mocks.members,
}))
vi.mock('@/features/projects/workflow-state-options', () => ({
  loadWorkflowStateOptions: mocks.states,
}))
vi.mock('./issues-grid-controls', () => ({
  IssuesCollectionView: () => <div>Issue list</div>,
}))
vi.mock('./issue-collection-context', () => ({
  buildIssueCollection: () => undefined,
}))
vi.mock('@/features/projects/components/issue-selection-bar', () => ({
  IssueSelectionBar: () => null,
}))
vi.mock('@/features/projects/components/issue-bulk-actions', () => ({
  IssueBulkActions: () => null,
}))
vi.mock('@/features/projects/components/issue-selection-commands', () => ({
  IssueSelectionCommands: () => null,
}))
vi.mock('@/features/projects/issue-selection', () => ({
  IssueSelectionProvider: ({ children }: { children: React.ReactNode }) =>
    children,
}))
vi.mock('@/design-system/data/data-table-pagination', () => ({
  DataTablePagination: () => null,
}))

import { IssuesData } from './issues-data.js'

const empty = { data: { data: [], has_more: false }, error: null }

beforeEach(() => {
  mocks.issues.mockResolvedValue(empty)
  mocks.labels.mockResolvedValue(empty)
  mocks.projects.mockResolvedValue(empty)
  mocks.members.mockResolvedValue({
    labels: {},
    memberOptions: [],
    error: null,
  })
  mocks.states.mockResolvedValue({ states: [], error: null })
})

async function renderIssues(supportingNotice?: boolean) {
  return render(
    await IssuesData({
      query: {} as never,
      groupBy: 'none',
      display: DEFAULT_ISSUE_DISPLAY,
      supportingNotice,
    })
  )
}

function expectNoInfrastructure(text: string) {
  expect(text).not.toMatch(/https?:\/\//)
  expect(text).not.toMatch(/eight76/i)
  expect(text).not.toContain('(500)')
}

it('shows a compact unavailable list with Try again, not a second notice', async () => {
  mocks.issues.mockResolvedValue({ data: null, error: OUTAGE })
  mocks.states.mockResolvedValue({ states: [], error: OUTAGE })
  const { container } = await renderIssues(false)
  expect(screen.getByText('Issues could not be loaded.')).toBeTruthy()
  screen.getByRole('button', { name: 'Try again' }).click()
  expect(mocks.refresh).toHaveBeenCalledOnce()
  expect(screen.getAllByRole('status')).toHaveLength(1)
  expect(screen.queryByRole('alert')).toBeNull()
  expect(container.querySelector('[data-slot="callout"]')).toBeNull()
  expectNoInfrastructure(container.textContent ?? '')
})

it('shows one supporting notice in web copy when the list loaded', async () => {
  mocks.states.mockResolvedValue({ states: [], error: OUTAGE })
  mocks.labels.mockResolvedValue({ data: null, error: OUTAGE })
  const { container } = await renderIssues()
  expect(container.querySelectorAll('[data-slot="callout"]')).toHaveLength(1)
  expect(container.textContent).toContain(
    'Projects is temporarily unavailable. Try again in a moment.'
  )
  expect(screen.getByText('Issue list')).toBeTruthy()
  expectNoInfrastructure(container.textContent ?? '')
})

it('leaves the supporting notice to the page when asked', async () => {
  mocks.states.mockResolvedValue({ states: [], error: OUTAGE })
  const { container } = await renderIssues(false)
  expect(container.querySelector('[data-slot="callout"]')).toBeNull()
})

it('still says plainly when access is missing', async () => {
  mocks.issues.mockResolvedValue({
    data: null,
    error: { code: 'projects/forbidden', message: 'You cannot view these.' },
  })
  await renderIssues()
  expect(
    screen.getByText('You do not have access to these issues')
  ).toBeTruthy()
})
