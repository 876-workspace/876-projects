import type { Label } from '@876/projects/contracts'
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { DeleteLabel, LabelEditor } from './label-record-actions.js'

const mocks = vi.hoisted(() => ({
  update: vi.fn(),
  remove: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
}))
vi.mock('next/navigation', () => ({ useRouter: () => mocks }))
vi.mock('@/lib/client', () => ({
  labelsClient: { update: mocks.update, delete: mocks.remove },
}))

const label: Label = {
  object: 'projects.label',
  id: 'lbl_1',
  tenantId: 'tnt_1',
  name: 'Status',
  color: '#112233',
  description: 'Previous description',
  parentId: null,
  isGroup: false,
  createdAt: 1,
  updatedAt: 1,
}
const group: Label = { ...label, id: 'grp_1', name: 'Workflow', isGroup: true }

describe('label record actions', () => {
  it('saves only changed details and can clear the description', async () => {
    mocks.update.mockResolvedValue({ data: label, error: null })
    render(<LabelEditor label={label} groups={[group]} />)
    fireEvent.change(screen.getByLabelText('Color'), {
      target: { value: '#445566' },
    })
    fireEvent.change(screen.getByLabelText('Description'), {
      target: { value: '' },
    })
    fireEvent.change(screen.getByLabelText('Group'), {
      target: { value: group.id },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save label' }))
    await waitFor(() =>
      expect(mocks.replace).toHaveBeenCalledWith('/labels/lbl_1')
    )
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith(label.id, {
      color: '#445566',
      description: null,
      parentId: group.id,
    })
  })

  it('rejects invalid changed colors without attempting to save', () => {
    render(<LabelEditor label={label} groups={[group]} />)
    fireEvent.change(screen.getByLabelText('Color'), {
      target: { value: 'bad input' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save label' }))
    expect(screen.getByRole('alert')).toHaveTextContent('six-digit hex color')
    expect(mocks.update).not.toHaveBeenCalled()
  })

  it('never removes an existing group when the group list could not be loaded', async () => {
    mocks.update.mockResolvedValue({ data: label, error: null })
    render(
      <LabelEditor label={{ ...label, parentId: group.id }} groups={null} />
    )
    expect(screen.queryByLabelText('Group')).not.toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('Name'), {
      target: { value: 'Renamed' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save label' }))
    await waitFor(() =>
      expect(mocks.update).toHaveBeenCalledExactlyOnceWith(label.id, {
        name: 'Renamed',
      })
    )
  })

  it('shows group conflicts without triggering an automatic forced move', async () => {
    mocks.update.mockResolvedValue({
      data: null,
      error: { message: 'Two labels would share a group.' },
    })
    render(<LabelEditor label={label} groups={[group]} />)
    fireEvent.change(screen.getByLabelText('Group'), {
      target: { value: group.id },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save label' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Two labels would share a group.'
    )
    expect(mocks.update).toHaveBeenCalledExactlyOnceWith(label.id, {
      parentId: group.id,
    })
    expect(mocks.replace).not.toHaveBeenCalled()
  })

  it('deletes a group only after confirmation and explains what happens to its labels', async () => {
    mocks.remove.mockResolvedValue({
      data: { id: group.id, deleted: true },
      error: null,
    })
    render(<DeleteLabel label={group} />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete label group' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('Its labels will remain without a group.')
    expect(mocks.remove).not.toHaveBeenCalled()
    fireEvent.click(
      within(dialog).getByRole('button', { name: 'Delete label group' })
    )
    await waitFor(() => expect(mocks.replace).toHaveBeenCalledWith('/labels'))
    expect(mocks.remove).toHaveBeenCalledExactlyOnceWith(group.id)
  })
})
