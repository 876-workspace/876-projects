/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { handoff, item } from '@/features/agents/handoffs/handoff-fixture'

const mocks = vi.hoisted(() => ({ list: vi.fn() }))
vi.mock('@/lib/clients/projects', () => ({
  projects: { delivery: { workHandoffs: { list: mocks.list } } },
}))
import { IssueHandoffData } from './issue-handoff-data.js'

const answer = (...handoffs: ReturnType<typeof handoff>[]) =>
  mocks.list.mockResolvedValue({ data: { data: handoffs }, error: null })
const show = async (issueRef = 'APP-1') =>
  render(<>{await IssueHandoffData({ orgId: 'org_1', issueRef })}</>)

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

it('names the cloud agent and its last message', async () => {
  answer(
    handoff({
      items: [
        item(1, { status: 'working', message: 'Running the tests' }),
        item(2, { message: 'Another Issue' }),
      ],
    })
  )
  await show()
  expect(screen.getByText('With Claude Duet')).toBeInTheDocument()
  expect(screen.getByText('Running the tests')).toBeInTheDocument()
  expect(screen.getByText('Working')).toBeInTheDocument()
  expect(screen.queryByText('Another Issue')).toBeNull()
  expect(mocks.list).toHaveBeenCalledWith('org_1', {
    state: 'open',
    limit: 100,
  })
})

it('shows a phase on each of its Issues', async () => {
  answer(
    handoff({
      items: [item(1, { status: 'working', issueKeys: ['APP-1', 'APP-7'] })],
    })
  )
  await show('APP-7')
  expect(screen.getByText('With Claude Duet')).toBeInTheDocument()
})

it.each([
  ['another Issue', 'APP-9', handoff()],
  [
    'a Brief that is finished or released',
    'APP-1',
    handoff({
      items: [
        item(1, { status: 'finished' }),
        item(2, {
          status: 'released',
          issueKey: 'APP-1',
          issueKeys: ['APP-1'],
        }),
      ],
    }),
  ],
])('shows nothing for %s', async (_name, issueRef, value) => {
  answer(value)
  const { container } = await show(issueRef)
  expect(container).toBeEmptyDOMElement()
})

it('says so when handoffs cannot be read', async () => {
  mocks.list.mockResolvedValue({
    data: null,
    error: { code: 'projects/api-unavailable', message: 'Try again shortly.' },
  })
  await show()
  expect(
    screen.getByText('Work outside 876 could not be loaded')
  ).toBeInTheDocument()
})
