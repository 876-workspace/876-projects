/** @vitest-environment jsdom */

import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { TeamCyclesView } from './team-cycles-view'

describe('TeamCyclesView', () => {
  it('shows empty and error states', () => {
    const { unmount } = render(
      <TeamCyclesView teamId="t1" enabled={false} cycles={[]} issues={[]} />
    )
    expect(screen.getByRole('status')).toHaveTextContent('not enabled')
    unmount()
    render(
      <TeamCyclesView
        teamId="t1"
        enabled
        cycles={[]}
        issues={[]}
        loadError="Nope"
      />
    )
    expect(screen.getByText('Nope')).toBeTruthy()
  })
})
