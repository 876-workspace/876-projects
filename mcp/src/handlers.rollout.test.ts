import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Config } from './config.js'
import {
  config,
  createClient,
  mockGoal,
  textOf,
} from './handlers.test-fixtures.js'
import {
  handleCyclesList,
  handleIssueComment,
  handleIssueCreate,
  handleIssueUpdate,
  handleLabelCreate,
  handleGoalsList,
  handleProjectCreate,
  handleProjectUpdate,
  handleReportHealth,
  handleReportWork,
  handleReportWorkload,
  handleTaskListsList,
  handleTimeEntriesList,
  handleTimeEntryCreate,
  handleTimeSummary,
} from './handlers.js'

const mockTaskList = {
  object: 'task-list' as const,
  id: 'tml_1',
  tenantId: 'tnt_123',
  projectId: 'prj_console',
  goalId: null,
  name: 'Backlog',
  description: null,
  ownerUserId: null,
  startDate: null,
  targetDate: null,
  position: 0,
  archivedAt: null,
  progress: { total: 4, completed: 1 },
  createdAt: 1788400000,
  updatedAt: 1788400000,
}

const mockTimeEntry = {
  object: 'projects.time-entry' as const,
  id: 'tim_1',
  tenantId: 'tnt_123',
  projectId: 'prj_console',
  issueId: null,
  goalId: null,
  taskListId: null,
  userId: 'usr_1',
  startedAt: 1788400000,
  endedAt: 1788403600,
  durationMinutes: 60,
  billable: true,
  note: 'Deep work',
  approvalStatus: 'draft',
  timesheetId: null,
  createdBy: 'usr_1',
  createdAt: 1788400000,
  updatedAt: 1788400000,
}

const mockTimeSummary = {
  object: 'projects.time-summary' as const,
  groupBy: 'project',
  from: 1788400000,
  to: 1789000000,
  groups: [
    {
      key: 'prj_console',
      totalMinutes: 60,
      billableMinutes: 60,
      nonBillableMinutes: 0,
      entryCount: 1,
    },
  ],
  totals: {
    totalMinutes: 60,
    billableMinutes: 60,
    nonBillableMinutes: 0,
    entryCount: 1,
  },
}

type Cells = Record<string, string | number | boolean | null>

/** A run result holding the given rows, as the report endpoint answers. */
function reportResult(key: string, rows: Cells[]) {
  return {
    object: 'report-result' as const,
    report: { key, name: key, generatedAt: 1789000000 },
    context: {
      scope: { type: 'organization' as const },
      timezone: 'UTC',
      period: null,
      filters: null,
      group: [],
      sort: [],
    },
    columns: [],
    rows: rows.map((cells) => ({ cells })),
    totals: [],
    warnings: [],
    totalCount: rows.length,
    hasMore: false,
    nextCursor: null,
  }
}

const PERIOD = { key: 'custom', from: 1788400000, to: 1789000000 }

const readOnlyConfig: Config = { ...config, scopes: ['projects:read'] }

