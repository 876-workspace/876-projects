import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { AiBrandIcon } from './ai-brand-icon.js'

describe('AiBrandIcon', () => {

  it('renders initials when no icon key is given', () => {
    render(<AiBrandIcon iconKey={null} name="Future X" />)
    expect(screen.getByText('FX')).toBeInTheDocument()
  })
})
