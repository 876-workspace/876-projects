import type { TimeEntry } from '@876/projects/shared/time/index'
import { render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  listEntries: vi.fn(),
  getTimeClient: vi.fn(),
  listIssues: vi.fn(),
  retrieveProject: vi.fn(),
  loadMembers: vi.fn(),
  notFound: vi.fn(),
}))

vi.mock('@/lib/clients/time', () => ({
  getTimeClient: mocks.getTimeClient,
}))
vi.mock('@/lib/clients/projects', () => ({
  projects: {
    issues: { list: mocks.listIssues },
    projects: { retrieve: mocks.retrieveProject },
  },
}))
vi.mock('@/features/projects/member-labels', () => ({
  loadMemberLabels: mocks.loadMembers,
}))
vi.mock('next/navigation', () => ({
  notFound: mocks.notFound,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}))
vi.mock('@/lib/client/time', () => ({
  timeClient: {
    createEntry: vi.fn(),
    updateEntry: vi.fn(),
    deleteEntry: vi.fn(),
    startTimer: vi.fn(),
    stopTimer: vi.fn(),
    discardTimer: vi.fn(),
    currentTimer: vi.fn(),
  },
}))

const { ProjectTimeData } = await import('./project-time-data.js')

function entry(overrides: Partial<TimeEntry> = {}): TimeEntry {
  return {
    object: 'time-entry',
    id: 'tte_1',
    organizationId: 'org_1',
    workerId: 'usr_1',
    workDate: '2024-01-15',
    startedAt: 1704273300,
    endedAt: 1704278700,
    durationMinutes: 90,
    source: 'manual',
    note: null,
    contextService: 'projects',
    contextResource: 'project',
    contextId: 'prj_1',
    parentContextResource: 'project',
    parentContextId: 'prj_1',
    approvalStatus: 'draft',
    timesheetId: null,
    createdBy: 'usr_1',
    createdAt: 1704273300,
    updatedAt: 1704273300,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.listEntries.mockResolvedValue({
    data: { data: [entry()], has_more: false },
    error: null,
  })
  mocks.getTimeClient.mockResolvedValue({
    entries: { list: mocks.listEntries },
  })
  mocks.listIssues.mockResolvedValue({ data: { data: [] }, error: null })
  mocks.retrieveProject.mockResolvedValue({
    data: { id: 'prj_1', name: 'Website rebuild' },
    error: null,
  })
  mocks.loadMembers.mockResolvedValue({
    labels: { usr_1: 'Ada Lovelace' },
    error: null,
  })
})

describe('ProjectTimeData', () => {
  it('reads the Time entries parented to this project', async () => {
    render(
      await ProjectTimeData({
        orgId: 'org_1',
        userId: 'usr_1',
        projectId: 'prj_1',
        canEdit: true,
      })
    )

    expect(mocks.listEntries).toHaveBeenCalledWith('org_1', {
      contextService: 'projects',
      parentContextId: 'prj_1',
    })
    expect(
      within(screen.getByRole('table')).getByText('Website rebuild')
    ).toBeInTheDocument()
  })

  it('names the work item each entry points at', async () => {
    mocks.listEntries.mockResolvedValue({
      data: {
        data: [entry({ contextResource: 'work-item', contextId: 'iss_1' })],
        has_more: false,
      },
      error: null,
    })
    mocks.listIssues.mockResolvedValue({
      data: { data: [{ id: 'iss_1', title: 'Ship the header' }] },
      error: null,
    })

    render(
      await ProjectTimeData({
        orgId: 'org_1',
        userId: 'usr_1',
        projectId: 'prj_1',
        canEdit: true,
      })
    )

    expect(
      within(screen.getByRole('table')).getByText(/Ship the header/)
    ).toBeInTheDocument()
  })

  it('keeps the panel mounted when the entries could not be read', async () => {
    mocks.listEntries.mockResolvedValue({
      data: null,
      error: {
        code: 'time/invalid-request',
        message: 'The entries could not be loaded.',
      },
    })

    render(
      await ProjectTimeData({
        orgId: 'org_1',
        userId: 'usr_1',
        projectId: 'prj_1',
        canEdit: true,
      })
    )

    expect(
      screen.getByText('Some time data could not be loaded')
    ).toBeInTheDocument()
    expect(
      screen.getByText('No time logged against this project yet.')
    ).toBeInTheDocument()
  })

  it('sends a missing project to the not-found boundary', async () => {
    mocks.retrieveProject.mockResolvedValue({
      data: null,
      error: { code: 'projects/project-not-found', message: 'Gone.' },
    })

    render(
      await ProjectTimeData({
        orgId: 'org_1',
        userId: 'usr_1',
        projectId: 'prj_missing',
        canEdit: true,
      })
    )

    expect(mocks.notFound).toHaveBeenCalled()
  })
})
