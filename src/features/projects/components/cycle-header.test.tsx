import type { Cycle } from '@876/projects/contracts'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { CycleHeader } from './cycle-header.js'

const mocks = vi.hoisted(() => ({
  remove: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => mocks }))
vi.mock('@/lib/client/cycles', () => ({
  cyclesClient: { delete: mocks.remove },
}))

const cycle: Cycle = {
  object: 'cycle',
  id: 'cyc_1',
  tenantId: 'tnt_1',
  projectId: 'prj_1',
  teamId: null,
  number: 2,
  name: 'Sprint 2',
  description: null,
  focus: null,
  startsAt: 1788400000,
  endsAt: 1789000000,
  completedAt: null,
  status: 'upcoming',
  progress: {
    total: 0,
    started: 0,
    completed: 0,
    estimatePoints: 0,
    startedEstimatePoints: 0,
    completedEstimatePoints: 0,
    scopeAdded: 0,
    scopeRemoved: 0,
  },
  throughput: {
    completedInWindow: 0,
    windowStart: 1788400000,
    windowEnd: 1789000000,
  },
  createdAt: 1788400000,
  updatedAt: 1788400000,
}

describe('cycle deletion action', () => {
  it('does not offer deletion without edit access', () => {
    render(<CycleHeader cycle={cycle} projectName={null} canEdit={false} />)
    expect(
      screen.queryByRole('button', { name: 'Delete' })
    ).not.toBeInTheDocument()
  })

  it('explains the Issue rule and does not call the API until confirmed', async () => {
    mocks.remove.mockResolvedValue({
      data: { id: cycle.id, deleted: true },
      error: null,
    })
    render(<CycleHeader cycle={cycle} projectName={null} canEdit />)
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Delete', exact: true })[0]!
    )
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Move or unassign all Issues')
    expect(mocks.remove).not.toHaveBeenCalled()
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Delete cycle' })
    )
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/cycles'))
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith(cycle.id)
  })

  it('shows a conflict and remains on the cycle if the API refuses deletion', async () => {
    mocks.remove.mockResolvedValue({
      data: null,
      error: {
        message: 'Move or unassign all Issues before deleting this cycle.',
      },
    })
    render(<CycleHeader cycle={cycle} projectName={null} canEdit />)
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Delete', exact: true })[0]!
    )
    const dialog = await screen.findByRole('alertdialog')
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Delete cycle' })
    )
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      'Move or unassign all Issues'
    )
    expect(mocks.replace).not.toHaveBeenCalled()
  })
})
