import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Badge } from './badge'
import { DeltaPill } from './delta-pill'
import { FilterChip } from './filter-chip'
import { IconTile } from './icon-tile'
import { OrgAvatar } from './org-avatar'
import { CHART_TONES, chartTone, resolveTone } from './tone'

describe('tones', () => {
  it('resolves the semantic aliases to their tones', () => {
    expect(resolveTone('positive')).toBe('green')
    expect(resolveTone('negative')).toBe('pink')
    expect(resolveTone('warning')).toBe('amber')
    expect(resolveTone('info')).toBe('blue')
    expect(resolveTone('neutral')).toBe('slate')
    expect(resolveTone('violet')).toBe('violet')
  })

  it('orders chart series blue, violet, teal, green, amber, pink, slate', () => {
    expect(CHART_TONES).toEqual([
      'blue',
      'violet',
      'teal',
      'green',
      'amber',
      'pink',
      'slate',
    ])
    expect(chartTone(0)).toBe('blue')
    expect(chartTone(7)).toBe('blue')
  })
})

describe('Badge', () => {
  it('is a neutral pill unless given a tone and a form', () => {
    render(
      <>
        <Badge>Draft</Badge>
        <Badge tone="positive">Paid</Badge>
        <Badge tone="amber" variant="dot">
          Expiring
        </Badge>
      </>
    )
    expect(screen.getByText('Draft')).toHaveAttribute('data-tone', 'neutral')
    expect(screen.getByText('Draft')).toHaveAttribute('data-variant', 'pill')
    expect(screen.getByText('Paid')).toHaveAttribute('data-tone', 'positive')
    expect(screen.getByText('Expiring')).toHaveAttribute('data-variant', 'dot')
    expect(screen.getByText('Expiring')).toHaveClass('ds-status')
  })
})

describe('IconTile', () => {
  it('writes its tone and form', () => {
    render(
      <IconTile tone="violet" variant="solid" size="xl" aria-label="Orgs" />
    )
    const tile = screen.getByLabelText('Orgs')
    expect(tile).toHaveAttribute('data-tone', 'violet')
    expect(tile).toHaveAttribute('data-variant', 'solid')
  })
})

describe('FilterChip', () => {
  it('shows a count and marks the active chip', () => {
    render(
      <FilterChip label="Status" count={12} active>
        Active
      </FilterChip>
    )
    const chip = screen.getByRole('button')
    expect(chip).toHaveTextContent('StatusActive12')
    expect(chip).toHaveAttribute('aria-current', 'true')
  })
})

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
