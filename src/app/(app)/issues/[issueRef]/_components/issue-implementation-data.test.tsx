/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import type { Run } from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listRuns: vi.fn(),
  compactContext: vi.fn(),
  listExecutions: vi.fn(),
  listTasks: vi.fn(),
}))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      runs: { list: mocks.listRuns, compactContext: mocks.compactContext },
      executions: { list: mocks.listExecutions },
      tasks: { list: mocks.listTasks },
    },
  },
}))

import { IssueImplementationData } from './issue-implementation-data.js'

function list<T>(data: T[]) {
  return {
    data: {
      object: 'list',
      data,
      hasMore: false,
      totalCount: data.length,
      url: '/',
    },
    error: null,
  }
}

function makeRun(overrides: Partial<Run> = {}): Run {
  return {
    object: 'projects.run',
    id: 'imprun_1',
    tenantId: 'prjten_1',
    issueId: 'iss_1',
    projectId: 'prj_1',
    number: 1,
    title: 'Ship the Delivery backend',
    status: 'verifying',
    strategy: 'delegated',
    baseBranch: 'main',
    workingBranch: 'feature/projects-delivery',
    targets: [],
    startedAt: 1790000000,
    completedAt: null,
    createdByUserId: null,
    sourceRef: null,
    planId: null,
    planRevisionId: null,
    harnessSessionId: null,
    executionPattern: null,
    baseRevision: null,
    result: null,
    completionSummary: 'The run has a concise completion summary.',
    docsStatus: null,
    trackingPolicySnapshot: null,
    createdAt: 1790000000,
    updatedAt: 1790000000,
    ...overrides,
  }
}

async function renderRuns() {
  const element = await IssueImplementationData({
    orgId: 'org_1',
    issueRef: 'PROJ-234',
  })
  return render(<>{element}</>)
}

describe('IssueImplementationData', () => {
  it('links implementation records through the existing Plan and Run views', async () => {
    mocks.listRuns.mockResolvedValue(list([makeRun({ planId: 'plan_1' })]))
    await renderRuns()
    expect(screen.getByRole('link', { name: 'Linked plan' })).toHaveAttribute(
      'href',
      '/projects/prj_1/plans/plan_1'
    )
    expect(screen.getByRole('link', { name: 'Briefs' })).toHaveAttribute(
      'href',
      '/runs/imprun_1?issueRef=PROJ-234&section=briefs'
    )
    expect(screen.getByRole('link', { name: 'Reports' })).toHaveAttribute(
      'href',
      '/runs/imprun_1?issueRef=PROJ-234&section=reports'
    )
  })
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.compactContext.mockResolvedValue({
      data: { trackingHealth: { status: 'attention-required' } },
      error: null,
    })
    mocks.listExecutions.mockResolvedValue(list([]))
    mocks.listTasks.mockResolvedValue(list([]))
  })

  it('renders no run records when delivery is disabled', async () => {
    mocks.listRuns.mockResolvedValue({
      data: null,
      error: {
        code: 'projects/delivery-disabled',
        message: 'Delivery is disabled.',
      },
    })

    const { container } = await renderRuns()
    expect(container).toBeEmptyDOMElement()
  })

  it('explains when no runs exist', async () => {
    mocks.listRuns.mockResolvedValue(list([]))

    await renderRuns()
    expect(screen.getByText(/Runs appear here/)).toBeInTheDocument()
  })

  it('lists runs newest first and links each run to its existing detail page', async () => {
    mocks.listRuns.mockResolvedValue(
      list([
        makeRun({ id: 'imprun_1', number: 1, title: 'Earlier run' }),
        makeRun({ id: 'imprun_2', number: 2, title: 'Latest run' }),
      ])
    )

    const { container } = await renderRuns()
    const rows = container.querySelectorAll('ol > li')
    expect(rows[0]).toHaveTextContent('Latest run')
    expect(rows[1]).toHaveTextContent('Earlier run')
    expect(
      screen.getAllByText(/The run has a concise completion summary/)
    ).toHaveLength(2)
    expect(
      screen.getAllByRole('link', { name: 'View run details' })[0]
    ).toHaveAttribute('href', '/runs/imprun_2?issueRef=PROJ-234')
  })

  it('shows tracking as secondary state for the latest terminal run', async () => {
    mocks.listRuns.mockResolvedValue(list([makeRun({ status: 'completed' })]))
    await renderRuns()
    expect(screen.getByText('Tracking: attention required')).toBeInTheDocument()
    expect(mocks.compactContext).toHaveBeenCalledWith('org_1', 'imprun_1')
  })
})
