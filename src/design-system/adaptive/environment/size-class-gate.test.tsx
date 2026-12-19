import '@testing-library/jest-dom/vitest'

import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const compact = vi.hoisted(() => ({ value: false }))
vi.mock('./use-size-class', () => ({ useIsCompact: () => compact.value }))

import { CompactOnly, RegularOnly } from './size-class-gate'

describe('size class gates', () => {
  afterEach(() => {
    compact.value = false
  })

  it('shows RegularOnly above compact and hides it on compact', () => {
    const { rerender } = render(<RegularOnly>Breadcrumb</RegularOnly>)
    expect(screen.getByText('Breadcrumb')).toBeInTheDocument()

    compact.value = true
    rerender(<RegularOnly>Breadcrumb</RegularOnly>)
    expect(screen.queryByText('Breadcrumb')).toBeNull()
  })

  it('shows CompactOnly only on compact', () => {
    const { rerender } = render(<CompactOnly>Phone</CompactOnly>)
    expect(screen.queryByText('Phone')).toBeNull()

    compact.value = true
    rerender(<CompactOnly>Phone</CompactOnly>)
    expect(screen.getByText('Phone')).toBeInTheDocument()
  })
})
