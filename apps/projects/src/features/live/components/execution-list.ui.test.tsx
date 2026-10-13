import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { ExecutionList } from './execution-list'
import { liveWork } from '../live-fixtures'

afterEach(cleanup)
it('renders real orchestrator and worker rows once with parent depth and detail targets', () => {
  const base = liveWork().activeExecutions[0]!
  const { container } = render(
    <ExecutionList
      now={1000}
      executions={[
        {
          ...base,
          id: 'worker',
          parentExecutionId: 'root',
          role: 'reviewer',
          rawModelIdentifier: 'gpt-6.1-sol',
          modelKey: null,
        },
        { ...base, id: 'root', role: 'orchestrator' },
      ]}
    />
  )
  const rows = container.querySelectorAll('li')
  expect(rows).toHaveLength(2)
  expect([...rows].map((row) => row.dataset.depth)).toEqual(['0', '1'])
  expect(screen.getAllByText('GPT 6.1 Sol')).toHaveLength(1)
  expect(
    screen
      .getByRole('link', { name: 'Open reviewer execution' })
      .getAttribute('href')
  ).toBe('/delivery/executions/worker')
  expect(screen.queryByText(/No signal/)).toBeNull()
})
