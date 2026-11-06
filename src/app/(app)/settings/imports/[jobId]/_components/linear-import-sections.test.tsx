// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ mapLinearPerson: vi.fn() }))
vi.mock('@/lib/client', () => ({
  importJobsClient: { mapLinearPerson: mocks.mapLinearPerson },
}))

const { LinearUnmatchedSections } = await import('./linear-unmatched-sections.js')
const { LinearPeopleMapping } = await import('./linear-people-mapping.js')
const { LinearReportPanel } = await import('./linear-report-panel.js')

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('LinearUnmatchedSections', () => {
  it('renders nothing without preview.unmatched', () => {
    const { container } = render(<LinearUnmatchedSections unmatched={null} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('lists unmatched Teams, states and people with row counts, and an empty state', () => {
    render(
      <LinearUnmatchedSections
        unmatched={{
          teams: [{ value: 'ENG', count: 4 }],
          states: [],
          people: [{ value: 'ada@example.com', count: 2 }],
        }}
      />
    )
    expect(screen.getByText('ENG')).toBeInTheDocument()
    expect(screen.getByText('ada@example.com')).toBeInTheDocument()
    expect(screen.getByText('Everything matched')).toBeInTheDocument()
  })
})

const people = [
  { linearId: 'u1', name: 'Ada', email: 'ada@example.com', userId: 'user_1', matchedBy: 'email' as const },
  { linearId: 'u2', name: 'Bob', email: null, userId: null, matchedBy: null },
]
const members = [
  { userId: 'user_1', name: 'Ada L', email: 'ada@example.com' },
  { userId: 'user_2', name: 'Bob B', email: null },
]

describe('LinearPeopleMapping', () => {
  it('shows how each person was matched', () => {
    render(<LinearPeopleMapping jobId="impj_1" people={people} members={members} editable />)
    expect(screen.getByText('Matched by verified email')).toBeInTheDocument()
    expect(screen.getByText('Historical attribution only')).toBeInTheDocument()
  })

  it('maps a person manually and shows the saved result', async () => {
    mocks.mapLinearPerson.mockResolvedValue({
      data: [people[0], { ...people[1], userId: 'user_2', matchedBy: 'manual' }],
      error: null,
    })
    render(<LinearPeopleMapping jobId="impj_1" people={people} members={members} editable />)
    fireEvent.change(screen.getByLabelText('876 member for Bob'), { target: { value: 'user_2' } })
    await waitFor(() => expect(screen.getByText('Matched manually')).toBeInTheDocument())
    expect(mocks.mapLinearPerson).toHaveBeenCalledWith('impj_1', 'u2', 'user_2')
  })

  it('reports an error and keeps the previous mapping', async () => {
    mocks.mapLinearPerson.mockResolvedValue({ data: null, error: { code: 'x', message: 'Not a member.' } })
    render(<LinearPeopleMapping jobId="impj_1" people={people} members={members} editable />)
    fireEvent.change(screen.getByLabelText('876 member for Bob'), { target: { value: 'user_2' } })
    await waitFor(() => expect(screen.getByText('Not a member.')).toBeInTheDocument())
    expect(screen.getByText('Historical attribution only')).toBeInTheDocument()
  })

  it('is read-only after the commit and has an empty state', () => {
    render(
      <LinearPeopleMapping jobId="impj_1" people={people} members={members} editable={false} />
    )
    expect(screen.getByLabelText('876 member for Ada')).toBeDisabled()
    cleanup()
    render(<LinearPeopleMapping jobId="impj_1" people={[]} members={members} editable />)
    expect(screen.getByText('No Linear people were fetched')).toBeInTheDocument()
  })
})

const entity = (over: Record<string, unknown> = {}) => ({
  source: 2, created: 1, updated: 0, skipped: 0, failed: 1, unsupported: 0, conflicts: 0,
  items: [
    { sourceId: 'ENG-1', outcome: 'created' as const },
    { sourceId: 'ENG-2', outcome: 'failed' as const, reason: 'No Team.' },
  ],
  ...over,
})

describe('LinearReportPanel', () => {
  it('explains that the report appears after the commit', () => {
    render(<LinearReportPanel jobId="impj_1" report={null} />)
    expect(screen.getByText('No report yet')).toBeInTheDocument()
  })

  it('shows totals per entity, the failing source ids with reasons, and both downloads', () => {
    const report = {
      generatedAt: 1,
      entities: {
        issues: entity(), relations: entity(), projectTeams: entity(), initiatives: entity(),
        initiativeProjects: entity(), milestones: entity(), comments: entity(), attachments: entity(),
      },
    }
    render(<LinearReportPanel jobId="impj_1" report={report} />)
    expect(screen.getAllByText('Milestones (Goals)').length).toBeGreaterThan(0)
    expect(screen.getAllByText('No Team.')).toHaveLength(8)
    expect(screen.getByText('Download CSV')).toHaveAttribute(
      'href',
      '/api/import-jobs/impj_1/linear/report?format=csv'
    )
    expect(screen.getByText('Download JSON')).toHaveAttribute('download', 'linear-import-impj_1.json')
  })
})
