import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TimerControl } from './timer-control.js'

const NOW = 1_757_891_200_000
const STARTED_AT = Math.floor(NOW / 1000) - 65

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW)
})

afterEach(() => {
  vi.restoreAllMocks()
})

function idleProps() {
  return {
    variant: 'sidebar' as const,
    timer: null,
    onStart: vi.fn(),
    onStop: vi.fn(),
    onDiscard: vi.fn(),
  }
}

describe('TimerControl', () => {
  it('shows a Start timer action when idle', () => {
    render(<TimerControl {...idleProps()} />)

    expect(screen.getByRole('button', { name: 'Start timer' })).toBeInTheDocument()
  })

  it('starts the timer through the host callback', async () => {
    const user = userEvent.setup()
    const props = idleProps()
    render(<TimerControl {...props} />)

    await user.click(screen.getByRole('button', { name: 'Start timer' }))

    expect(props.onStart).toHaveBeenCalledTimes(1)
  })

  it('shows the context label and ticking elapsed time when running', () => {
    render(
      <TimerControl
        {...idleProps()}
        timer={{ startedAt: STARTED_AT, contextLabel: 'Acme website' }}
      />
    )

    expect(screen.getByText('Acme website')).toBeInTheDocument()
    expect(screen.getByText('1:05')).toBeInTheDocument()
  })

  it('hides ticking text from assistive tech', () => {
    render(
      <TimerControl
        {...idleProps()}
        timer={{ startedAt: STARTED_AT, contextLabel: 'Acme website' }}
      />
    )

    expect(screen.getByText('1:05')).toHaveAttribute('aria-hidden', 'true')
  })

  it('stops and discards through host callbacks', async () => {
    const user = userEvent.setup()
    const props = idleProps()
    render(
      <TimerControl
        {...props}
        timer={{ startedAt: STARTED_AT, contextLabel: 'Acme website' }}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Stop' }))
    await user.click(screen.getByRole('button', { name: 'Discard' }))

    expect(props.onStop).toHaveBeenCalledTimes(1)
    expect(props.onDiscard).toHaveBeenCalledTimes(1)
  })

  it('never renders a Pause control', () => {
    render(
      <TimerControl
        {...idleProps()}
        timer={{ startedAt: STARTED_AT, contextLabel: 'Acme website' }}
      />
    )

    expect(screen.queryByRole('button', { name: /pause/i })).toBeNull()
  })

  it('announces start and stop transitions in the live region', () => {
    const props = idleProps()
    const { rerender } = render(<TimerControl {...props} />)
    expect(screen.getByText('', { selector: '[aria-live="polite"]' })).toBeInTheDocument()

    rerender(
      <TimerControl {...props} timer={{ startedAt: STARTED_AT }} />
    )
    expect(screen.getByText('Timer started')).toBeInTheDocument()

    act(() => {
      rerender(<TimerControl {...props} timer={null} />)
    })
    expect(screen.getByText('Timer stopped')).toBeInTheDocument()
  })

  it('renders the compact variant as an indicator', () => {
    render(
      <TimerControl
        {...idleProps()}
        variant="compact"
        timer={{ startedAt: STARTED_AT }}
      />
    )

    expect(screen.getByTestId('timer-running-dot')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
  })
})
