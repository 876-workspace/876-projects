import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'

import { TimeEntryForm } from './time-entry-form.js'

const CONTEXTS = [{ value: 'ctx-1', label: 'Acme website', group: 'Projects' }]

function baseProps() {
  return {
    initialDate: '2026-09-14',
    contextOptions: CONTEXTS,
    onSave: vi.fn(),
  }
}

describe('TimeEntryForm', () => {
  it('saves a duration entry in minutes', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TimeEntryForm {...props} />)

    await user.type(screen.getByLabelText('Duration'), '2:30')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(props.onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'duration',
        date: '2026-09-14',
        durationMinutes: 150,
      })
    )
  })

  it('shows a field error for an unparseable duration', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TimeEntryForm {...props} />)

    await user.type(screen.getByLabelText('Duration'), 'two hours')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(screen.getByRole('alert')).toBeInTheDocument()
    expect(props.onSave).not.toHaveBeenCalled()
  })

  it('switches to start-end mode and saves times', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TimeEntryForm {...props} />)

    await user.click(screen.getByRole('button', { name: 'Start and end' }))
    await user.type(screen.getByLabelText('Start time'), '09:00')
    await user.type(screen.getByLabelText('End time'), '10:30')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(props.onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: 'start-end',
        startTime: '09:00',
        endTime: '10:30',
      })
    )
  })

  it('offers full and half day in daily-rate mode with the hours hint', async () => {
    const user = userEvent.setup()
    const props = { ...baseProps(), hoursPerDay: 8 }
    render(<TimeEntryForm {...props} />)

    await user.click(screen.getByRole('button', { name: 'Day rate' }))

    expect(screen.getByText('Full day')).toBeInTheDocument()
    expect(screen.getByText('Half day')).toBeInTheDocument()
    expect(screen.getByText('Full day counts as 8h.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(props.onSave).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'daily-rate', dayLength: 'full' })
    )
  })

  it('hides the worker select unless the host allows choosing', () => {
    const { rerender } = render(<TimeEntryForm {...baseProps()} />)
    expect(screen.queryByLabelText('Worker')).toBeNull()

    rerender(
      <TimeEntryForm
        {...baseProps()}
        canChooseWorker
        workerOptions={[{ value: 'w-1', label: 'Ada' }]}
      />
    )
    expect(screen.getByLabelText('Worker')).toBeInTheDocument()
  })

  it('saves and opens a fresh form through Save and New', async () => {
    const user = userEvent.setup()
    const onSaveAndNew = vi.fn()
    render(<TimeEntryForm {...baseProps()} onSaveAndNew={onSaveAndNew} />)

    await user.type(screen.getByLabelText('Duration'), '1:00')
    await user.click(screen.getByRole('button', { name: 'Save & New' }))

    expect(onSaveAndNew).toHaveBeenCalledWith(
      expect.objectContaining({ durationMinutes: 60 })
    )
  })

  it('starts a timer from timer mode', async () => {
    const user = userEvent.setup()
    const onStartTimer = vi.fn()
    render(
      <TimeEntryForm {...baseProps()} initialMode="timer" onStartTimer={onStartTimer} />
    )

    await user.click(screen.getByRole('button', { name: 'Start timer' }))

    expect(onStartTimer).toHaveBeenCalledWith(
      expect.objectContaining({ mode: 'timer' })
    )
  })

  it('submits a null context when none is picked', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TimeEntryForm {...props} />)

    await user.type(screen.getByLabelText('Duration'), '30m')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(props.onSave).toHaveBeenCalledWith(
      expect.objectContaining({ contextValue: null })
    )
  })
})
