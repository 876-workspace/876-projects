/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { StatusRing } from './status-ring'

afterEach(cleanup)

describe('StatusRing', () => {
  it('is an image with its label, tone and number', () => {
    render(
      <StatusRing value={72} display="72" label="72% used" tone="warning" />
    )
    const ring = screen.getByRole('img', { name: '72% used' })
    expect(ring).toHaveAttribute('data-tone', 'amber')
    expect(ring).toHaveTextContent('72')
  })

  it('clamps the value to 0–100', () => {
    const { container } = render(<StatusRing value={140} label="Full" />)
    const value = container.querySelector<SVGCircleElement>(
      '.ds-status-ring-value'
    )!
    expect(Number(value.getAttribute('stroke-dashoffset'))).toBe(0)
  })
})
