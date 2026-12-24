/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { StatusRing } from './status-ring'

afterEach(cleanup)

describe('StatusRing', () => {

  it('clamps the value to 0–100', () => {
    const { container } = render(<StatusRing value={140} label="Full" />)
    const value = container.querySelector<SVGCircleElement>(
      '.ds-status-ring-value'
    )!
    expect(Number(value.getAttribute('stroke-dashoffset'))).toBe(0)
  })
})
