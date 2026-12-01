import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { HatchBar } from './hatch-bar'

afterEach(cleanup)

describe('HatchBar', () => {
  it('renders a meter clamped to 0..100 with a hatched bar and optional target marker', () => {
    const { container } = render(
      <HatchBar value={125} target={80} tone="positive" label="Completion" />
    )
    const meter = screen.getByRole('meter', { name: 'Completion' })
    expect(meter).toHaveAttribute('aria-valuenow', '100')
    const bar = container.querySelector('.ds-hatch')
    expect(bar).toHaveAttribute('data-tone', 'positive')
    expect(bar).toHaveStyle({ width: '100%' })
    const marker = container.querySelector('.ds-meter-marker')
    expect(marker).toHaveStyle({ left: '80%' })
  })

  it('clamps negative values to zero and omits marker when target is absent', () => {
    const { container } = render(
      <HatchBar value={-10} tone="estimate" label="Estimate" />
    )
    expect(screen.getByRole('meter', { name: 'Estimate' })).toHaveAttribute(
      'aria-valuenow',
      '0'
    )
    expect(container.querySelector('.ds-meter-marker')).toBeNull()
  })
})
