import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { OrgAvatar } from './org-avatar.js'

describe('OrgAvatar', () => {

  it('falls back to the monogram when the logo fails to load', () => {
    const { container } = render(
      <OrgAvatar name="Acme" src="https://example.com/missing.png" />
    )

    fireEvent.error(container.querySelector('img')!)

    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('A')).toBeInTheDocument()
  })
})
