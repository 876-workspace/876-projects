/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StageTrack } from './stage-track'

describe('Run stages', () => {
  it('shows a single current stage', () => {
    render(
      <StageTrack history={[{ stage: 'planning', at: '1' }]} terminal={false} />
    )
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(screen.getByText('Planning · live')).toHaveAttribute(
      'aria-current',
      'step'
    )
  })
  it('preserves loops and numbers repeated stages', () => {
    render(
      <StageTrack
        history={[
          { stage: 'implementing', at: '1' },
          { stage: 'verifying', at: '2' },
          { stage: 'implementing', at: '3' },
        ]}
        terminal={false}
      />
    )
    expect(
      screen.getAllByRole('listitem').map((item) => item.textContent)
    ).toEqual(['Implementing', '→Verifying', '→Implementing ×2 · live'])
  })
  it('does not mark the last stage live after the run ends', () => {
    render(<StageTrack history={[{ stage: 'verifying', at: '1' }]} terminal />)
    expect(screen.getByText('Verifying')).not.toHaveAttribute('aria-current')
  })
  it('identifies the current stage without claiming an inactive worker is live', () => {
    render(
      <StageTrack
        history={[{ stage: 'waiting', at: '1' }]}
        terminal={false}
        live={false}
      />
    )
    expect(screen.getByText('Waiting · current')).toHaveAttribute(
      'aria-current',
      'step'
    )
  })
})
