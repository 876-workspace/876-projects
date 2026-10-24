import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  timeList: vi.fn(),
  timeCreate: vi.fn(),
  createTimeOperator: vi.fn(),
}))

vi.mock('@876/time/operator', () => ({
  create876TimeOperatorClient: mocks.createTimeOperator,
}))

import { config, createClient, textOf } from './handlers.test-fixtures'
import {
  handleTimeEntriesList,
  handleTimeEntryCreate,
  handleTimeSummary,
} from './handlers'

const TIME_ENTRY = {
  object: 'time-entry',
  id: 'tte_1',
  organizationId: 'org_test_123',
  workerId: 'usr_1',
  workDate: '2026-09-01',
  startedAt: 1788400000,
  endedAt: 1788403600,
  durationMinutes: 60,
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
  createdAt: 1788403600,
  updatedAt: 1788403600,
}

describe('time tools Time cutover', () => {
  const { client, fetchMock } = createClient()
  const savedUrl = process.env.TIME_API_URL

  beforeEach(() => {
    fetchMock.mockReset()
    vi.clearAllMocks()
    process.env.TIME_API_URL = 'http://localhost:4050'
    mocks.timeList.mockResolvedValue({
      data: { data: [TIME_ENTRY], has_more: false },
      error: null,
    })
    mocks.timeCreate.mockResolvedValue({ data: TIME_ENTRY, error: null })
    mocks.createTimeOperator.mockReturnValue({
      entries: { list: mocks.timeList, create: mocks.timeCreate },
    })
  })

  afterEach(() => {
    if (savedUrl === undefined) delete process.env.TIME_API_URL
    else process.env.TIME_API_URL = savedUrl
  })

  it('lists through Time with the projects context when no billable filter is set', async () => {
    const legacy = vi.spyOn(client.timeEntries, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/x',
      },
      error: null,
    })

    const result = await handleTimeEntriesList(client, config, {
      projectId: 'prj_1',
    })

    expect(mocks.timeList).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({
        contextService: 'projects',
        parentContextId: 'prj_1',
      })
    )
    expect(legacy).not.toHaveBeenCalled()
    expect(textOf(result)).toContain('1 time entr')
  })

  it('maps a work-item list to the work-item context under the project parent', async () => {
    vi.spyOn(client.timeEntries, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/x',
      },
      error: null,
    })

    await handleTimeEntriesList(client, config, {
      projectId: 'prj_1',
      issueId: 'iss_7',
    })

    expect(mocks.timeList).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({
        contextService: 'projects',
        contextResource: 'work-item',
        contextId: 'iss_7',
        parentContextId: 'prj_1',
      })
    )
  })

  it('falls back to legacy when a billable filter needs Projects (Time has no billable)', async () => {
    const legacy = vi.spyOn(client.timeEntries, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/x',
      },
      error: null,
    })

    await handleTimeEntriesList(client, config, {
      projectId: 'prj_1',
      billable: true,
    })

    expect(mocks.timeList).not.toHaveBeenCalled()
    expect(legacy).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({ billable: true })
    )
  })

  it('falls back to legacy when Time is not configured', async () => {
    delete process.env.TIME_API_URL
    const legacy = vi.spyOn(client.timeEntries, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/x',
      },
      error: null,
    })

    await handleTimeEntriesList(client, config, { projectId: 'prj_1' })

    expect(mocks.timeList).not.toHaveBeenCalled()
    expect(legacy).toHaveBeenCalled()
  })

  it('creates through Time with the work-item context for plain fields', async () => {
    const legacy = vi.spyOn(client.timeEntries, 'create').mockResolvedValue({
      data: TIME_ENTRY,
      error: null,
    } as never)

    const result = await handleTimeEntryCreate(client, config, {
      userId: 'usr_1',
      projectId: 'prj_1',
      issueId: 'iss_7',
      startedAt: 1788400000,
      endedAt: 1788403600,
    })

    expect(mocks.timeCreate).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({
        workerId: 'usr_1',
        contextService: 'projects',
        contextResource: 'work-item',
        contextId: 'iss_7',
      })
    )
    expect(legacy).not.toHaveBeenCalled()
    expect(textOf(result)).toContain('tte_1')
  })

  it('falls back to legacy when milestone/task-list/billable/duration need Projects', async () => {
    const legacy = vi.spyOn(client.timeEntries, 'create').mockResolvedValue({
      data: { object: 'projects.time-entry', id: 'tme_1' } as never,
      error: null,
    })

    await handleTimeEntryCreate(client, config, {
      userId: 'usr_1',
      projectId: 'prj_1',
      startedAt: 1788400000,
      endedAt: 1788403600,
      billable: true,
    })

    expect(mocks.timeCreate).not.toHaveBeenCalled()
    expect(legacy).toHaveBeenCalled()
  })

  it('keeps summaries on legacy while Time groupBy shapes differ (gap)', async () => {
    const summary = vi.spyOn(client.timeEntries, 'summary').mockResolvedValue({
      data: {
        object: 'projects.time-summary',
        groupBy: 'project',
        from: 1788400000,
        to: 1788486400,
        groups: [],
        totals: {
          totalMinutes: 60,
          billableMinutes: 60,
          nonBillableMinutes: 0,
          entryCount: 1,
        },
      },
      error: null,
    })

    await handleTimeSummary(client, config, {
      groupBy: 'project',
      from: 1788400000,
      to: 1788486400,
    })

    expect(mocks.createTimeOperator).not.toHaveBeenCalled()
    expect(summary).toHaveBeenCalled()
  })
})
