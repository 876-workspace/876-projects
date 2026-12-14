import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PromotionPreview } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({ request: vi.fn() }))
vi.mock('@/lib/client/request', () => mocks)
import { MilestonePromotionForm } from './milestone-promotion-form.js'

const preview: PromotionPreview = {
  snapshot: 'a'.repeat(64),
  sourceGoal: { id: 'ms_a', key: 'MS-1', name: 'Milestone' },
  sourceProject: { id: 'prj_src', key: 'SRC', name: 'Original project' },
  visibility: 'private',
  description: 'Milestone summary',
  startDate: 1700000000,
  targetDate: null,
  team: { id: 'team_1', name: 'Operations' },
  issues: [
    {
      id: 'iss_a',
      identifier: 'SRC-1',
      title: 'Eligible work',
      status: 'todo',
      related: true,
      hasChildren: false,
      reason: null,
    },
    {
      id: 'iss_b',
      identifier: 'SRC-2',
      title: 'Parent work',
      status: 'todo',
      related: false,
      hasChildren: true,
      reason: 'Move the hierarchy separately.',
    },
  ],
  hasMore: false,
  initiatives: [{ id: 'ini_a', name: 'Initiative A' }],
  receipt: null,
}
const receipt = {
  sourceGoal: preview.sourceGoal,
  sourceProject: preview.sourceProject,
  project: { id: 'prj_new', key: 'TEN', name: 'Milestone' },
  issues: [
    {
      id: 'iss_a',
      originalIdentifier: 'SRC-1',
      currentIdentifier: 'SRC-1',
      status: 'blocked' as const,
      note: 'Retry the move.',
    },
  ],
}

beforeEach(() => mocks.request.mockReset())
describe('milestone promotion review', () => {
  it('leaves Issues unselected and requires explicit confirmation after reviewing restrictions', async () => {
    mocks.request.mockResolvedValue({ data: receipt })
    render(<MilestonePromotionForm preview={preview} />)
    expect(screen.getByText('Operations', { exact: false })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Cancel' })).toHaveAttribute(
      'href',
      '/goals/ms_a'
    )
    expect(
      screen.getByRole('checkbox', { name: /Eligible work/ })
    ).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Parent work/ })).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Confirm create Project' })
    ).toBeDisabled()
    expect(mocks.request).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Unique project key'), {
      target: { value: 'ten' },
    })
    fireEvent.click(screen.getByRole('checkbox', { name: /Eligible work/ }))
    fireEvent.click(
      screen.getByRole('checkbox', { name: /I reviewed the new Project/ })
    )
    fireEvent.click(
      screen.getByRole('button', { name: 'Confirm create Project' })
    )
    expect(await screen.findByText('Project created')).toBeVisible()
    const [url, init] = mocks.request.mock.calls[0]!
    expect(url).toBe('/api/goals/ms_a/promotion')
    expect(JSON.parse(init.body)).toMatchObject({
      key: 'TEN',
      selectedIssueIds: ['iss_a'],
      initiativeIds: ['ini_a'],
    })
  })

  it('retries against the saved promotion rather than trying to create another Project', async () => {
    mocks.request.mockResolvedValue({ data: { ...receipt, issues: [] } })
    render(<MilestonePromotionForm preview={{ ...preview, receipt }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Retry pending moves' }))
    expect(
      await screen.findByText('0 moved · 0 pending or blocked')
    ).toBeVisible()
    expect(mocks.request).toHaveBeenCalledWith('/api/goals/ms_a/promotion', {
      method: 'PATCH',
    })
  })
})
