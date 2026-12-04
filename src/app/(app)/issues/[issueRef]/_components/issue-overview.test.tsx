/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { Issue } from '@876/projects/contracts'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

import { IssueOverview } from './issue-overview.js'

const container = {
  id: 'iss_1',
  identifier: 'PROJ-1',
  title: 'Container',
  description: null,
  type: { hierarchyLevel: 2 },
} as unknown as Issue

const child = (id: string, category: string) =>
  ({
    id,
    identifier: id,
    title: id,
    goal: null,
    blocked: false,
    state: { category, name: category },
  }) as unknown as Issue

afterEach(cleanup)

describe('IssueOverview sub-issue progress', () => {
  it('shows progress with a segment per category', () => {
    render(
      <IssueOverview
        issue={container}
        subIssues={[child('PROJ-2', 'completed'), child('PROJ-3', 'started')]}
        canEdit={false}
      />
    )

    expect(
      screen.getByRole('meter', { name: 'Child work completed' })
    ).toHaveAttribute('aria-valuenow', '50')
    expect(screen.getByText('In progress')).toBeInTheDocument()
    expect(screen.getByText('+2 with none')).toBeInTheDocument()
  })

  it('collapses a container with no child work', () => {
    render(<IssueOverview issue={container} canEdit={false} />)

    expect(screen.getByText('No child work yet')).toBeInTheDocument()
    expect(screen.queryByRole('meter')).not.toBeInTheDocument()
  })
})
