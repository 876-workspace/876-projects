import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Plan } from '@876/projects/contracts'
const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  update: vi.fn(),
  push: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
}))
vi.mock('@/lib/client/plans', () => ({
  plansClient: { create: mocks.create, update: mocks.update },
}))
import { PlanForm } from './plan-form'

beforeEach(() => {
  vi.clearAllMocks()
  mocks.create.mockResolvedValue({ data: { id: 'wpg_1' }, error: null })
  mocks.update.mockResolvedValue({ data: { id: 'wpg_1' }, error: null })
})

function existingPlan(): Plan {
  return {
    object: 'projects.plan',
    id: 'wpg_1',
    projectId: 'prj_1',
    title: 'Intent',
    kind: 'exploration',
    status: 'draft',
    summary: 'Why this exists',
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
  }
}
describe('Plan editor', () => {
  it('saves only on explicit submit and navigates to the Plan', async () => {
    render(<PlanForm projectId="prj_1" />)
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Intent' },
    })
    fireEvent.change(screen.getByLabelText('Plan · Markdown'), {
      target: { value: 'Design before work' },
    })
    fireEvent.change(screen.getByLabelText('Plan type'), {
      target: { value: 'phase-plan' },
    })
    expect(mocks.create).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith('prj_1', {
        title: 'Intent',
        body: 'Design before work',
        summary: null,
        kind: 'phase-plan',
      })
    )
    expect(mocks.push).toHaveBeenCalledWith('/projects/prj_1/plans/wpg_1')
  })
  it('keeps failed saves visible without navigating', async () => {
    mocks.create.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'Try again later.' },
    })
    render(<PlanForm projectId="prj_1" />)
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Intent' },
    })
    fireEvent.change(screen.getByLabelText('Plan · Markdown'), {
      target: { value: 'Design' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
    await screen.findByText('Try again later.')
    expect(mocks.push).not.toHaveBeenCalled()
  })
  it('prefills the existing plan and updates it with a strict payload', async () => {
    render(<PlanForm projectId="prj_1" plan={existingPlan()} />)
    expect(screen.getByLabelText('Title')).toHaveValue('Intent')
    expect(screen.getByLabelText('Plan · Markdown')).toHaveValue(
      'Design before work'
    )
    fireEvent.change(screen.getByLabelText('Title'), {
      target: { value: 'Sharper intent' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledWith('prj_1', 'wpg_1', {
        title: 'Sharper intent',
        body: 'Design before work',
        summary: 'Why this exists',
        kind: 'exploration',
      })
    )
    expect(mocks.create).not.toHaveBeenCalled()
    expect(mocks.push).toHaveBeenCalledWith('/projects/prj_1/plans/wpg_1')
  })
  it('keeps failed updates visible without navigating', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: { code: 'projects/unavailable', message: 'Try again later.' },
    })
    render(<PlanForm projectId="prj_1" plan={existingPlan()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save plan' }))
    await screen.findByText('Try again later.')
    expect(mocks.push).not.toHaveBeenCalled()
  })
})
