/** @vitest-environment jsdom */

import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  StoredTableDensityToggle,
  TableDensityToggle,
} from './table-density-toggle'

afterEach(() => {
  cleanup()
  window.localStorage.clear()
})

describe('TableDensityToggle', () => {
  it('renders desktop-only Comfortable and Compact buttons and calls onChange', () => {
    const onChange = vi.fn()
    render(<TableDensityToggle value="comfortable" onChange={onChange} />)

    const group = screen.getByRole('group', { name: 'Row density' })
    expect(group).toHaveClass('max-sm:hidden')

    const comfortable = screen.getByRole('button', { name: 'Comfortable' })
    const compact = screen.getByRole('button', { name: 'Compact' })
    expect(comfortable).toHaveAttribute('aria-pressed', 'true')
    expect(compact).toHaveAttribute('aria-pressed', 'false')

    fireEvent.click(comfortable)
    expect(onChange).not.toHaveBeenCalled()

    fireEvent.click(compact)
    expect(onChange).toHaveBeenCalledWith('compact')
  })

  it('persists density selection via StoredTableDensityToggle', () => {
    const onDensity = vi.fn()
    render(
      <StoredTableDensityToggle storageKey="releases" onDensity={onDensity} />
    )

    const compact = screen.getByRole('button', { name: 'Compact' })
    fireEvent.click(compact)

    expect(onDensity).toHaveBeenCalledWith('compact')
    expect(window.localStorage.getItem('projects:table-density:releases')).toBe(
      'compact'
    )
    expect(compact).toHaveAttribute('aria-pressed', 'true')
  })
})
