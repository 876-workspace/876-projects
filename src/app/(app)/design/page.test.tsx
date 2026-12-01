/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import DesignPage from './page'

describe('DesignPage', () => {
  it('renders tokens, primitives, forms, callouts, empty/loading and overlays', () => {
    render(<DesignPage />)

    for (const heading of [
      'Colors',
      'Tones',
      'Type',
      'Sizes and radii',
      'Shadows',
      'Buttons',
      'Status and chips',
      'Forms',
      'Callouts',
      'Empty and loading',
      'Overlays',
    ]) {
      expect(screen.getByRole('heading', { name: heading })).toBeInTheDocument()
    }

    expect(screen.getByRole('button', { name: 'Primary' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Dialog' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sheet' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Popover' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Command' })).toBeInTheDocument()
    expect(screen.getByLabelText('Input')).toBeInTheDocument()
    expect(screen.getByLabelText('Project name')).toBeInTheDocument()
  })
})
