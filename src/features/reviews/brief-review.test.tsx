/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { Execution, RunTask } from '@876/projects/contracts'
import { BriefAttempts, BriefCorrections } from './brief-review'
import { finding, review } from './fixtures'

afterEach(cleanup)

const exec = (id: string, createdAt: number) =>
  ({ id, status: 'completed', createdAt }) as Execution

describe('BriefAttempts', () => {
  it('shows "not reviewed" for an unreviewed attempt and the verdict otherwise', () => {
    render(
      <BriefAttempts
        executions={[exec('exec_1', 1), exec('exec_2', 2)]}
        reviews={[review({ verdict: 'accepted' })]}
      />
    )
    expect(screen.getByText('Accepted')).toBeVisible()
    expect(screen.getByText('not reviewed')).toBeVisible()
  })

  it('does not claim "not reviewed" when reviews could not load', () => {
    render(<BriefAttempts executions={[exec('exec_1', 1)]} reviews={null} />)
    expect(screen.queryByText('not reviewed')).toBeNull()
    expect(screen.getByText('Review unavailable')).toBeVisible()
  })
})

describe('BriefCorrections', () => {
  it('lists correction tasks with finding labels and status', () => {
    const task = {
      id: 'task_1',
      title: 'Add the test',
      taskClass: 'correction',
      status: 'in_progress',
    } as unknown as RunTask
    render(
      <BriefCorrections
        briefId="brief_1"
        tasks={[task]}
        findings={[
          finding({
            remediations: [
              {
                id: 'frem_1',
                tenantId: 't',
                findingId: 'rfind_1',
                correctionTaskId: 'task_1',
                executionId: null,
                verificationId: null,
                outcome: 'attempted',
                noteMarkdown: null,
                createdAt: 1,
              },
            ],
          }),
        ]}
      />
    )
    expect(screen.getByRole('link', { name: 'Add the test' })).toHaveAttribute(
      'href',
      '/runs/corrections/task_1'
    )
    expect(screen.getByText(/F01/)).toBeVisible()
  })
})
