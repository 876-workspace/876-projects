/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createRelation: vi.fn(),
  removeRelation: vi.fn(),
  createDependency: vi.fn(),
  updateDependency: vi.fn(),
  removeDependency: vi.fn(),
  suggestSchedule: vi.fn(),
  updateIssue: vi.fn(),
  searchIssues: vi.fn(),
  refresh: vi.fn(),
}))

vi.mock('@/lib/client/issue-links', () => ({
  issueLinksClient: {
    relations: { create: mocks.createRelation, delete: mocks.removeRelation },
    dependencies: {
      create: mocks.createDependency,
      update: mocks.updateDependency,
      delete: mocks.removeDependency,
      suggestSchedule: mocks.suggestSchedule,
    },
  },
}))
vi.mock('@/lib/client', () => ({
  issuesClient: { update: mocks.updateIssue, search: mocks.searchIssues },
}))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}))

import { IssueLinksPanel, formatLag } from './issue-links-panel.js'
import { IssuePlannedSchedulePanel } from './issue-planned-schedule-panel.js'
import type {
  DependencyLink,
  RelationLink,
  WorkItemOption,
} from '@/types/issues'

const release: WorkItemOption = {
  id: 'iss_1',
  identifier: 'CONSOLE-1',
  title: 'Ship the release',
  stateCategory: 'completed',
  stateName: 'Done',
  projectKey: 'CONSOLE',
}
const migration: WorkItemOption = {
  id: 'iss_3',
  identifier: 'CONSOLE-3',
  title: 'Write the migration',
  stateCategory: 'in-progress',
  stateName: 'In progress',
  projectKey: 'CONSOLE',
}
const unrelated: WorkItemOption = {
  id: 'iss_9',
  identifier: 'OTHER-9',
  title: 'Unrelated work',
  stateCategory: 'todo',
  stateName: 'Todo',
  projectKey: 'OTHER',
}
const relations: RelationLink[] = [
  {
    id: 'isr_1',
    type: 'relates-to',
    directed: false,
    direction: 'outgoing',
    item: release,
  },
]
const dependencies: DependencyLink[] = [
  {
    id: 'isd_1',
    role: 'predecessor',
    type: 'finish-to-start',
    lagMinutes: 1440,
    item: migration,
  },
  {
    id: 'isd_2',
    role: 'successor',
    type: 'start-to-start',
    lagMinutes: -60,
    item: release,
  },
]

function searchPage(results: WorkItemOption[]) {
  return {
    data: { results, hasMore: false, nextCursor: null },
    error: null,
  }
}

function timestamp(date: string) {
  return Math.floor(Date.parse(`${date}T00:00:00Z`) / 1000)
}

function renderLinks(
  overrides: Partial<Parameters<typeof IssueLinksPanel>[0]> = {}
) {
  return render(
    <IssueLinksPanel
      issueRef="CONSOLE-2"
      issueId="iss_2"
      projectId="prj_1"
      relations={relations}
      dependencies={dependencies}
      issueStateCategory="todo"
      {...overrides}
    />
  )
}

function renderSchedule(
  overrides: Partial<Parameters<typeof IssuePlannedSchedulePanel>[0]> = {}
) {
  return render(
    <IssuePlannedSchedulePanel
      issueRef="CONSOLE-2"
      canEdit
      plannedStartDate={null}
      plannedFinishDate={null}
      plannedDurationMinutes={null}
      percentComplete={null}
      {...overrides}
    />
  )
}