describe('rollout read handlers', () => {
  const { client } = createClient()

  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('goal.list forwards its cursor and publishes the next cursor', async () => {
    const second = { ...mockGoal, id: 'ms_v2', key: 'v2', name: 'Version 2' }
    const spy = vi.spyOn(client.goals, 'listAll').mockResolvedValue({
      data: {
        object: 'list',
        data: [mockGoal, second],
        has_more: true,
        total_count: 3,
        next_cursor: mockGoal.id,
        url: '/m',
      },
      error: null,
    })
    const result = await handleGoalsList(client, config, {
      projectId: 'prj_console',
      after: 'ms_goal_previous',
      limit: 2,
    })
    expect(spy).toHaveBeenCalledWith('org_test_123', {
      projectId: 'prj_console',
      limit: 2,
      after: 'ms_goal_previous',
    })
    expect(result.structuredContent).toMatchObject({ nextCursor: second.id })
    expect(textOf(result)).toContain('More: call again with cursor "ms_v2".')

    spy.mockResolvedValueOnce({
      data: {
        object: 'list',
        data: [second],
        has_more: false,
        total_count: 3,
        url: '/m',
      },
      error: null,
    })
    const page = await handleGoalsList(client, config, {
      projectId: 'prj_console',
      after: mockGoal.id,
    })
    expect(spy).toHaveBeenLastCalledWith('org_test_123', {
      projectId: 'prj_console',
      after: mockGoal.id,
    })
    expect(page.structuredContent).toMatchObject({ nextCursor: null })
  })

  it('goal.list falls back to organization listing without a project', async () => {
    const spy = vi.spyOn(client.goals, 'listAll').mockResolvedValue({
      data: {
        object: 'list',
        data: [mockGoal],
        has_more: false,
        total_count: 1,
        url: '/m',
      },
      error: null,
    })
    const result = await handleGoalsList(client, config, {})
    expect(spy).toHaveBeenCalledWith('org_test_123', {})
    expect(textOf(result)).toContain('1 goal')
  })

  it('goal.list rejects an unknown status', async () => {
    const spy = vi.spyOn(client.goals, 'listAll')
    const result = await handleGoalsList(client, config, {
      status: 'bogus',
    })
    expect(spy).not.toHaveBeenCalled()
    expect(result.isError).toBe(true)
  })

  it('task_list.list requires a project and forwards archive flags', async () => {
    const spy = vi.spyOn(client.taskLists, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [mockTaskList],
        has_more: false,
        total_count: 1,
        url: '/t',
      },
      error: null,
    })
    const result = await handleTaskListsList(client, config, {
      projectId: 'prj_console',
    })
    expect(spy).toHaveBeenCalledWith('org_test_123', 'prj_console', {})
    expect(textOf(result)).toContain('Backlog')

    const rejected = await handleTaskListsList(client, config, {})
    expect(rejected.isError).toBe(true)
    expect(textOf(rejected)).toContain('validation/invalid-arguments')
  })

  it('time_entry.list forwards filters and converts ISO windows', async () => {
    const spy = vi.spyOn(client.timeEntries, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [mockTimeEntry],
        has_more: false,
        total_count: 1,
        url: '/te',
      },
      error: null,
    })
    const result = await handleTimeEntriesList(client, config, {
      projectId: 'prj_console',
      from: '2026-09-01T00:00:00.000Z',
      to: 1789000000,
      billable: true,
    })
    expect(spy).toHaveBeenCalledWith('org_test_123', {
      projectId: 'prj_console',
      from: Math.floor(Date.parse('2026-09-01T00:00:00.000Z') / 1000),
      to: 1789000000,
      billable: true,
    })
    expect(textOf(result)).toContain('tim_1')
  })

  it('time_summary requires groupBy and window', async () => {
    const spy = vi
      .spyOn(client.timeEntries, 'summary')
      .mockResolvedValue({ data: mockTimeSummary, error: null })
    const result = await handleTimeSummary(client, config, {
      groupBy: 'project',
      from: 1788400000,
      to: 1789000000,
    })
    expect(spy).toHaveBeenCalledWith('org_test_123', {
      groupBy: 'project',
      from: 1788400000,
      to: 1789000000,
    })
    expect(textOf(result)).toContain('Time summary by project')

    const rejected = await handleTimeSummary(client, config, {
      groupBy: 'project',
    })
    expect(spy).toHaveBeenCalledTimes(1)
    expect(rejected.isError).toBe(true)
  })

  const answerRun = (key: string, rows: Cells[]) =>
    vi
      .spyOn(client.reports, 'runAll')
      .mockResolvedValue({ data: reportResult(key, rows), error: null })

  it('report.get_work forwards the window and project', async () => {
    const spy = answerRun('issue-summary', [
      { status: 'todo', type: 'task', assignee: 'usr_1', issues: 2 },
    ])
    vi.spyOn(client.metrics, 'query').mockResolvedValue({
      data: {
        object: 'list',
        data: [
          {
            object: 'metric-result',
            status: 'ok',
            key: 'issues-overdue',
            groups: [{ value: '1' }],
          },
        ],
      },
      error: null,
    } as never)
    const result = await handleReportWork(client, config, {
      from: 1788400000,
      to: 1789000000,
      projectId: 'prj_console',
    })
    expect(spy).toHaveBeenCalledWith('org_test_123', {
      key: 'issue-summary',
      scope: { type: 'project', id: 'prj_console' },
      period: PERIOD,
      group: ['status', 'type', 'assignee'],
    })
    expect(textOf(result)).toContain('Work report')
  })

  it('report.get_workload shows planned minutes as unavailable', async () => {
    const spy = answerRun('workload', [
      {
        user: 'usr_1',
        'user-label': 'usr_1',
        'planned-minutes': null,
        'logged-minutes': 60,
      },
    ])
    const result = await handleReportWorkload(client, config, {
      from: 1788400000,
      to: 1789000000,
    })
    expect(spy).toHaveBeenCalledWith('org_test_123', {
      key: 'workload',
      scope: { type: 'organization' },
      period: PERIOD,
    })
    expect(textOf(result)).toContain('planned:unavailable')
  })

  it('time_entry.create falls back to the default user and forwards the entry', async () => {
    const spy = vi
      .spyOn(client.timeEntries, 'create')
      .mockResolvedValue({ data: mockTimeEntry, error: null })
    const withUser: Config = { ...config, defaultUserId: 'usr_1' }
    const result = await handleTimeEntryCreate(client, withUser, {
      projectId: 'prj_console',
      startedAt: 1788400000,
      endedAt: 1788403600,
      note: 'Deep work',
    })
    expect(spy).toHaveBeenCalledWith('org_test_123', {
      userId: 'usr_1',
      projectId: 'prj_console',
      startedAt: 1788400000,
      endedAt: 1788403600,
      note: 'Deep work',
      createdBy: 'usr_1',
    })
    expect(textOf(result)).toContain('tim_1')
  })

  it('time_entry.create requires a user when no default is configured', async () => {
    const spy = vi.spyOn(client.timeEntries, 'create')
    const result = await handleTimeEntryCreate(client, config, {
      projectId: 'prj_console',
      startedAt: 1788400000,
      endedAt: 1788403600,
    })
    expect(spy).not.toHaveBeenCalled()
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('projects/time-entry-user-required')
  })

  it('write tools deny calls without the projects:write scope', async () => {
    const createSpy = vi.spyOn(client.timeEntries, 'create')
    const denied = await handleTimeEntryCreate(client, readOnlyConfig, {
      projectId: 'prj_console',
      userId: 'usr_1',
      startedAt: 1788400000,
      endedAt: 1788403600,
    })
    expect(createSpy).not.toHaveBeenCalled()
    expect(denied.isError).toBe(true)
    expect(textOf(denied)).toContain('auth/insufficient-scope')
    expect(textOf(denied)).toContain('projects:write')
  })

  it('issue create/update/comment deny calls without the write scope', async () => {
    const createSpy = vi.spyOn(client.issues, 'create')
    const updateSpy = vi.spyOn(client.issues, 'update')
    const commentSpy = vi.spyOn(client.comments, 'create')

    const created = await handleIssueCreate(client, readOnlyConfig, {
      title: 'Nope',
    })
    const updated = await handleIssueUpdate(client, readOnlyConfig, {
      issue: 'iss_123',
      title: 'Nope',
    })
    const commented = await handleIssueComment(
      client,
      { ...readOnlyConfig, defaultUserId: 'usr_1' },
      { issue: 'CONSOLE-12', body: 'Nope' }
    )

    expect(createSpy).not.toHaveBeenCalled()
    expect(updateSpy).not.toHaveBeenCalled()
    expect(commentSpy).not.toHaveBeenCalled()
    expect(created.isError).toBe(true)
    expect(updated.isError).toBe(true)
    expect(commented.isError).toBe(true)
    expect(textOf(created)).toContain('projects:write')
  })

  it('project and label writes deny calls without the write scope', async () => {
    const projectCreateSpy = vi.spyOn(client.projects, 'create')
    const projectUpdateSpy = vi.spyOn(client.projects, 'update')
    const labelCreateSpy = vi.spyOn(client.labels, 'create')

    const created = await handleProjectCreate(client, readOnlyConfig, {
      name: 'Nope',
    })
    const updated = await handleProjectUpdate(client, readOnlyConfig, {
      project: 'prj_console',
      name: 'Nope',
    })
    const labeled = await handleLabelCreate(client, readOnlyConfig, {
      name: 'Nope',
    })

    expect(projectCreateSpy).not.toHaveBeenCalled()
    expect(projectUpdateSpy).not.toHaveBeenCalled()
    expect(labelCreateSpy).not.toHaveBeenCalled()
    expect(created.isError).toBe(true)
    expect(updated.isError).toBe(true)
    expect(labeled.isError).toBe(true)
  })

  it('propagates API errors from rollout reads with the API code', async () => {
    vi.spyOn(client.cycles, 'list').mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/tenant-not-found', message: 'Missing.' },
    })
    vi.spyOn(client.timeEntries, 'list').mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/tenant-not-found', message: 'Missing.' },
    })
    vi.spyOn(client.reports, 'runAll').mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/tenant-not-found', message: 'Missing.' },
    })

    const cycles = await handleCyclesList(client, config, {})
    const entries = await handleTimeEntriesList(client, config, {})
    const health = await handleReportHealth(client, config, {})

    expect(cycles.isError).toBe(true)
    expect(textOf(cycles)).toContain('projects/tenant-not-found')
    expect(entries.isError).toBe(true)
    expect(textOf(entries)).toContain('projects/tenant-not-found')
    expect(health.isError).toBe(true)
    expect(textOf(health)).toContain('projects/tenant-not-found')
  })
})
