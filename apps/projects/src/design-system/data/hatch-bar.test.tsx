/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { HatchBar, VerificationBar } from './hatch-bar'

afterEach(cleanup)

describe('HatchBar', () => {
  it('sizes the fill to the value proportion', () => {
    const { container } = render(<HatchBar value={25} max={100} />)

    expect(container.querySelector('.hatch-fill')).toHaveStyle({ width: '25%' })
  })

  it('clamps out-of-range values to the track', () => {
    const { container, rerender } = render(<HatchBar value={140} max={100} />)

    expect(container.querySelector('.hatch-fill')).toHaveStyle({
      width: '100%',
    })

    rerender(<HatchBar value={-4} max={100} />)
    expect(container.querySelector('.hatch-fill')).toHaveStyle({ width: '0%' })
  })

  it('announces the value as a progressbar when labeled', () => {
    render(<HatchBar value={30} max={60} label="Milestone progress" />)

    expect(
      screen.getByRole('progressbar', { name: 'Milestone progress' })
    ).toHaveAttribute('aria-valuenow', '50')
  })

  it('paints the fill in the state color', () => {
    const { container } = render(<HatchBar value={10} tone="positive" />)

    expect(
      container.querySelector('.hatch-fill')?.getAttribute('style')
    ).toContain('--projects-hatch-c: var(--projects-positive)')
  })

  it('marks the target position', () => {
    const { container } = render(<HatchBar value={10} max={100} target={75} />)

    expect(container.querySelector('.hatch-target')).toHaveStyle({
      left: '75%',
    })
  })
})

describe('VerificationBar', () => {
  it('segments the track in state order', () => {
    const { container } = render(
      <VerificationBar passed={2} failed={1} pending={1} skipped={0} />
    )

    const fills = Array.from(container.querySelectorAll('.hatch-fill'))
    expect(fills).toHaveLength(3)
    expect(fills[0]).toHaveStyle({ left: '0%', width: '50%' })
    expect(fills[1]).toHaveStyle({ left: '50%', width: '25%' })
    expect(fills[2]).toHaveStyle({ left: '75%', width: '25%' })
  })

  it('renders an empty track when nothing ran', () => {
    const { container } = render(
      <VerificationBar passed={0} failed={0} pending={0} skipped={0} />
    )

    expect(container.querySelectorAll('.hatch-fill')).toHaveLength(0)
  })
})
