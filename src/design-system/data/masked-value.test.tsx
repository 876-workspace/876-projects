import { act, render, screen, fireEvent } from '@testing-library/react'
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const toast = vi.hoisted(() => vi.fn())
vi.mock('@/design-system/overlays/sonner', () => ({ toast }))

import { MaskedValue, REVEAL_VISIBLE_MS } from './masked-value'

const MASKED = '••••012'
const REVEALED = '000000012'

async function clickShow() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Show' }))
  })
}

describe('MaskedValue (D07, D09)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    toast.mockReset()
  })
  afterEach(() => vi.useRealTimers())

  it('renders only the masked value until a reveal answers', () => {
    const reveal = vi.fn(async () => REVEALED)
    render(<MaskedValue masked={MASKED} label="TRN" reveal={reveal} />)
    expect(screen.getByText(MASKED)).toBeInTheDocument()
    expect(screen.queryByText(REVEALED)).toBeNull()
    expect(reveal).not.toHaveBeenCalled()
  })

  it('shows the value from the reveal response, with the recorded note', async () => {
    render(
      <MaskedValue masked={MASKED} label="TRN" reveal={async () => REVEALED} />
    )
    await clickShow()
    expect(screen.getByText(REVEALED)).toBeInTheDocument()
    expect(screen.getByText('This view was recorded.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Hide' })).toBeInTheDocument()
  })

  it('hides the value again after 60 seconds', async () => {
    render(
      <MaskedValue masked={MASKED} label="TRN" reveal={async () => REVEALED} />
    )
    await clickShow()
    act(() => vi.advanceTimersByTime(REVEAL_VISIBLE_MS - 1))
    expect(screen.getByText(REVEALED)).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.queryByText(REVEALED)).toBeNull()
    expect(screen.getByText(MASKED)).toBeInTheDocument()
    expect(REVEAL_VISIBLE_MS).toBe(60_000)
  })

  it('hides on Hide', async () => {
    render(
      <MaskedValue masked={MASKED} label="TRN" reveal={async () => REVEALED} />
    )
    await clickShow()
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }))
    expect(screen.queryByText(REVEALED)).toBeNull()
  })

  it('caps a caller-provided visibility duration at 60 seconds', async () => {
    render(<MaskedValue masked={MASKED} label="TRN" reveal={async () => REVEALED} visibleMs={120_000} />)
    await clickShow()
    act(() => vi.advanceTimersByTime(60_000))
    expect(screen.queryByText(REVEALED)).toBeNull()
  })

  it('copies the value and never puts it in the toast', async () => {
    const writeText = vi.fn(async () => undefined)
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    })
    render(
      <MaskedValue masked={MASKED} label="TRN" reveal={async () => REVEALED} />
    )
    await clickShow()
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Copy' }))
    })
    expect(writeText).toHaveBeenCalledWith(REVEALED)
    expect(toast).toHaveBeenCalledWith('Copied')
    expect(JSON.stringify(toast.mock.calls)).not.toContain(REVEALED)
  })

  it('stays masked when the reveal is refused', async () => {
    render(
      <MaskedValue masked={MASKED} label="TRN" reveal={async () => null} />
    )
    await clickShow()
    expect(screen.getByText(MASKED)).toBeInTheDocument()
    expect(screen.queryByText('This view was recorded.')).toBeNull()
  })

  it('offers Request access instead of Show without a grant', () => {
    const onRequestAccess = vi.fn()
    render(
      <MaskedValue
        masked={MASKED}
        label="TRN"
        onRequestAccess={onRequestAccess}
      />
    )
    expect(screen.queryByRole('button', { name: 'Show' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Request access' }))
    expect(onRequestAccess).toHaveBeenCalledTimes(1)
  })
})
