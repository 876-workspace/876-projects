import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Plan } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({
  linksUpdate: vi.fn(),
  createWork: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}))

vi.mock('@/lib/client/plans', () => ({
  plansClient: {
    linksUpdate: mocks.linksUpdate,
    createWork: mocks.createWork,
  },
}))

import { PlanWorkForm } from './plan-work-form'

function makePlan(overrides?: Partial<Plan>): Plan {
  return {
    object: 'projects.plan',
    id: 'wpg_1',
    projectId: 'prj_1',
    title: 'Intent',
    kind: 'exploration',
    status: 'draft',
    summary: null,
    format: 'markdown',
    webUrl: 'https://example.test/projects/prj_1/plans/wpg_1',
    updatedAt: 1700000000,
    currentRevision: 3,
    page: {
      object: 'projects.wiki-page',
      id: 'wpg_1',
      tenantId: 'org_1',
      projectId: 'prj_1',
      slug: 'intent',
      title: 'Intent',
      body: 'Design before work',
      parentPageId: null,
      issueId: null,
      implementationRunId: null,
      kind: null,
      implementationPlanStatus: null,
      implementationPlanSourceRef: null,
      implementationPlanSummary: null,
      revisionCount: 3,
      authorUserId: 'usr_1',
      authorExecutionId: null,
      createdAt: 1700000000,
      updatedAt: 1700000000,
    },
    associations: [],
    pinnedRuns: [],
    ...overrides,
  }
}

const issues = [
  { id: 'iss_1', label: 'Issue one' },
  { id: 'iss_2', label: 'Issue two' },
]
const phases = [{ id: 'ph_1', label: 'Phase one' }]

function renderForm(plan?: Plan) {
  render(
    <PlanWorkForm
      projectId="prj_1"
      initialPlan={plan ?? makePlan()}
      issues={issues}
      phases={phases}
    />
  )
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.linksUpdate.mockResolvedValue({
    data: makePlan(),
    error: null,
  })
  mocks.createWork.mockResolvedValue({ data: makePlan(), error: null })
})

describe('PlanWorkForm explicit submit', () => {
  it('makes no API call on render or action change (no automatic Run)', () => {
    renderForm()
    expect(mocks.linksUpdate).not.toHaveBeenCalled()
    expect(mocks.createWork).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Action'), {
      target: { value: 'create-issues' },
    })
    fireEvent.change(screen.getByLabelText('Action'), {
      target: { value: 'implementation-plan' },
    })
    expect(mocks.linksUpdate).not.toHaveBeenCalled()
    expect(mocks.createWork).not.toHaveBeenCalled()
  })

  it('links an issue only on submit and navigates to the Plan', async () => {
    renderForm()
    fireEvent.change(screen.getByLabelText('Issue'), {
      target: { value: 'iss_2' },
    })
    expect(mocks.linksUpdate).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    await waitFor(() =>
      expect(mocks.linksUpdate).toHaveBeenCalledWith('prj_1', 'wpg_1', [
        { targetType: 'issue', targetId: 'iss_2', relation: 'plans' },
      ])
    )
    expect(mocks.push).toHaveBeenCalledWith('/projects/prj_1/plans/wpg_1')
  })

  it('preserves other associations, collapses an already-linked target to one, and never submits read-only titles', async () => {
    renderForm(
      makePlan({
        associations: [
          {
            targetType: 'issue',
            targetId: 'iss_1',
            relation: 'plans',
            title: 'Existing issue',
          },
          {
            targetType: 'phase',
            targetId: 'ph_1',
            relation: 'context',
            title: 'Phase title',
          },
        ],
      })
    )
    fireEvent.change(screen.getByLabelText('Issue'), {
      target: { value: 'iss_1' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    await waitFor(() => expect(mocks.linksUpdate).toHaveBeenCalledTimes(1))
    const payload = mocks.linksUpdate.mock.calls[0][2] as Record<
      string,
      unknown
    >[]
    expect(payload).toHaveLength(2)
    expect(
      payload.filter(
        (link) =>
          link['targetType'] === 'issue' &&
          link['targetId'] === 'iss_1' &&
          link['relation'] === 'plans'
      )
    ).toHaveLength(1)
    expect(payload).toContainEqual({
      targetType: 'phase',
      targetId: 'ph_1',
      relation: 'context',
    })
    for (const link of payload) expect(link).not.toHaveProperty('title')
  })

  it('creates issues from one title per line', async () => {
    renderForm()
    fireEvent.change(screen.getByLabelText('Action'), {
      target: { value: 'create-issues' },
    })
    fireEvent.change(
      screen.getByLabelText('Issue titles · one per line, up to 20'),
      { target: { value: 'First\n\nSecond\n' } }
    )
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    await waitFor(() =>
      expect(mocks.createWork).toHaveBeenCalledWith('prj_1', 'wpg_1', {
        action: 'create-issues',
        titles: ['First', 'Second'],
      })
    )
    expect(mocks.linksUpdate).not.toHaveBeenCalled()
  })

  it('sends the canonical revision action for an implementation plan', async () => {
    renderForm()
    fireEvent.change(screen.getByLabelText('Action'), {
      target: { value: 'implementation-plan' },
    })
    expect(
      screen.getByText(
        'This creates a new canonical revision from this Plan. Existing Run pins keep their exact revision.'
      )
    ).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Issue'), {
      target: { value: 'iss_1' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    await waitFor(() =>
      expect(mocks.createWork).toHaveBeenCalledWith('prj_1', 'wpg_1', {
        action: 'implementation-plan',
        issueId: 'iss_1',
      })
    )
    expect(mocks.linksUpdate).not.toHaveBeenCalled()
  })

  it('keeps failed work saves visible without navigating', async () => {
    mocks.linksUpdate.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'Try again later.' },
    })
    renderForm()
    fireEvent.change(screen.getByLabelText('Issue'), {
      target: { value: 'iss_1' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save work' }))
    await screen.findByText('Try again later.')
    expect(mocks.push).not.toHaveBeenCalled()
  })
})
