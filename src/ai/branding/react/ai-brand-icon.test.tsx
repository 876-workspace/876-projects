import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { AiBrandIcon } from './ai-brand-icon.js'

describe('AiBrandIcon', () => {
  it('draws the plain cloud, not initials, for an unnamed cloud agent', () => {
    render(<AiBrandIcon iconKey="icons/cloud" name="Cloud agent" />)
    expect(screen.getByTestId('cloud-agent-mark')).toBeInTheDocument()
    expect(screen.queryByText('CA')).toBeNull()
  })

  it('renders initials when no icon key is given', () => {
    render(<AiBrandIcon iconKey={null} name="Future X" />)
    expect(screen.getByText('FX')).toBeInTheDocument()
  })
})
