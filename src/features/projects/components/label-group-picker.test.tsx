import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { LabelGroupPicker } from './label-group-picker.js'

const labels = [
  { id: 'bug', name: 'bug' },
  { id: 'g', name: 'Size', isGroup: true },
  { id: 's', name: 'small', parentId: 'g' },
]

describe('LabelGroupPicker', () => {
  it('renders a group as a section and never offers the group itself', () => {
    render(<LabelGroupPicker labels={labels} selectedIds={[]} onToggle={vi.fn()} />)
    expect(screen.getByRole('group', { name: /Size/ })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Size' })).not.toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'bug' })).toBeInTheDocument()
  })

  it('reports toggles', () => {
    const onToggle = vi.fn()
    render(<LabelGroupPicker labels={labels} selectedIds={[]} onToggle={onToggle} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'small' }))
    expect(onToggle).toHaveBeenCalledWith('s')
  })
})
