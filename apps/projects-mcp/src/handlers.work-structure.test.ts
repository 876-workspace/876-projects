import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  config,
  createClient,
  mockMilestone,
  mockWorkflowState,
  mockWorkItemType,
  textOf,
} from './handlers.test-fixtures'
import {
  handleIssueDependenciesList,
  handleIssueDependencyCreate,
  handleMilestonesList,
  handleWorkflowStatesList,
  handleWorkItemTypesList,
  handleRunTasksCreate,
  handleRunTasksSync,
} from './handlers'

describe('work-structure MCP handlers', () => {
  const { client, fetchMock } = createClient()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.restoreAllMocks()
  })

  it.each([
    'Implement phase 1: authorization foundation',
    'Implement Phase 2: guide cards',
    'Implement phase 3 — native todo mirror',
    'Phase 4: Live activity',
    'Stage 2 - wire native snapshots',
    'Step 3: add server gates',
    'Wave 1: contracts',
    'Pass 1: inspect current behavior',
  ])('rejects %s before any operator write', async (title) => {
    const create = vi.spyOn(client.delivery.tasks, 'createForIssue')
    const sync = vi.spyOn(client.delivery.tasks, 'sync')
    const created = await handleRunTasksCreate(client, config, {
      issue: 'PROJ-728',
      title,
    })
    const synced = await handleRunTasksSync(client, config, {
      run: 'imprun_test',
      source: { harnessKey: 'muse', sessionId: 'hses_test' },
      tasks: [
        {
          externalTaskId: 'valid',
          title: 'Add authorization gates',
          status: 'pending',
        },
        { externalTaskId: 'invalid', title, status: 'pending' },
      ],
    })
    for (const result of [created, synced]) {
      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain('projects/task-structural-wrapper')
    }
    expect(textOf(synced)).toContain('Task 2 title')
    expect(create).not.toHaveBeenCalled()
    expect(sync).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it.each(['activeForm', 'content'])(
    'validates %s before creating Tasks',
    async (field) => {
      const create = vi.spyOn(client.delivery.tasks, 'createForIssue')
      const result = await handleRunTasksCreate(client, config, {
        issue: 'PROJ-728',
        title: 'Add authorization gates',
        [field]: 'Implementing phase 1: authorization',
      })
      expect(result.isError).toBe(true)
      expect(textOf(result)).toContain('projects/task-structural-wrapper')
      expect(create).not.toHaveBeenCalled()
    }
  )

  it('lists active work item types', async () => {
    const listSpy = vi
      .spyOn(client.workItemTypes, 'list')
      .mockResolvedValueOnce({
        data: {
          object: 'list',
          data: [
            mockWorkItemType,
            {
              ...mockWorkItemType,
              id: 'wit_old',
              key: 'legacy',
              name: 'Legacy',
              archivedAt: 1788500000,
            },
          ],
          has_more: false,
          total_count: 2,
          url: '/v1/organizations/org_test_123/work-item-types',
        },
        error: null,
      })

    const result = await handleWorkItemTypesList(client, config, {})
    expect(listSpy).toHaveBeenCalledWith('org_test_123')
    expect(textOf(result)).toContain('task')
    expect(textOf(result)).not.toContain('Legacy')
  })

  it('lists normalized issue dependencies', async () => {
    const listSpy = vi
      .spyOn(client.issueDependencies, 'list')
      .mockResolvedValueOnce({
        data: {
          predecessors: [
            {
              object: 'issue-dependency',
              id: 'idep_1',
              tenantId: 'tnt_123',
              predecessorIssueId: 'iss_1',
              successorIssueId: 'iss_2',
              type: 'finish-to-start',
              lagMinutes: 0,
              createdBy: null,
              createdAt: 1788400000,
            },
          ],
          successors: [],
        },
        error: null,
      })

    const result = await handleIssueDependenciesList(client, config, {
      issue: 'PROJ-2',
    })

    expect(listSpy).toHaveBeenCalledWith('org_test_123', 'PROJ-2')
    expect(textOf(result)).toContain('Blocked by iss_1')
    expect(result.structuredContent).toMatchObject({
      dependencies: { predecessors: [{ id: 'idep_1' }], successors: [] },
    })
  })

  it('creates normalized dependencies only with write scope', async () => {
    const createSpy = vi
      .spyOn(client.issueDependencies, 'create')
      .mockResolvedValueOnce({
        data: {
          object: 'issue-dependency',
          id: 'idep_2',
          tenantId: 'tnt_123',
          predecessorIssueId: 'PROJ-1',
          successorIssueId: 'PROJ-2',
          type: 'finish-to-start',
          lagMinutes: 0,
          createdBy: null,
          createdAt: 1788400000,
        },
        error: null,
      })

    const result = await handleIssueDependencyCreate(client, config, {
      issue: 'PROJ-2',
      predecessorIssueId: 'PROJ-1',
      successorIssueId: 'PROJ-2',
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', 'PROJ-2', {
      predecessorIssueId: 'PROJ-1',
      successorIssueId: 'PROJ-2',
    })
    expect(textOf(result)).toContain('Created finish-to-start dependency')

    createSpy.mockClear()
    const denied = await handleIssueDependencyCreate(
      client,
      { ...config, scopes: ['projects:read'] },
      {
        issue: 'PROJ-2',
        predecessorIssueId: 'PROJ-1',
        successorIssueId: 'PROJ-2',
      }
    )
    expect(denied.isError).toBe(true)
    expect(createSpy).not.toHaveBeenCalled()
  })

  it('lists active workflow states', async () => {
    const listSpy = vi
      .spyOn(client.workflowStates, 'list')
      .mockResolvedValueOnce({
        data: {
          object: 'list',
          data: [mockWorkflowState],
          has_more: false,
          total_count: 1,
          url: '/v1/organizations/org_test_123/workflow-states',
        },
        error: null,
      })

    const result = await handleWorkflowStatesList(client, config, {})
    expect(listSpy).toHaveBeenCalledWith('org_test_123')
    expect(textOf(result)).toContain('todo')
    expect(textOf(result)).toContain('unstarted')
  })

  it('lists milestones with the requested project and status filters', async () => {
    const listSpy = vi.spyOn(client.milestones, 'list').mockResolvedValueOnce({
      data: {
        object: 'list',
        data: [mockMilestone],
        has_more: false,
        total_count: 1,
        url: '/v1/organizations/org_test_123/milestones',
      },
      error: null,
    })

    const result = await handleMilestonesList(client, config, {
      projectId: 'prj_console',
      status: 'open',
    })
    expect(listSpy).toHaveBeenCalledWith('org_test_123', 'prj_console', {
      status: 'open',
    })
    expect(textOf(result)).toContain('Version 1')
  })

  it('propagates SDK errors from every work-structure list', async () => {
    vi.spyOn(client.workItemTypes, 'list').mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/tenant-not-found', message: 'Missing.' },
    })
    vi.spyOn(client.workflowStates, 'list').mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/tenant-not-found', message: 'Missing.' },
    })
    vi.spyOn(client.milestones, 'list').mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/project-not-found', message: 'Missing.' },
    })

    const workItemTypesResult = await handleWorkItemTypesList(
      client,
      config,
      {}
    )
    const workflowStatesResult = await handleWorkflowStatesList(
      client,
      config,
      {}
    )
    const milestonesResult = await handleMilestonesList(client, config, {
      projectId: 'prj_console',
    })
    expect(workItemTypesResult.isError).toBe(true)
    expect(textOf(workItemTypesResult)).toContain('projects/tenant-not-found')
    expect(workflowStatesResult.isError).toBe(true)
    expect(textOf(workflowStatesResult)).toContain('projects/tenant-not-found')
    expect(milestonesResult.isError).toBe(true)
    expect(textOf(milestonesResult)).toContain('projects/project-not-found')
  })
})
