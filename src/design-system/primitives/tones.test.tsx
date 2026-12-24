import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { DeltaPill } from './delta-pill'
import { OrgAvatar } from './org-avatar'

describe('DeltaPill', () => {
  it('defaults the tone from the direction and honours an override', () => {
    render(
      <>
        <DeltaPill direction="up">6.2%</DeltaPill>
        <DeltaPill direction="down">1.2 pts</DeltaPill>
        <DeltaPill direction="up" tone="bad">
          Cost
        </DeltaPill>
      </>
    )
    expect(screen.getByText('6.2%')).toHaveAttribute('data-tone', 'positive')
    expect(screen.getByText('1.2 pts')).toHaveAttribute('data-tone', 'negative')
    expect(screen.getByText('Cost')).toHaveAttribute('data-tone', 'negative')
  })
})

describe('OrgAvatar', () => {
  it('falls back to the monogram when the logo fails, and retries a new src', () => {
    const { container, rerender } = render(
      <OrgAvatar name="Acme Corp" src="https://example.test/a.png" />
    )
    fireEvent.error(container.querySelector('img')!)
    expect(screen.getByText('AC')).toBeInTheDocument()

    rerender(<OrgAvatar name="Acme Corp" src="https://example.test/b.png" />)
    expect(container.querySelector('img')).not.toBeNull()
  })
})
