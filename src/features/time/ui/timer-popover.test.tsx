import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'

import { TimerPopover } from './timer-popover.js'

const OPTIONS = [
  { value: 'ctx-1', label: 'Acme website', group: 'Projects' },
  { value: 'ctx-2', label: 'Retainer' },
]

function baseProps() {
  return {
    elapsedSeconds: 150,
    contextOptions: OPTIONS,
    onStart: vi.fn(),
    onStop: vi.fn(),
    onDiscard: vi.fn(),
  }
}

describe('TimerPopover', () => {
  it('renders a start form with optional context when idle', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TimerPopover {...props} timer={null} />)

    await user.selectOptions(screen.getByLabelText('Context'), 'ctx-1')
    await user.click(screen.getByRole('button', { name: 'Start timer' }))

    expect(props.onStart).toHaveBeenCalledWith({
      contextValue: 'ctx-1',
      note: null,
    })
  })

  it('starts without a context when none is picked', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(<TimerPopover {...props} timer={null} />)

    await user.click(screen.getByRole('button', { name: 'Start timer' }))

    expect(props.onStart).toHaveBeenCalledWith({
      contextValue: null,
      note: null,
    })
  })

  it('shows running details with elapsed time', () => {
    render(
      <TimerPopover
        {...baseProps()}
        timer={{ startedAt: 1, contextLabel: 'Acme website' }}
      />
    )

    expect(screen.getByText('Acme website')).toBeInTheDocument()
    expect(screen.getByText('2:30')).toBeInTheDocument()
  })

  it('stops and discards a running timer', async () => {
    const user = userEvent.setup()
    const props = baseProps()
    render(
      <TimerPopover
        {...props}
        timer={{ startedAt: 1, contextLabel: 'Acme website' }}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Stop' }))
    await user.click(screen.getByRole('button', { name: 'Discard' }))

    expect(props.onStop).toHaveBeenCalledTimes(1)
    expect(props.onDiscard).toHaveBeenCalledTimes(1)
  })

  it('saves edited context and note when the host supports it', async () => {
    const user = userEvent.setup()
    const onSaveDetails = vi.fn()
    render(
      <TimerPopover
        {...baseProps()}
        timer={{ startedAt: 1, contextLabel: 'Acme website' }}
        onSaveDetails={onSaveDetails}
      />
    )

    await user.selectOptions(screen.getByLabelText('Context'), 'ctx-2')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(onSaveDetails).toHaveBeenCalledWith({
      contextValue: 'ctx-2',
      note: null,
    })
  })

  it('hides the save action without host support', () => {
    render(
      <TimerPopover
        {...baseProps()}
        timer={{ startedAt: 1, contextLabel: 'Acme website' }}
      />
    )

    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })
})
