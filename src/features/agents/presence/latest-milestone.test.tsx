/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import type { RunMilestone } from '@876/projects/contracts'

import { LatestMilestone } from './latest-milestone'

afterEach(cleanup)

const milestone = (
  kind: RunMilestone['kind'],
  at: number,
  type: RunMilestone['source']['type'] = 'development-link'
): RunMilestone => ({
  kind,
  at,
  source: { type, id: kind, url: `https://example.com/${kind}` },
})

it('names the newest result, and never a launch or a report', () => {
  render(
    <LatestMilestone
      milestones={[
        milestone('pr-opened', 20),
        milestone('plan-posted', 10),
        milestone('report-filed', 30, 'execution-report'),
        milestone('worker-launched', 40, 'execution'),
      ]}
    />
  )
  expect(screen.getByRole('link')).toHaveTextContent('PR opened')
  expect(screen.getByRole('link')).toHaveAttribute(
    'href',
    'https://example.com/pr-opened'
  )
})

it('links a result of a task to the task on its Run', () => {
  render(
    <LatestMilestone
      runId="run_1"
      milestones={[milestone('plan-posted', 10, 'run-task')]}
    />
  )
  expect(screen.getByRole('link')).toHaveAttribute(
    'href',
    '/runs/run_1?section=tasks#task-plan-posted'
  )
})
