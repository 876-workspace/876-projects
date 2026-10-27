/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { render, screen } from '@testing-library/react'
import { runStepSchema } from '@876/projects/contracts'
import { describe, expect, it } from 'vitest'
import { StageTrack } from './stage-track'

describe('Run phases', () => {
  it('renders persisted phase order and status without inferring earlier completion', () => {
    const step = runStepSchema.parse({
      object: 'projects.run-step',
      id: 'discovery',
      tenantId: 'tenant',
      runId: 'run',
      key: 'discovery',
      title: 'Discover constraints',
      descriptionMarkdown: '',
      status: 'planned',
      position: 0,
      createdAt: 1,
      updatedAt: 1,
    })
    render(
      <StageTrack
        steps={[
          {
            ...step,
            id: 'validate',
            title: 'Validate design',
            position: 1,
            status: 'running',
          },
          step,
        ]}
      />
    )
    const phases = screen.getAllByRole('listitem')
    expect(phases.map((p) => p.textContent)).toEqual([
      'Discover constraintsplanned',
      'Validate designrunning',
    ])
    expect(phases[0]).not.toHaveAttribute('aria-current')
    expect(phases[1]).toHaveAttribute('aria-current', 'step')
    expect(screen.queryByText('Ship')).not.toBeInTheDocument()
  })
  it('omits the rail when no phases exist', () => {
    render(<StageTrack steps={[]} />)
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })
})
