/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import type { TrackingHealthResult } from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'
import { RunTrackingHealthPanel } from './run-detail-panels.js'

const attention: TrackingHealthResult = {
  status: 'attention-required',
  requirements: [
    { kind: 'verification', state: 'satisfied' },
    {
      kind: 'documentation',
      state: 'pending',
      reason: 'Documentation pending',
      relatedIds: ['run'],
    },
    { kind: 'development-link', state: 'not-required' },
  ],
  summary: {
    satisfied: 1,
    notRequired: 1,
    pending: 1,
    missing: 0,
    failed: 0,
    unavailable: 0,
  },
}

describe('RunTrackingHealthPanel', () => {
  it('shows tracking follow-up separately from Run status', () => {
    render(<RunTrackingHealthPanel trackingHealth={attention} />)
    expect(screen.getByText('attention required')).toBeInTheDocument()
    expect(screen.getByText('Documentation').closest('li')).toHaveTextContent(
      'DocumentationDocumentation pendingpending'
    )
    expect(screen.getByText('Documentation pending')).toBeInTheDocument()
    expect(screen.getByText('Verification').closest('li')).toHaveTextContent(
      'Verificationsatisfied'
    )
    expect(
      screen.getByText('Development links').closest('li')
    ).toHaveTextContent('Development linksnot-required')
  })

  it('shows unavailable when Projects context cannot be read', () => {
    render(<RunTrackingHealthPanel trackingHealth={null} />)
    expect(screen.getByText('unavailable')).toBeInTheDocument()
    expect(
      screen.getByText('Projects tracking health could not be loaded.')
    ).toBeInTheDocument()
  })

  it('uses modern Step terminology', () => {
    const health: TrackingHealthResult = {
      ...attention,
      requirements: [{ kind: 'steps', state: 'pending' }],
    }
    render(<RunTrackingHealthPanel trackingHealth={health} />)
    expect(screen.getByText('Steps')).toBeInTheDocument()
    expect(screen.queryByText('Implementation Steps')).not.toBeInTheDocument()
  })
})
