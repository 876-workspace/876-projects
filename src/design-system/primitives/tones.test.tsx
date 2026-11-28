// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { CHART_TONES, TONES, chartTone, resolveTone } from './tone.js'
import { IconTile } from './icon-tile.js'
import { DeltaPill } from './delta-pill.js'
import { StatusChip } from '../data/status-dot.js'
import { Callout } from '../surfaces/callout.js'
import { parseTableDensity } from '../data/table-density.js'

afterEach(cleanup)

describe('tone helpers', () => {
  it('defines the seven apps theme tones with no orange', () => {
    expect(TONES).toEqual([
      'blue',
      'violet',
      'pink',
      'green',
      'amber',
      'teal',
      'slate',
    ])
    expect(CHART_TONES).not.toContain('orange')
  })

  it('resolves semantic aliases onto tones', () => {
    expect(resolveTone('positive')).toBe('green')
    expect(resolveTone('negative')).toBe('pink')
    expect(resolveTone('warning')).toBe('amber')
    expect(resolveTone('info')).toBe('blue')
    expect(resolveTone('neutral')).toBe('slate')
    expect(resolveTone('violet')).toBe('violet')
  })

  it('cycles categorical chart tones deterministically', () => {
    expect(chartTone(0)).toBe('blue')
    expect(chartTone(1)).toBe('violet')
    expect(chartTone(CHART_TONES.length)).toBe('blue')
  })
})

describe('apps theme primitives', () => {
  it('renders IconTile in soft and solid variants with tone attributes', () => {
    const { rerender } = render(
      <IconTile tone="blue" data-testid="tile">
        <span>A</span>
      </IconTile>
    )
    const tile = screen.getByTestId('tile')
    expect(tile).toHaveAttribute('data-tone', 'blue')
    expect(tile).toHaveAttribute('data-variant', 'soft')
    expect(tile).toHaveClass('bg-(--tone-soft)', 'text-(--tone-fg)')

    rerender(
      <IconTile tone="violet" variant="solid" size="lg" data-testid="tile">
        <span>B</span>
      </IconTile>
    )
    expect(tile).toHaveAttribute('data-tone', 'violet')
    expect(tile).toHaveAttribute('data-variant', 'solid')
    expect(tile).toHaveClass('bg-(--tone)', 'text-on-tone')
  })

  it('renders DeltaPill tinted by direction and custom tone', () => {
    const { rerender } = render(<DeltaPill direction="up">+12%</DeltaPill>)
    expect(screen.getByText('+12%')).toHaveAttribute('data-tone', 'positive')

    rerender(<DeltaPill direction="down">-4%</DeltaPill>)
    expect(screen.getByText('-4%')).toHaveAttribute('data-tone', 'negative')

    rerender(
      <DeltaPill direction="down" tone="good">
        -4% cost
      </DeltaPill>
    )
    expect(screen.getByText('-4% cost')).toHaveAttribute(
      'data-tone',
      'positive'
    )
  })

  it('renders StatusChip with tinted pill/dot/outline variants and hideNormalOnPhone', () => {
    const { rerender } = render(
      <StatusChip tone="positive" hideNormalOnPhone>
        Active
      </StatusChip>
    )
    const chip = screen.getByText('Active').closest('.projects-status-pill')
    expect(chip).toHaveAttribute('data-tone', 'positive')
    expect(chip).toHaveAttribute('data-variant', 'pill')
    expect(chip).toHaveClass('projects-status-pill', 'max-sm:hidden')

    rerender(
      <StatusChip tone="warning" variant="dot" hideNormalOnPhone>
        Paused
      </StatusChip>
    )
    const warningChip = screen
      .getByText('Paused')
      .closest('.projects-status-pill')
    expect(warningChip).toHaveAttribute('data-variant', 'dot')
    expect(warningChip).not.toHaveClass('max-sm:hidden')
  })

  it('renders Callout with amber default and semantic tones', () => {
    const { container, rerender } = render(
      <Callout label="Heads up">Details here.</Callout>
    )
    const callout = container.querySelector('[data-slot="callout"]')
    expect(callout).toHaveAttribute('data-tone', 'amber')
    expect(callout).toHaveAttribute('data-variant', 'soft')
    expect(screen.getByText('Heads up')).toBeInTheDocument()
    expect(screen.getByText('Details here.')).toBeInTheDocument()

    rerender(
      <Callout label="Warning" tone="negative" variant="white">
        Something failed.
      </Callout>
    )
    expect(callout).toHaveAttribute('data-tone', 'negative')
    expect(callout).toHaveAttribute('data-variant', 'white')
  })

  it('parses table density values safely', () => {
    expect(parseTableDensity('compact')).toBe('compact')
    expect(parseTableDensity('comfortable')).toBe('comfortable')
    expect(parseTableDensity('unknown')).toBe('comfortable')
    expect(parseTableDensity(null)).toBe('comfortable')
  })
})
