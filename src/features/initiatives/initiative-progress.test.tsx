// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { makeRollup } from './fixtures'
import { InitiativeProgress } from './initiative-progress'

afterEach(cleanup)

describe('InitiativeProgress', () => {
  it('shows No progress data for a null percentage and never 0%', () => {
    render(
      <InitiativeProgress
        rollup={makeRollup({
          percentage: null,
          unknownProgressProjects: 2,
          totalProjects: 2,
        })}
      />
    )
    expect(screen.getByText('No progress data')).toBeInTheDocument()
    expect(screen.queryByText('0%')).toBeNull()
    expect(screen.queryByRole('progressbar')).toBeNull()
    expect(
      screen.getByText(/0 measurable, 2 unknown of 2 Projects/)
    ).toBeInTheDocument()
  })

  it('shows a real 0% as 0% with a progress bar', () => {
    render(
      <InitiativeProgress
        rollup={makeRollup({
          percentage: 0,
          measurableProjects: 1,
          totalProjects: 1,
        })}
      />
    )
    expect(screen.getByText('0%')).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '0'
    )
  })

  it('words the Active Projects health rollup with the worst colour first', () => {
    render(
      <InitiativeProgress
        rollup={makeRollup({
          percentage: 40,
          activeProjectsHealth: {
            onTrack: 2,
            atRisk: 1,
            offTrack: 1,
            noUpdate: 3,
          },
        })}
      />
    )
    expect(
      screen.getByText('1 off track, 1 at risk, 2 on track, 3 no update')
    ).toBeInTheDocument()
    expect(screen.getByText('Off track')).toBeInTheDocument()
  })
})
