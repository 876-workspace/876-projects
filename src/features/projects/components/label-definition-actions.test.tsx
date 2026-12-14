/** @vitest-environment jsdom */

import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Label } from '@876/projects/contracts'

const mocks = vi.hoisted(() => ({ update: vi.fn(), refresh: vi.fn() }))
vi.mock('@/lib/client', () => ({ labelsClient: { update: mocks.update } }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

import { LabelDefinitionActions } from './label-definition-actions'

const label: Label = {
  object: 'projects.label',
  id: 'lbl_1',
  tenantId: 'tenant_1',
  name: 'Urgent',
  color: '#ffaa11',
  position: 0,
  description: null,
  createdAt: 1,
  updatedAt: 1,
  archivedAt: null,
}

afterEach(cleanup)
beforeEach(() => {
  vi.resetAllMocks()
  mocks.update.mockResolvedValue({ data: label, error: null })
})

describe('Organization label definitions', () => {
  it('updates label metadata only after save', async () => {
    const user = userEvent.setup()
    render(<LabelDefinitionActions label={label} />)
    await user.click(screen.getByRole('button', { name: 'Edit Urgent' }))
    const form = screen.getByRole('form', { name: 'Edit Urgent' })
    await user.type(
      within(form).getByLabelText('Description'),
      'Needs attention'
    )
    await user.clear(within(form).getByLabelText('Sort position'))
    await user.type(within(form).getByLabelText('Sort position'), '12')
    await user.click(within(form).getByRole('button', { name: 'Save changes' }))
    expect(mocks.update).toHaveBeenCalledWith('lbl_1', {
      description: 'Needs attention',
      position: 12,
    })
  })

  it('archives only on confirmation and can restore without deleting a label', async () => {
    const user = userEvent.setup()
    const { rerender } = render(<LabelDefinitionActions label={label} />)
    await user.click(screen.getByRole('button', { name: 'Archive label' }))
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Cancel',
      })
    )
    expect(mocks.update).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Archive label' }))
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Archive',
      })
    )
    expect(mocks.update).toHaveBeenCalledWith('lbl_1', { archived: true })
    rerender(<LabelDefinitionActions label={{ ...label, archivedAt: 42 }} />)
    expect(
      screen.queryByRole('button', { name: 'Edit Urgent' })
    ).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Restore label' }))
    await user.click(
      within(screen.getByRole('alertdialog')).getByRole('button', {
        name: 'Restore',
      })
    )
    expect(mocks.update).toHaveBeenCalledWith('lbl_1', { archived: false })
  })
})
