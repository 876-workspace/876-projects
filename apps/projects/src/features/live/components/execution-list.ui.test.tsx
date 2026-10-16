import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it } from 'vitest'
import { ExecutionList } from './execution-list'
import { liveWork, liveWorkWithAttempts } from '../live-fixtures'
import { workExecutions } from '../execution-liveness'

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

it('keeps previous attempts collapsed until expanded', () => {
  const work = liveWorkWithAttempts()
  const { container } = render(
    <ExecutionList now={1000} executions={workExecutions(work)} />
  )
  expect(screen.getByText('Current')).not.toBeNull()
  expect(
    screen.getByRole('button', { name: 'Show previous attempts (3)' })
  ).not.toBeNull()
  expect(container.querySelectorAll('li')).toHaveLength(2)
  expect(screen.queryByText(/finished /)).toBeNull()

  fireEvent.click(
    screen.getByRole('button', { name: 'Show previous attempts (3)' })
  )
  const rows = container.querySelectorAll('li')
  expect(rows).toHaveLength(5)
  const titles = [...rows]
    .slice(2)
    .map((row) => row.querySelector('span[title]')?.getAttribute('title'))
  expect(titles[0]).toContain('Completed')
  expect(titles[0]).toContain('finished 50 seconds ago')
  expect(titles[1]).toContain('Failed')
  expect(titles[2]).toContain('Canceled')
  expect(screen.queryByText(/exit code/i)).toBeNull()
  expect(screen.queryByText(/exit \d/i)).toBeNull()
})

it('renders one-line previous titles newest first', () => {
  const work = liveWorkWithAttempts()
  const { container } = render(
    <ExecutionList now={1000} executions={workExecutions(work)} />
  )
  fireEvent.click(
    screen.getByRole('button', { name: 'Show previous attempts (3)' })
  )
  const section = container.querySelector(
    'section[aria-label="Previous attempts"]'
  )!
  const titles = [...section.querySelectorAll('li > div > div > span[title]')]
  expect(titles).toHaveLength(3)
  for (const title of titles) expect(title.className).toContain('truncate')
  const text = titles.map((title) => title.getAttribute('title'))
  expect(text[0]).toContain('Completed')
  expect(text[0]).toContain('finished 50 seconds ago')
  expect(text[1]).toContain('Failed')
  expect(text[2]).toContain('Canceled')
})

it('reads statuses from the server display state', () => {
  const base = liveWork().activeExecutions[0]!
  render(
    <ExecutionList
      now={1000}
      executions={[
        {
          ...base,
          id: 'lost',
          displayState: {
            state: 'telemetry-lost',
            reasonCode: 'telemetry-lost',
            evidence: [],
          },
        },
      ]}
    />
  )
  expect(screen.getByText(/Telemetry lost/)).not.toBeNull()
})