async function openAndSearch(
  label: string,
  query: string,
  result: WorkItemOption
) {
  const sectionName =
    label === 'relationships' ? /Relationships.*None/ : /Dependencies.*None/
  const section = screen.getByRole('button', { name: sectionName })
  if (section.getAttribute('aria-expanded') !== 'true') fireEvent.click(section)
  const addLabel =
    label === 'relationships' ? '＋ Add relationship' : '＋ Add dependency'
  fireEvent.click(screen.getByRole('button', { name: addLabel }))
  mocks.searchIssues.mockResolvedValue(searchPage([result]))
  fireEvent.change(
    screen.getByRole('combobox', { name: 'Search work items' }),
    { target: { value: query } }
  )
  return screen.findByRole('option', {
    name: new RegExp(`${result.identifier}.*${result.title}`),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.createRelation.mockResolvedValue({ data: null, error: null })
  mocks.removeRelation.mockResolvedValue({ data: null, error: null })
  mocks.createDependency.mockResolvedValue({ data: null, error: null })
  mocks.updateDependency.mockResolvedValue({ data: null, error: null })
  mocks.removeDependency.mockResolvedValue({ data: null, error: null })
  mocks.updateIssue.mockResolvedValue({ data: null, error: null })
  mocks.suggestSchedule.mockResolvedValue({ data: null, error: null })
  mocks.searchIssues.mockResolvedValue(searchPage([]))
})

describe('formatLag', () => {
  it.each([
    [0, ''],
    [1440, '+1d'],
    [120, '+2h'],
    [90, '+90m'],
    [-60, '−1h'],
    [-2880, '−2d'],
  ])('formats %i minutes as %s', (minutes, expected) => {
    expect(formatLag(minutes)).toBe(expected)
  })
})

describe('IssueLinksPanel', () => {
  it('renders independent relationship and dependency accordions with their summaries', () => {
    renderLinks()
    expect(
      screen.getByRole('button', { name: /Relationships.*1/ })
    ).toHaveAttribute('aria-expanded', 'true')
    expect(
      screen.getByRole('button', { name: /Dependencies.*Waiting on 1/ })
    ).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Blocked by')).toBeInTheDocument()
    expect(screen.getByText('Blocks')).toBeInTheDocument()
    expect(screen.getByText('FS +1d')).toBeInTheDocument()
    expect(screen.getByText('SS −1h')).toBeInTheDocument()
  })

  it('labels incoming blocks and duplicates links with their inverse relation', () => {
    renderLinks({
      relations: [
        {
          id: 'isr_1',
          type: 'blocks',
          directed: false,
          direction: 'incoming',
          item: migration,
        },
        {
          id: 'isr_2',
          type: 'duplicates',
          directed: false,
          direction: 'incoming',
          item: release,
        },
      ],
    })
    expect(
      screen.getByRole('heading', { name: 'Blocked by' })
    ).toBeInTheDocument()
    expect(screen.getByText('Related duplicate')).toBeInTheDocument()
  })

  it('labels directed duplicates from both sides', () => {
    renderLinks({
      relations: [
        {
          id: 'isr_1',
          type: 'duplicates',
          directed: true,
          direction: 'outgoing',
          item: migration,
        },
        {
          id: 'isr_2',
          type: 'duplicates',
          directed: true,
          direction: 'incoming',
          item: release,
        },
      ],
    })
    expect(screen.getByText('Duplicate of')).toBeInTheDocument()
    expect(screen.getByText('Duplicated by')).toBeInTheDocument()
  })

  it('adds a relationship immediately after choosing a search result', async () => {
    renderLinks({ relations: [] })
    await openAndSearch('relationships', 'unrelated', unrelated)
    fireEvent.click(
      screen.getByRole('option', { name: /OTHER-9.*Unrelated work/ })
    )
    await waitFor(() =>
      expect(mocks.createRelation).toHaveBeenCalledWith('CONSOLE-2', {
        targetIssueId: 'iss_9',
        type: 'relates-to',
      })
    )
  })

  it('swaps endpoints when adding an incoming blocker', async () => {
    renderLinks({ relations: [] })
    const relationships = screen.getByRole('button', {
      name: /Relationships.*None/,
    })
    fireEvent.click(relationships)
    fireEvent.click(screen.getByRole('button', { name: '＋ Add relationship' }))
    fireEvent.change(screen.getByLabelText('Relationship type'), {
      target: { value: 'blocked-by' },
    })
    mocks.searchIssues.mockResolvedValue(searchPage([unrelated]))
    fireEvent.change(
      screen.getByRole('combobox', { name: 'Search work items' }),
      { target: { value: 'unrelated' } }
    )
    fireEvent.click(
      await screen.findByRole('option', { name: /OTHER-9.*Unrelated work/ })
    )
    await waitFor(() =>
      expect(mocks.createRelation).toHaveBeenCalledWith('OTHER-9', {
        targetIssueId: 'iss_2',
        type: 'blocks',
      })
    )
  })

  it('creates a dependency with the default finish-to-start type and zero lag', async () => {
    renderLinks({ dependencies: [] })
    await openAndSearch('dependencies', 'unrelated', unrelated)
    fireEvent.click(
      screen.getByRole('option', { name: /OTHER-9.*Unrelated work/ })
    )
    await waitFor(() =>
      expect(mocks.createDependency).toHaveBeenCalledWith('CONSOLE-2', {
        predecessorIssueId: 'iss_9',
        successorIssueId: 'iss_2',
        type: 'finish-to-start',
        lagMinutes: 0,
      })
    )
  })

  it('hides add and remove actions for a read-only user', () => {
    renderLinks({ canEdit: false })
    expect(
      screen.queryByRole('button', { name: '＋ Add relationship' })
    ).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: /Remove relationship/ })
    ).not.toBeInTheDocument()
  })
})

describe('IssuePlannedSchedulePanel', () => {
  it('opens edit controls only on demand and saves a changed schedule', async () => {
    renderSchedule()
    expect(
      screen.getByRole('button', { name: /Schedule.*Not scheduled/ })
    ).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(
      screen.getByRole('button', { name: /Schedule.*Not scheduled/ })
    )
    fireEvent.click(screen.getByRole('button', { name: 'Edit schedule' }))
    fireEvent.change(screen.getByLabelText('Start'), {
      target: { value: '2026-09-20' },
    })
    expect(
      screen.getByRole('button', { name: 'Save schedule' })
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Save schedule' }))
    await waitFor(() =>
      expect(mocks.updateIssue).toHaveBeenCalledWith('CONSOLE-2', {
        plannedStartDate: timestamp('2026-09-20'),
        plannedFinishDate: null,
        plannedDurationMinutes: null,
      })
    )
  })

  it('saves explicit zero progress and can clear it', async () => {
    renderSchedule({ percentComplete: 30 })
    fireEvent.click(screen.getByRole('button', { name: /Schedule/ }))
    expect(screen.getByText('30%')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Edit schedule' }))
    fireEvent.change(screen.getByLabelText('Percent complete'), {
      target: { value: '0' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save schedule' }))
    await waitFor(() =>
      expect(mocks.updateIssue).toHaveBeenCalledWith('CONSOLE-2', {
        percentComplete: 0,
      })
    )
    fireEvent.change(screen.getByLabelText('Percent complete'), {
      target: { value: '' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Save schedule' }))
    await waitFor(() =>
      expect(mocks.updateIssue).toHaveBeenLastCalledWith('CONSOLE-2', {
        percentComplete: null,
      })
    )
  })

  it('hides edit controls when the user cannot edit', () => {
    renderSchedule({
      canEdit: false,
      plannedStartDate: timestamp('2026-09-20'),
    })
    fireEvent.click(screen.getByRole('button', { name: /Schedule/ }))
    expect(
      screen.queryByRole('button', { name: 'Edit schedule' })
    ).not.toBeInTheDocument()
  })
})
