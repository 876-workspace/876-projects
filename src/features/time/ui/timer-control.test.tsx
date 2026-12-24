import { act, render, screen } from '@testing-library/react'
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
})
