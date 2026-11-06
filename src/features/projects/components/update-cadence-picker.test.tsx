import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { UpdateCadencePicker } from './update-cadence-picker'

describe('UpdateCadencePicker', () => {
  it('renders cadence status with explicit text and glyph (not colour alone)', () => {
    render(
      <UpdateCadencePicker
        subjectType="project"
        subjectId="prj_1"
        cadence="weekly"
        cadenceState={{
          status: 'overdue',
          nextDueAt: 1700000000,
          lastPublishedAt: 1699000000,
          overdueDays: 4,
        }}
      />
    )

    expect(screen.getByText('Update overdue (4d)')).toBeInTheDocument()
    expect(screen.getByText(/Weekly · Every 7 days/)).toBeInTheDocument()
  })

  it('renders 44px minimum target size buttons and invokes onChange when canEdit is true', async () => {
    const onChange = vi.fn()

    render(
      <UpdateCadencePicker
        subjectType="initiative"
        subjectId="ini_1"
        cadence="off"
        canEdit
        onChange={onChange}
      />
    )

    const biweeklyBtn = screen.getByRole('button', {
      name: 'Biweekly (Every 14 days)',
    })
    expect(biweeklyBtn.className).toContain('min-h-11')
    expect(biweeklyBtn.className).toContain('min-w-11')

    fireEvent.click(biweeklyBtn)

    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith('biweekly')
    })
    expect(biweeklyBtn).toHaveAttribute('aria-pressed', 'true')
  })
})
