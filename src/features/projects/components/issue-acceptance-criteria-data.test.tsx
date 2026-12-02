import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import type { AcceptanceCriterion } from '@876/projects/contracts'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ list: vi.fn() }))

vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { acceptanceCriteria: { list: mocks.list } } },
}))

import { IssueAcceptanceCriteriaData } from './issue-acceptance-criteria-data.js'

function criterion(
  overrides: Partial<AcceptanceCriterion> = {}
): AcceptanceCriterion {
  return {
    object: 'projects.acceptance-criterion',
    id: 'crit_1',
    tenantId: 'tenant_1',
    issueId: 'issue_1',
    description: 'The issue page has separate tabs.',
    position: 0,
    status: 'passed',
    verifiedAt: 1790000000,
    verifiedByUserId: 'user_1',
    verifiedByExecutionId: null,
    createdAt: 1790000000,
    updatedAt: 1790000000,
    ...overrides,
  }
}

function list(data: AcceptanceCriterion[]) {
  return {
    data: {
      object: 'list',
      data,
      has_more: false,
      total_count: data.length,
      url: '/',
    },
    error: null,
  }
}

async function renderCriteria() {
  const element = await IssueAcceptanceCriteriaData({
    orgId: 'org_1',
    issueId: 'issue_1',
    userLabels: { user_1: 'Ana Brown' },
  })
  return render(<>{element}</>)
}

describe('IssueAcceptanceCriteriaData', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows verified progress and resolved verification details', async () => {
    mocks.list.mockResolvedValue(
      list([
        criterion(),
        criterion({
          id: 'crit_2',
          description: 'Long description stays in the overview.',
          status: 'pending',
          verifiedAt: null,
          verifiedByUserId: null,
        }),
      ])
    )

    const { container } = await renderCriteria()

    expect(container.querySelector('[data-slot="card"]')).not.toBeNull()
    expect(screen.getByText('1 of 2 verified')).toBeInTheDocument()
    expect(screen.getByText(/Verified by Ana Brown on/)).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '1'
    )
    expect(
      screen.getByText('Long description stays in the overview.')
    ).toBeInTheDocument()
  })

  it('omits the card when the issue has no criteria', async () => {
    mocks.list.mockResolvedValue(list([]))

    const { container } = await renderCriteria()

    expect(container).toBeEmptyDOMElement()
  })
})
