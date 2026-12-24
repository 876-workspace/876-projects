// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ mapLinearPerson: vi.fn() }))
vi.mock('@/lib/client', () => ({
  importJobsClient: { mapLinearPerson: mocks.mapLinearPerson },
}))

const { LinearUnmatchedSections } =
  await import('./linear-unmatched-sections.js')
const { LinearPeopleMapping } = await import('./linear-people-mapping.js')
const { LinearReportPanel } = await import('./linear-report-panel.js')

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

const people = [
  {
    linearId: 'u1',
    name: 'Ada',
    email: 'ada@example.com',
    userId: 'user_1',
    matchedBy: 'email' as const,
  },
  { linearId: 'u2', name: 'Bob', email: null, userId: null, matchedBy: null },
]
const members = [
  { userId: 'user_1', name: 'Ada L', email: 'ada@example.com' },
  { userId: 'user_2', name: 'Bob B', email: null },
]

describe('LinearPeopleMapping', () => {
  it('maps a person manually and shows the saved result', async () => {
    mocks.mapLinearPerson.mockResolvedValue({
      data: [
        people[0],
        { ...people[1], userId: 'user_2', matchedBy: 'manual' },
      ],
      error: null,
    })
    render(
      <LinearPeopleMapping
        jobId="impj_1"
        people={people}
        members={members}
        editable
      />
    )
    fireEvent.change(screen.getByLabelText('876 member for Bob'), {
      target: { value: 'user_2' },
    })
    await waitFor(() =>
      expect(screen.getByText('Matched manually')).toBeInTheDocument()
    )
    expect(mocks.mapLinearPerson).toHaveBeenCalledWith('impj_1', 'u2', 'user_2')
  })

  it('reports an error and keeps the previous mapping', async () => {
    mocks.mapLinearPerson.mockResolvedValue({
      data: null,
      error: { code: 'x', message: 'Not a member.' },
    })
    render(
      <LinearPeopleMapping
        jobId="impj_1"
        people={people}
        members={members}
        editable
      />
    )
    fireEvent.change(screen.getByLabelText('876 member for Bob'), {
      target: { value: 'user_2' },
    })
    await waitFor(() =>
      expect(screen.getByText('Not a member.')).toBeInTheDocument()
    )
    expect(screen.getByText('Historical attribution only')).toBeInTheDocument()
  })

  it('is read-only after the commit and has an empty state', () => {
    render(
      <LinearPeopleMapping
        jobId="impj_1"
        people={people}
        members={members}
        editable={false}
      />
    )
    expect(screen.getByLabelText('876 member for Ada')).toBeDisabled()
    cleanup()
    render(
      <LinearPeopleMapping
        jobId="impj_1"
        people={[]}
        members={members}
        editable
      />
    )
    expect(
      screen.getByText('No Linear people were fetched')
    ).toBeInTheDocument()
  })
})
