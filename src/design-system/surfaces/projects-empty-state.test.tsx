/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { ProjectsEmptyState } from './projects-empty-state.js'

afterEach(cleanup)

describe('ProjectsEmptyState', () => {
  it('names the situation with its explanation and action', () => {
    render(
      <ProjectsEmptyState
        title="No runs in flight"
        description="Start one to see live progress here."
        action={<a href="/delivery">Start a run</a>}
      />
    )

    expect(screen.getByText('No runs in flight')).toBeInTheDocument()
    expect(
      screen.getByText('Start one to see live progress here.')
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Start a run' })).toHaveAttribute(
      'href',
      '/delivery'
    )
  })
})
