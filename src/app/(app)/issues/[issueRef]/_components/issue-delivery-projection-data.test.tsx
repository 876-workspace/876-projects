/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import type { IssueDeliveryProjection } from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ forIssue: vi.fn() }))

vi.mock('@/lib/clients/projects', () => ({
  projects: {
    delivery: {
      issueProjection: { forIssue: mocks.forIssue },
    },
  },
}))

import { IssueDeliveryProjectionData } from './issue-delivery-projection-data.js'

function makeProjection(
  overrides: Partial<IssueDeliveryProjection> = {}
): IssueDeliveryProjection {
  return {
    issueId: 'iss_1',
    identifier: 'PROJ-1',
    workflowState: 'todo',
    deliveryState: 'not-started',
    evidence: {
      activeRunIds: [],
      completedRunIds: [],
      openPullRequests: [],
      mergedPullRequests: [],
      verificationPassed: 0,
      verificationFailed: 0,
      semanticTasksPending: 0,
      semanticTasksCompleted: 0,
      reportsPresent: false,
    },
    acceptance: {
      declared: false,
      requiredVerifications: [],
      satisfied: false,
    },
    scope: [],
    unattributed: [],
    attributionStatus: 'unavailable',
    drift: null,
    ...overrides,
  }
}

async function renderProjection() {
  const element = await IssueDeliveryProjectionData({
    orgId: 'org_1',
    issueRef: 'PROJ-1',
  })
  return render(<>{element}</>)
}

describe('IssueDeliveryProjectionData', () => {
  it('shows unavailable attribution rather than implying there are no gaps', async () => {
    await renderProjection()
    expect(
      screen.getByText(/Attribution gaps have not been checked/)
    ).toBeInTheDocument()
  })
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.forIssue.mockResolvedValue({
      data: makeProjection(),
      error: null,
    })
  })

  it('shows workflow and delivery state independently', async () => {
    mocks.forIssue.mockResolvedValue({
      data: makeProjection({
        deliveryState: 'completed-evidence',
        drift: 'workflow-behind-delivery',
        recommendedTransition: {
          from: 'todo',
          to: 'done',
          reasonCode: 'evidence-complete',
        },
      }),
      error: null,
    })

    await renderProjection()

    expect(mocks.forIssue).toHaveBeenCalledWith('org_1', 'PROJ-1')
    expect(screen.getByText('Delivery state')).toBeInTheDocument()
    expect(screen.getByText('Todo')).toBeInTheDocument()
    expect(screen.getByText('Completed evidence')).toBeInTheDocument()
    expect(screen.getByText('Workflow behind delivery')).toBeInTheDocument()
    expect(screen.getByText(/Recommended: Todo → Done/)).toBeInTheDocument()
  })

  it('summarizes evidence, scope, and failing verifications', async () => {
    mocks.forIssue.mockResolvedValue({
      data: makeProjection({
        deliveryState: 'active',
        evidence: {
          activeRunIds: ['imprun_1'],
          completedRunIds: ['imprun_0'],
          openPullRequests: ['https://example.test/pr/2'],
          mergedPullRequests: [],
          verificationPassed: 4,
          verificationFailed: 1,
          semanticTasksPending: 1,
          semanticTasksCompleted: 2,
          reportsPresent: true,
        },
        acceptance: {
          declared: true,
          requiredVerifications: ['unit'],
          satisfied: false,
        },
        scope: ['apps/api'],
      }),
      error: null,
    })

    await renderProjection()

    expect(screen.getByText(/1 active run/)).toBeInTheDocument()
    expect(screen.getByText(/1 completed run/)).toBeInTheDocument()
    expect(screen.getByText(/1 open PR/)).toBeInTheDocument()
    expect(screen.getByText(/4 passed \/ 1 failed checks/)).toBeInTheDocument()
    expect(screen.getByText(/2\/3 tasks complete/)).toBeInTheDocument()
    expect(screen.getByText(/Scope: apps\/api/)).toBeInTheDocument()
    expect(screen.getByText(/unresolved checks: unit/)).toBeInTheDocument()
  })

  it('shows an empty state when no evidence exists', async () => {
    await renderProjection()

    expect(screen.getByText('No delivery evidence yet.')).toBeInTheDocument()
  })

  it('collapses when delivery is disabled and notices other errors', async () => {
    mocks.forIssue.mockResolvedValue({
      data: null,
      error: { code: 'projects/delivery-disabled', message: 'off' },
    })
    const { container } = await renderProjection()
    expect(container.textContent).toBe('')

    mocks.forIssue.mockResolvedValue({
      data: null,
      error: { code: 'projects/internal-error', message: 'boom' },
    })
    await renderProjection()
    expect(
      screen.getByText('Delivery state could not be loaded')
    ).toBeInTheDocument()
  })
})
