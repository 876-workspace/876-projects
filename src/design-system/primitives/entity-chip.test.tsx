/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { EntityChip } from './entity-chip.js'

afterEach(cleanup)

describe('EntityChip', () => {
  it('links the reference without an underline style', () => {
    render(<EntityChip href="/issues/PROJ-1">PROJ-1</EntityChip>)

    const link = screen.getByRole('link', { name: 'PROJ-1' })
    expect(link).toHaveAttribute('href', '/issues/PROJ-1')
    expect(link.className).not.toMatch(/underline/)
  })

  it('renders static references as text', () => {
    render(<EntityChip mono>feature/branch</EntityChip>)

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByText('feature/branch')).toBeInTheDocument()
  })
})
