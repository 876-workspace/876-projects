import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Config } from './config.js'
import {
  config,
  createClient,
  mockComment,
  mockEvent,
  mockIssue,
  mockLabel,
  mockProject,
  mockTenant,
  mockWorkflowState,
  mockWorkItemType,
  textOf,
} from './handlers.test-fixtures.js'
import {
  handleIssueComment,
  handleIssueBrief,
  handleIssueComments,
  handleIssueCreate,
  handleIssueEvents,
  handleIssueGet,
  handleIssuesList,
  handleIssueUpdate,
  handleLabelCreate,
  handleLabelsList,
  handleGoalGet,
  handleProjectCreate,
  handleProjectGet,
  handleProjectOverviewGet,
  handleProjectsList,
  handleProjectUpdate,
  handleWorkspaceGet,
  resetUngroupedIssueCounter,
} from './handlers.js'

describe('handlers', () => {
  const { client, fetchMock } = createClient()

  beforeEach(() => {
    fetchMock.mockReset()
    vi.restoreAllMocks()
    vi.spyOn(client.projects, 'retrieve').mockResolvedValue({
      data: mockProject,
      error: null,
    })
  })

  it.each([
    { title: 'Production release report' },
    {
      title: 'Release results',
      description: 'What I did: shipped and verified.',
    },
    { title: 'Fix report export' },
  ])(
    'warns without blocking report-like issue creation: $title',
    async (input) => {
      const issue = { ...mockIssue, ...input }
      const create = vi
        .spyOn(client.issues, 'create')
        .mockResolvedValue({ data: issue, error: null })
      const result = await handleIssueCreate(client, config, input)
      expect(result.isError).toBeUndefined()
      expect(create).toHaveBeenCalledWith(config.organizationId, input)
      expect(textOf(result)).toContain('Warning [ISSUE_LOOKS_LIKE_RUN_REPORT]')
      expect(textOf(result)).toContain(
        'execution.report workflow (execution=session id'
      )
      expect(result.structuredContent).toHaveProperty('issue.id', issue.id)
    }
  )

  it('issue.list forwards tenant-configured workflow-state keys', async () => {
    const listSpy = vi.spyOn(client.issues, 'list').mockResolvedValueOnce({
      data: {
        object: 'list',
        data: [mockIssue],
        has_more: false,
        total_count: 1,
        url: '/v1/organizations/org_test_123/issues',
      },
      error: null,
    })

    const result = await handleIssuesList(client, config, {
      project: 'CONSOLE',
      status: 'ready-for-qa',
    })

    expect(listSpy).toHaveBeenCalledWith('org_test_123', {
      project: 'CONSOLE',
      view: 'system:all',
      filter: {
        logic: 'and',
        conditions: [
          { field: 'status', operator: 'has-any', value: ['ready-for-qa'] },
        ],
      },
    })
    expect(result.isError).toBeUndefined()
  })

  it('passes the Goal database ID as a view condition', async () => {
    const issues = { ...mockIssue, goalId: 'goal_1' }
    const list = vi.spyOn(client.issues, 'list').mockResolvedValueOnce({
      data: {
        object: 'list',
        data: [issues],
        has_more: false,
        total_count: 1,
        url: '/issues',
      },
      error: null,
    })
    const result = await handleIssuesList(client, config, { goal: 'goal_1' })
    expect(result.isError).toBeUndefined()
    expect(list).toHaveBeenCalledWith('org_test_123', {
      view: 'system:all',
      filter: {
        logic: 'and',
        conditions: [{ field: 'goal', operator: 'has-any', value: ['goal_1'] }],
      },
    })
  })

  it('issue.list converts ISO updatedSince to seconds and rejects unknown keys', async () => {
    const listSpy = vi.spyOn(client.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/v1/organizations/org_test_123/issues',
      },
      error: null,
    })
    const isoDate = '2026-09-03T12:00:00.000Z'

    await handleIssuesList(client, config, { updatedSince: isoDate })
    expect(listSpy).toHaveBeenCalledWith('org_test_123', {
      view: 'system:all',
      filter: {
        logic: 'and',
        conditions: [
          {
            field: 'updatedAt',
            operator: 'after',
            value: '2026-09-03T11:59:59.000Z',
          },
        ],
      },
    })

    listSpy.mockClear()
    const invalid = await handleIssuesList(client, config, { nope: true })
    expect(listSpy).not.toHaveBeenCalled()
    expect(invalid.isError).toBe(true)
  })

  it('issue.list forwards startingAfter, returns nextCursor, and rejects invalid or stalled cursors (PROJ-120)', async () => {
    const issue2 = { ...mockIssue, id: 'iss_2', identifier: 'CONSOLE-13' }
    const listSpy = vi
      .spyOn(client.issues, 'list')
      .mockResolvedValueOnce({
        data: {
          object: 'list',
          data: [issue2],
          has_more: true,
          total_count: 60,
          url: '/v1/organizations/org_test_123/issues',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          object: 'list',
          data: [mockIssue],
          has_more: false,
          total_count: 1,
          url: '/v1/organizations/org_test_123/issues',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          object: 'list',
          data: [],
          has_more: false,
          total_count: 60,
          url: '/v1/organizations/org_test_123/issues',
        },
        error: null,
      })
    vi.spyOn(client.issues, 'retrieve').mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/not-found', message: 'Issue not found' },
    })

    const paged = await handleIssuesList(client, config, {
      limit: 50,
      startingAfter: mockIssue.id,
    })
    expect(paged.isError).toBeUndefined()
    expect(listSpy).toHaveBeenNthCalledWith(1, 'org_test_123', {
      limit: 50,
      startingAfter: mockIssue.id,
    })
    expect(paged.structuredContent).toMatchObject({
      hasMore: true,
      nextCursor: 'iss_2',
    })
    expect(paged.structuredContent).not.toHaveProperty('nextStartingAfter')
    expect(textOf(paged)).toContain('More: call again with cursor "iss_2".')

    // Stalled cursor (page echoed the supplied cursor itself) is rejected
    const stalled = await handleIssuesList(client, config, {
      startingAfter: mockIssue.id,
    })
    expect(stalled.isError).toBe(true)
    expect(textOf(stalled)).toContain('pagination did not advance')

    // Nonexistent cursor returning empty list is rejected
    const missing = await handleIssuesList(client, config, {
      startingAfter: 'iss_nonexistent',
    })
    expect(missing.isError).toBe(true)
    expect(textOf(missing)).toContain('Invalid cursor "iss_nonexistent"')
  })

  it('issue.get includes comments by default and can skip them', async () => {
    const retrieveSpy = vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const commentsSpy = vi.spyOn(client.comments, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [mockComment],
        has_more: false,
        total_count: 1,
        url: '/comments',
      },
      error: null,
    })

    const withComments = await handleIssueGet(client, config, {
      issue: 'CONSOLE-12',
    })
    expect(retrieveSpy).toHaveBeenCalledWith('org_test_123', 'CONSOLE-12')
    expect(textOf(withComments)).toContain('This is a test comment')

    commentsSpy.mockClear()
    const withoutComments = await handleIssueGet(client, config, {
      issue: 'CONSOLE-12',
      includeComments: false,
    })
    expect(commentsSpy).not.toHaveBeenCalled()
    expect(textOf(withoutComments)).toContain('CONSOLE-12')
  })

  it('issue.get warns when the thread exceeds the intake cap', async () => {
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    let calls = 0
    vi.spyOn(client.comments, 'list').mockImplementation(async () => {
      calls += 1
      return {
        data: {
          object: 'list' as const,
          data: Array.from({ length: 100 }, (_, index) => ({
            ...mockComment,
            id: `cmt_${calls}_${index}`,
          })),
          has_more: true,
          total_count: 5000,
          url: '/comments',
        },
        error: null,
      }
    })

    const result = await handleIssueGet(client, config, {
      issue: 'CONSOLE-12',
    })

    expect(calls).toBe(10)
    expect(textOf(result)).toContain(
      'Showing 1000 of 5000 comments. Intake stopped at the item limit. More comments remain.'
    )
    expect(textOf(result)).toContain('startingAfter: "cmt_10_99"')
    expect(result.structuredContent).toMatchObject({
      commentTotalCount: 5000,
      hasMore: true,
      nextStartingAfter: 'cmt_10_99',
    })
  })

  it('goal.get returns member issues and record attachments', async () => {
    const goal = {
      object: 'projects.goal' as const,
      id: 'ms_v1',
      tenantId: 'tnt_123',
      projectId: 'prj_console',
      parentGoalId: 'ms_parent',
      key: 'v1',
      name: 'Version 1',
      summary: null,
      description: null,
      status: 'open',
      startDate: null,
      targetDate: null,
      completedAt: null,
      position: 0,
      createdAt: 1788400000,
      updatedAt: 1788400000,
      ownerUserId: null,
    }
    vi.spyOn(client.goals, 'retrieve').mockResolvedValue({
      data: goal,
      error: null,
    })
    vi.spyOn(client.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [{ ...mockIssue, identifier: 'CONSOLE-12' }],
        has_more: false,
        total_count: 1,
        url: '/issues',
      },
      error: null,
    })
    vi.spyOn(client.recordAttachments, 'list').mockResolvedValue({
      data: {
        attachments: [
          {
            object: 'projects.record-attachment' as const,
            linkId: 'rlink_1',
            fileId: 'file_1',
            resourceType: 'goal' as const,
            resourceId: 'ms_v1',
            name: 'plan.pdf',
            contentType: 'application/pdf',
            sizeBytes: 4096,
            status: 'ready' as const,
            inspectability: 'unsupported-type' as const,
            addedByUserId: null,
            createdAt: 1788400000,
          },
        ],
        commentAttachments: [],
        truncated: false,
        truncationReason: null,
        nextCursor: null,
        unavailableCount: 0,
      },
      error: null,
    })

    const result = await handleGoalGet(client, config, {
      goal: 'ms_v1',
    })

    expect(textOf(result)).toContain('Version 1')
    expect(textOf(result)).toContain('Parent Goal: ms_parent')
    expect(textOf(result)).toContain('Member issues (1):')
    expect(textOf(result)).toContain('CONSOLE-12')
    expect(textOf(result)).toContain('plan.pdf')
    expect(result.structuredContent).toMatchObject({
      goal,
      memberIssueTotalCount: 1,
      hasMore: false,
      nextStartingAfter: null,
    })
  })

  it('issue.get_brief returns the shared formatted brief for a fixture issue', async () => {
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: {
        ...mockIssue,
        goal: {
          object: 'projects.goal',
          id: 'ms_brief',
          tenantId: mockIssue.tenantId,
          projectId: mockProject.id,
          parentGoalId: null,
          key: 'release',
          name: 'Release readiness',
          status: 'open',
          position: 0,
          description: null,
          startDate: null,
          targetDate: null,
          completedAt: null,
          createdAt: 1,
          updatedAt: 1,
        },
      },
      error: null,
    })
    vi.spyOn(client.comments, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [mockComment],
        has_more: false,
        total_count: 1,
        url: '/comments',
      },
      error: null,
    })
    vi.spyOn(client.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/issues',
      },
      error: null,
    })
    vi.spyOn(client.issueRelations, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/relations',
      },
      error: null,
    })
    vi.spyOn(client.workflowStates, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [mockWorkflowState],
        has_more: false,
        total_count: 1,
        url: '/states',
      },
      error: null,
    })
    vi.spyOn(client.developmentLinks, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/development-links',
      },
      error: null,
    })
    vi.spyOn(client.recordAttachments, 'list').mockResolvedValue({
      data: {
        attachments: [
          {
            object: 'projects.record-attachment',
            linkId: 'rlink_1',
            fileId: 'file_1',
            resourceType: 'issue',
            resourceId: 'iss_test_123',
            name: 'shot.png',
            contentType: 'image/png',
            sizeBytes: 2048,
            status: 'ready',
            inspectability: 'inspectable',
            addedByUserId: 'usr_1',
            createdAt: 1788400000,
          },
        ],
        commentAttachments: [],
        truncated: false,
        truncationReason: null,
        nextCursor: null,
        unavailableCount: 0,
      },
      error: null,
    })

    const result = await handleIssueBrief(client, config, { ref: 'CONSOLE-12' })

    expect(result.structuredContent).toEqual({ brief: textOf(result) })
    expect(textOf(result)).toContain('# CONSOLE-12 — Fix workspace detail 404s')
    expect(textOf(result)).toContain('| Goal | Release readiness |')
    expect(textOf(result)).toContain('## Comments (1)')
    expect(textOf(result)).toContain(
      '- shot.png — image/png, 2 KB — file `file_1`'
    )
    expect(textOf(result)).toContain('projects_read resource record_attachment')
  })

  it('issue.get_brief degrades when a sub-fetch fails', async () => {
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    vi.spyOn(client.comments, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/comments',
      },
      error: null,
    })
    vi.spyOn(client.issues, 'list').mockResolvedValue({
      data: null,
      error: {
        code: 'projects/unavailable',
        message: 'sub-issues unavailable',
      },
    })
    vi.spyOn(client.issueRelations, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/relations',
      },
      error: null,
    })
    vi.spyOn(client.workflowStates, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/states',
      },
      error: null,
    })
    vi.spyOn(client.developmentLinks, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/development-links',
      },
      error: null,
    })
    vi.spyOn(client.recordAttachments, 'list').mockResolvedValue({
      data: {
        attachments: [],
        commentAttachments: [],
        truncated: false,
        truncationReason: null,
        nextCursor: null,
        unavailableCount: 0,
      },
      error: null,
    })

    const result = await handleIssueBrief(client, config, { ref: 'CONSOLE-12' })

    expect(result.isError).toBeUndefined()
    expect(textOf(result)).not.toContain('## Sub-issues')
    expect(textOf(result)).toContain('> Note: Sub-issues could not be loaded.')
  })

  it('issue.get_brief returns the standard not-found error for an unknown ref', async () => {
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: null,
      error: { code: 'projects/issue-not-found', message: 'Issue not found' },
    })

    const result = await handleIssueBrief(client, config, { ref: 'NOPE-1' })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('projects/issue-not-found')
  })

  it('issue.create forwards configured type, goal, custom fields and creator', async () => {
    const createSpy = vi.spyOn(client.issues, 'create').mockResolvedValueOnce({
      data: mockIssue,
      error: null,
    })
    const configWithDefaultUser: Config = {
      ...config,
      defaultUserId: 'usr_default_agent',
    }

    await handleIssueCreate(client, configWithDefaultUser, {
      title: 'Configurable issue',
      project: 'CONSOLE',
      teamId: 'team_1',
      status: 'ready-for-qa',
      typeKey: 'task',
      goalId: 'ms_v1',
      customFields: [{ fieldId: 'cf_severity', value: 'high' }],
    })

    expect(createSpy).toHaveBeenCalledWith('org_test_123', {
      title: 'Configurable issue',
      projectId: 'CONSOLE',
      teamId: 'team_1',
      status: 'ready-for-qa',
      typeKey: 'task',
      goalId: 'ms_v1',
      customFields: [{ fieldId: 'cf_severity', value: 'high' }],
      creatorUserId: 'usr_default_agent',
    })
  })

  it('issue.create and issue.update forward workKind', async () => {
    const createSpy = vi.spyOn(client.issues, 'create').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const updateSpy = vi.spyOn(client.issues, 'update').mockResolvedValue({
      data: mockIssue,
      error: null,
    })

    await handleIssueCreate(client, config, {
      title: 'Cleanup task',
      workKind: 'cleanup',
    })
    expect(createSpy).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({ workKind: 'cleanup' })
    )

    await handleIssueUpdate(client, config, {
      issue: 'CONSOLE-12',
      workKind: 'refactor',
    })
    expect(updateSpy).toHaveBeenCalledWith(
      'org_test_123',
      'CONSOLE-12',
      expect.objectContaining({ workKind: 'refactor' })
    )
  })

  it('forwards explicit zero, duration and cleared progress through the Issue owner', async () => {
    const create = vi
      .spyOn(client.issues, 'create')
      .mockResolvedValue({ data: mockIssue, error: null })
    const update = vi
      .spyOn(client.issues, 'update')
      .mockResolvedValue({ data: mockIssue, error: null })

    await handleIssueCreate(client, config, {
      title: 'Schedule work',
      percentComplete: 0,
      plannedDurationMinutes: 40,
    })
    expect(create).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({
        percentComplete: 0,
        plannedDurationMinutes: 40,
      })
    )

    await handleIssueUpdate(client, config, {
      issue: 'CONSOLE-12',
      percentComplete: null,
    })
    expect(update).toHaveBeenCalledWith(
      'org_test_123',
      'CONSOLE-12',
      expect.objectContaining({ percentComplete: null })
    )

    const bad = await handleIssueUpdate(client, config, {
      issue: 'CONSOLE-12',
      percentComplete: 101,
    })
    expect(bad.isError).toBe(true)
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('issue.update returns the same dependency warning as the API', async () => {
    const dependencyWarning = {
      transition: 'start' as const,
      predecessorsByType: {
        'finish-to-start': [
          {
            id: 'iss_before',
            identifier: 'CONSOLE-1',
            title: 'Ship the schema',
            status: 'todo',
            satisfiedWhen: 'merged' as const,
            waitingFor: 'finish' as const,
          },
        ],
      },
    }
    vi.spyOn(client.issues, 'update').mockResolvedValueOnce({
      data: { ...mockIssue, dependencyWarning },
      error: null,
    })
    const saved = await handleIssueUpdate(client, config, {
      issue: 'CONSOLE-12',
      status: 'in_progress',
    })
    const schemas = await import('./schemas.js')
    expect(
      schemas.issueUpdateOutputSchema.parse(saved.structuredContent).issue
        .dependencyWarning
    ).toEqual(dependencyWarning)
    expect(JSON.stringify(saved.content)).toContain(
      'finish-to-start: CONSOLE-1 (todo, waiting for it to finish: merged)'
    )

    vi.spyOn(client.issues, 'update').mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/issue-dependency-order-blocked',
        message: 'Blocked by dependency order.',
        details: { dependencyWarning },
      },
    } as never)
    const blocked = await handleIssueUpdate(client, config, {
      issue: 'CONSOLE-12',
      status: 'in_progress',
    })
    expect(blocked.isError).toBe(true)
    expect(
      (blocked.structuredContent as { error: { details: unknown } }).error
        .details
    ).toEqual({ dependencyWarning })
    expect(JSON.stringify(blocked.content)).toContain('CONSOLE-1')
  })

  it('issue handlers return structured content matching their output schemas', async () => {
    const issue = { ...mockIssue, title: 'Production release report' }
    vi.spyOn(client.issues, 'create').mockResolvedValue({
      data: issue,
      error: null,
    })
    vi.spyOn(client.issues, 'update').mockResolvedValue({
      data: issue,
      error: null,
    })
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: issue,
      error: null,
    })
    vi.spyOn(client.comments, 'create').mockResolvedValue({
      data: mockComment,
      error: null,
    })
    vi.spyOn(client.comments, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [mockComment],
        has_more: false,
        total_count: 1,
        url: '/comments',
      },
      error: null,
    })
    const schemas = await import('./schemas.js')
    const results = [
      [
        schemas.issueCreateOutputSchema,
        await handleIssueCreate(client, config, { title: issue.title }),
      ],
      [
        schemas.issueUpdateOutputSchema,
        await handleIssueUpdate(client, config, {
          issue: 'CONSOLE-12',
          title: issue.title,
        }),
      ],
      [
        schemas.issueGetOutputSchema,
        await handleIssueGet(client, config, { issue: 'CONSOLE-12' }),
      ],
      [
        schemas.issueCommentOutputSchema,
        await handleIssueComment(
          client,
          { ...config, defaultUserId: 'usr_commenter' },
          { issue: 'CONSOLE-12', body: 'A comment' }
        ),
      ],
      [
        schemas.issueCommentsOutputSchema,
        await handleIssueComments(client, config, { issue: 'CONSOLE-12' }),
      ],
    ] as const
    for (const [schema, result] of results) {
      expect(result.isError).toBeUndefined()
      // Equality also catches fields Zod would silently strip from JSON Schema output.
      expect(schema.parse(result.structuredContent)).toEqual(
        result.structuredContent
      )
    }
    expect(results[0][1].structuredContent).toMatchObject({
      lints: expect.arrayContaining([
        expect.objectContaining({ severity: 'warning' }),
      ]),
    })
  })

  it('shows configured workflow keys in a status error', async () => {
    vi.spyOn(client.issues, 'update').mockResolvedValue({
      data: null,
      error: {
        code: 'projects/workflow-state-not-found',
        message: 'Unknown state',
        param: 'status',
        description: 'Configured keys: todo, in-progress.',
      },
    } as never)
    const result = await handleIssueUpdate(client, config, {
      issue: 'CONSOLE-12',
      status: 'in_review',
    })
    expect(textOf(result)).toContain(
      'status: Configured keys: todo, in-progress.'
    )
  })

  it('issue.list forwards the workKind filter', async () => {
    const listSpy = vi.spyOn(client.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/v1/organizations/org_test_123/issues',
      },
      error: null,
    })

    await handleIssuesList(client, config, { workKind: ['security'] })

    expect(listSpy).toHaveBeenCalledWith('org_test_123', {
      view: 'system:all',
      filter: {
        logic: 'and',
        conditions: [
          { field: 'workKind', operator: 'is-any-of', value: ['security'] },
        ],
      },
    })
  })

  it('issue.update forwards configured structure changes', async () => {
    const updated = {
      ...mockIssue,
      status: 'ready-for-qa',
      state: {
        ...mockWorkflowState,
        key: 'ready-for-qa',
        name: 'Ready for QA',
        category: 'started',
      },
    }
    const updateSpy = vi.spyOn(client.issues, 'update').mockResolvedValueOnce({
      data: updated,
      error: null,
    })

    await handleIssueUpdate(client, config, {
      issue: 'CONSOLE-12',
      status: 'ready-for-qa',
      typeKey: 'task',
      goalId: null,
      introducedInReleaseId: 'rel_intro_1',
      customFields: [{ fieldId: 'cf_severity', value: 'high' }],
    })

    expect(updateSpy).toHaveBeenCalledWith('org_test_123', 'CONSOLE-12', {
      status: 'ready-for-qa',
      typeKey: 'task',
      goalId: null,
      introducedInReleaseId: 'rel_intro_1',
      customFields: [{ fieldId: 'cf_severity', value: 'high' }],
    })
  })

  it('issue_comment lets an agent without a default user comment as itself', async () => {
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const commentSpy = vi
      .spyOn(client.comments, 'create')
      .mockResolvedValue({ data: mockComment, error: null })

    const asAgent = await handleIssueComment(client, config, {
      issue: 'CONSOLE-12',
      body: 'A comment',
    })
    expect(asAgent.isError).toBeUndefined()
    expect(textOf(asAgent)).not.toContain('projects/comment-author-required')
    expect(commentSpy).toHaveBeenLastCalledWith('org_test_123', 'CONSOLE-12', {
      body: 'A comment',
    })

    const withUser: Config = { ...config, defaultUserId: 'usr_commenter' }
    const result = await handleIssueComment(client, withUser, {
      issue: 'CONSOLE-12',
      body: 'A comment',
    })
    expect(commentSpy).toHaveBeenLastCalledWith('org_test_123', 'CONSOLE-12', {
      body: 'A comment',
      authorUserId: 'usr_commenter',
    })
    expect(result.isError).toBeUndefined()
  })

  it('issue_comment warns about progress without altering the write', async () => {
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const commentSpy = vi
      .spyOn(client.comments, 'create')
      .mockResolvedValue({ data: mockComment, error: null })
    const withUser: Config = { ...config, defaultUserId: 'usr_commenter' }
    const body = 'Progress: wired the handler'
    const result = await handleIssueComment(client, withUser, {
      issue: 'CONSOLE-12',
      body,
    })
    expect(result.isError).toBeUndefined()
    expect(commentSpy).toHaveBeenCalledWith('org_test_123', 'CONSOLE-12', {
      body,
      authorUserId: 'usr_commenter',
    })
    expect(textOf(result)).toContain('Warning [PROGRESS_IN_COMMENT]')
    const plain = await handleIssueComment(client, withUser, {
      issue: 'CONSOLE-12',
      body: 'Looks fine to me',
    })
    expect(textOf(plain)).not.toContain('Warning [')
  })

  it('warns on the third ungrouped issue created in a session only', async () => {
    resetUngroupedIssueCounter()
    vi.spyOn(client.issues, 'create').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const texts: string[] = []
    for (let i = 0; i < 3; i++)
      texts.push(
        textOf(
          await handleIssueCreate(client, config, { title: `Fix thing ${i}` })
        )
      )
    expect(texts[0]).not.toContain('ISSUES_WITHOUT_GROUPING')
    expect(texts[1]).not.toContain('ISSUES_WITHOUT_GROUPING')
    expect(texts[2]).toContain('Warning [ISSUES_WITHOUT_GROUPING]')
    resetUngroupedIssueCounter()
    for (let i = 0; i < 3; i++)
      expect(
        textOf(
          await handleIssueCreate(client, config, {
            title: `Fix thing ${i}`,
            parentIssue: 'iss_parent',
          })
        )
      ).not.toContain('ISSUES_WITHOUT_GROUPING')
  })

  it('lets an authenticated delegated worker comment without a default user', async () => {
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const commentSpy = vi
      .spyOn(client.comments, 'create')
      .mockResolvedValue({ data: mockComment, error: null })
    const result = await handleIssueComment(
      client,
      {
        ...config,
        principal: {
          role: 'worker',
          grant: { issueIds: [mockIssue.id], executionId: 'exec_worker' },
          capabilities: ['issue.comment.write'],
          expiresAt: Math.floor(Date.now() / 1000) + 3600,
        },
      },
      { issue: mockIssue.id, body: 'Finding' }
    )
    expect(result.isError).toBeUndefined()
    expect(commentSpy).toHaveBeenCalledWith('org_test_123', mockIssue.id, {
      body: 'Finding',
    })
  })

  it('issue_comment forwards rich content and rejects mixed bodies', async () => {
    const commentSpy = vi.spyOn(client.comments, 'create')
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const withUser: Config = { ...config, defaultUserId: 'usr_commenter' }
    const content = {
      schema: '876.richdoc',
      version: 1,
      blocks: [
        {
          id: 'blk_c1',
          type: 'paragraph',
          data: { content: [{ type: 'text', text: 'Rich note' }] },
        },
      ],
    }
    commentSpy.mockResolvedValueOnce({ data: mockComment, error: null })
    const result = await handleIssueComment(client, withUser, {
      issue: 'CONSOLE-12',
      contentFormat: 'richdoc',
      content,
    })
    expect(result.isError).toBeUndefined()
    expect(commentSpy).toHaveBeenCalledWith('org_test_123', 'CONSOLE-12', {
      contentFormat: 'richdoc',
      content,
      authorUserId: 'usr_commenter',
    })

    commentSpy.mockClear()
    const mixed = await handleIssueComment(client, withUser, {
      issue: 'CONSOLE-12',
      body: 'Markdown',
      contentFormat: 'richdoc',
      content,
    })
    expect(mixed.isError).toBe(true)
    expect(commentSpy).not.toHaveBeenCalled()
  })

  it('issue_comment.list preserves thread order and validates limits', async () => {
    const older = { ...mockComment, id: 'cmt_old', body: 'First thought' }
    const newer = { ...mockComment, id: 'cmt_new', body: 'Second thought' }
    const listSpy = vi.spyOn(client.comments, 'list').mockResolvedValueOnce({
      data: {
        object: 'list',
        data: [older, newer],
        has_more: false,
        total_count: 2,
        url: '/comments',
      },
      error: null,
    })

    const result = await handleIssueComments(client, config, {
      issue: 'CONSOLE-12',
      limit: 20,
    })
    expect(listSpy).toHaveBeenCalledWith('org_test_123', 'CONSOLE-12', {
      limit: 20,
    })
    const text = textOf(result)
    expect(text.indexOf('First thought')).toBeLessThan(
      text.indexOf('Second thought')
    )
    expect(result.structuredContent).toMatchObject({
      commentTotalCount: 2,
      hasMore: false,
      nextStartingAfter: null,
    })

    listSpy.mockClear()
    const invalid = await handleIssueComments(client, config, {
      issue: 'CONSOLE-12',
      limit: 1001,
    })
    expect(listSpy).not.toHaveBeenCalled()
    expect(invalid.isError).toBe(true)
  })

  it('issue_comment.list names the resumed window honestly when more remain', async () => {
    vi.spyOn(client.comments, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [{ ...mockComment, id: 'cmt_2', body: 'Second thought' }],
        has_more: true,
        total_count: 9,
        url: '/comments',
      },
      error: null,
    })

    const result = await handleIssueComments(client, config, {
      issue: 'CONSOLE-12',
      limit: 1,
      startingAfter: 'cmt_1',
    })

    const text = textOf(result)
    expect(text).toContain('Showing 1 comment after cmt_1.')
    expect(text).toContain('Collection total: 9.')
    expect(text).not.toContain('1 of 9')
    expect(text).toContain('startingAfter: "cmt_2"')
    expect(result.structuredContent).toMatchObject({
      hasMore: true,
      nextStartingAfter: 'cmt_2',
    })
  })

  it('issue_comment.list shows no continuation once a resumed window completes', async () => {
    vi.spyOn(client.comments, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [{ ...mockComment, id: 'cmt_9', body: 'Ninth thought' }],
        has_more: false,
        total_count: 9,
        url: '/comments',
      },
      error: null,
    })

    const result = await handleIssueComments(client, config, {
      issue: 'CONSOLE-12',
      startingAfter: 'cmt_8',
    })

    const text = textOf(result)
    expect(text).toContain('Ninth thought')
    expect(text).not.toContain('Showing')
    expect(text).not.toContain('Continue:')
    expect(result.structuredContent).toMatchObject({
      hasMore: false,
      nextStartingAfter: null,
    })
  })

  it('goal.get continues member issues through an explicit cursor', async () => {
    vi.spyOn(client.goals, 'retrieve').mockResolvedValue({
      data: {
        object: 'projects.goal' as const,
        id: 'ms_v1',
        tenantId: 'tnt_123',
        projectId: 'prj_console',
        parentGoalId: null,
        key: 'v1',
        name: 'Version 1',
        summary: null,
        description: null,
        status: 'open',
        startDate: null,
        targetDate: null,
        completedAt: null,
        position: 0,
        createdAt: 1788400000,
        updatedAt: 1788400000,
        ownerUserId: null,
      },
      error: null,
    })
    const listSpy = vi
      .spyOn(client.issues, 'list')
      .mockImplementation(async (_org, query) => ({
        data: {
          object: 'list' as const,
          data:
            query?.startingAfter === undefined
              ? [{ ...mockIssue, id: 'iss_1', identifier: 'CONSOLE-1' }]
              : [{ ...mockIssue, id: 'iss_2', identifier: 'CONSOLE-2' }],
          has_more: query?.startingAfter === undefined,
          total_count: 2,
          url: '/issues',
        },
        error: null,
      }))
    vi.spyOn(client.recordAttachments, 'list').mockResolvedValue({
      data: {
        attachments: [],
        commentAttachments: [],
        truncated: false,
        truncationReason: null,
        nextCursor: null,
        unavailableCount: 0,
      },
      error: null,
    })

    const result = await handleGoalGet(client, config, {
      goal: 'ms_v1',
    })

    // The walk completes here (2 members under every cap), so force the
    // continuation path through a fresh capped scenario below instead.
    expect(result.structuredContent).toMatchObject({ hasMore: false })

    let memberCalls = 0
    listSpy.mockImplementation(async () => {
      memberCalls += 1
      return {
        data: {
          object: 'list' as const,
          data: [
            {
              ...mockIssue,
              id: `iss_${memberCalls}`,
              identifier: `CONSOLE-${memberCalls}`,
            },
          ],
          has_more: true,
          total_count: 5000,
          url: '/issues',
        },
        error: null,
      }
    })
    const capped = await handleGoalGet(client, config, {
      goal: 'ms_v1',
    })

    expect(textOf(capped)).toContain('More member issues remain.')
    expect(textOf(capped)).toContain('membersStartingAfter: "iss_1000"')
    expect(capped.structuredContent).toMatchObject({
      hasMore: true,
      nextStartingAfter: 'iss_1000',
    })

    listSpy.mockClear()
    await handleGoalGet(client, config, {
      goal: 'ms_v1',
      membersStartingAfter: 'iss_1',
    })
    expect(listSpy).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({ startingAfter: 'iss_1' })
    )
  })

  it('goal.get continues truncated attachments with the exact cursor', async () => {
    vi.spyOn(client.goals, 'retrieve').mockResolvedValue({
      data: {
        object: 'projects.goal' as const,
        id: 'ms_v1',
        tenantId: 'tnt_123',
        projectId: 'prj_console',
        parentGoalId: null,
        key: 'v1',
        name: 'Version 1',
        summary: null,
        description: null,
        status: 'open',
        startDate: null,
        targetDate: null,
        completedAt: null,
        position: 0,
        createdAt: 1788400000,
        updatedAt: 1788400000,
        ownerUserId: null,
      },
      error: null,
    })
    vi.spyOn(client.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/issues',
      },
      error: null,
    })
    vi.spyOn(client.recordAttachments, 'list').mockResolvedValue({
      data: {
        attachments: [],
        commentAttachments: [],
        truncated: true,
        truncationReason: 'entry-limit',
        nextCursor: 'cursor_ms',
        unavailableCount: 0,
      },
      error: null,
    })

    const result = await handleGoalGet(client, config, {
      goal: 'ms_v1',
    })

    expect(textOf(result)).toContain('record_attachment.list {')
    expect(textOf(result)).toContain('cursor: "cursor_ms"')
    expect(result.structuredContent).toMatchObject({
      attachmentNotice: 'Attachment list truncated (entry limit).',
    })
  })

  it('goal.get reports an attachment failure as unreviewed evidence', async () => {
    vi.spyOn(client.goals, 'retrieve').mockResolvedValue({
      data: {
        object: 'projects.goal' as const,
        id: 'ms_v1',
        tenantId: 'tnt_123',
        projectId: 'prj_console',
        parentGoalId: null,
        key: 'v1',
        name: 'Version 1',
        summary: null,
        description: null,
        status: 'open',
        startDate: null,
        targetDate: null,
        completedAt: null,
        position: 0,
        createdAt: 1788400000,
        updatedAt: 1788400000,
        ownerUserId: null,
      },
      error: null,
    })
    vi.spyOn(client.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/issues',
      },
      error: null,
    })
    vi.spyOn(client.recordAttachments, 'list').mockResolvedValue({
      data: null,
      error: {
        code: 'projects/record-attachment-unavailable',
        message: 'The attachment bytes are temporarily unavailable.',
      },
    })

    const result = await handleGoalGet(client, config, {
      goal: 'ms_v1',
    })

    expect(result.isError).toBeUndefined()
    expect(textOf(result)).toContain('Attachment evidence is unreviewed.')
    expect(textOf(result)).toContain(
      'Reason: projects/record-attachment-unavailable'
    )
  })

  it('issue.get_brief carries the exact comment continuation call', async () => {
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    let calls = 0
    vi.spyOn(client.comments, 'list').mockImplementation(async () => {
      calls += 1
      return {
        data: {
          object: 'list' as const,
          data: Array.from({ length: 100 }, (_, index) => ({
            ...mockComment,
            id: `cmt_${calls}_${index}`,
          })),
          has_more: true,
          total_count: 5000,
          url: '/comments',
        },
        error: null,
      }
    })
    vi.spyOn(client.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/issues',
      },
      error: null,
    })
    vi.spyOn(client.issueRelations, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/relations',
      },
      error: null,
    })
    vi.spyOn(client.workflowStates, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/states',
      },
      error: null,
    })
    vi.spyOn(client.developmentLinks, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/development-links',
      },
      error: null,
    })
    vi.spyOn(client.recordAttachments, 'list').mockResolvedValue({
      data: {
        attachments: [],
        commentAttachments: [],
        truncated: false,
        truncationReason: null,
        nextCursor: null,
        unavailableCount: 0,
      },
      error: null,
    })

    const result = await handleIssueBrief(client, config, { ref: 'CONSOLE-12' })

    expect(calls).toBe(10)
    expect(textOf(result)).toContain('More comments remain.')
    expect(textOf(result)).toContain('startingAfter: "cmt_10_99"')
  })

  it('issue.get_brief reports an attachment failure as unreviewed evidence', async () => {
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    vi.spyOn(client.comments, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/comments',
      },
      error: null,
    })
    vi.spyOn(client.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/issues',
      },
      error: null,
    })
    vi.spyOn(client.issueRelations, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/relations',
      },
      error: null,
    })
    vi.spyOn(client.workflowStates, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/states',
      },
      error: null,
    })
    vi.spyOn(client.developmentLinks, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/development-links',
      },
      error: null,
    })
    vi.spyOn(client.recordAttachments, 'list').mockResolvedValue({
      data: null,
      error: {
        code: 'projects/record-attachment-unavailable',
        message: 'The attachment bytes are temporarily unavailable.',
      },
    })

    const result = await handleIssueBrief(client, config, { ref: 'CONSOLE-12' })

    expect(result.isError).toBeUndefined()
    expect(textOf(result)).toContain('## Attachments')
    expect(textOf(result)).toContain(
      'Attachments could not be listed. Attachment evidence is unreviewed.'
    )
    expect(textOf(result)).toContain(
      'Reason: projects/record-attachment-unavailable: The attachment bytes are temporarily unavailable.'
    )
  })

  it('issue.get_brief carries truncated evidence continuations with cursors', async () => {
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    let calls = 0
    vi.spyOn(client.comments, 'list').mockImplementation(async () => {
      calls += 1
      return {
        data: {
          object: 'list' as const,
          data: Array.from({ length: 100 }, (_, index) => ({
            ...mockComment,
            id: `cmt_${calls}_${index}`,
          })),
          has_more: true,
          total_count: 5000,
          url: '/comments',
        },
        error: null,
      }
    })
    vi.spyOn(client.issues, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/issues',
      },
      error: null,
    })
    vi.spyOn(client.issueRelations, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/relations',
      },
      error: null,
    })
    vi.spyOn(client.workflowStates, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/states',
      },
      error: null,
    })
    vi.spyOn(client.developmentLinks, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/development-links',
      },
      error: null,
    })
    vi.spyOn(client.recordAttachments, 'list').mockResolvedValue({
      data: {
        attachments: [
          {
            object: 'projects.record-attachment' as const,
            linkId: 'rlink_1',
            fileId: 'file_1',
            resourceType: 'issue' as const,
            resourceId: 'iss_test_123',
            name: 'spec.pdf',
            contentType: 'application/pdf',
            sizeBytes: 90112,
            status: 'ready' as const,
            inspectability: 'unsupported-type' as const,
            addedByUserId: 'usr_1',
            createdAt: 1788400000,
          },
        ],
        commentAttachments: [],
        truncated: true,
        truncationReason: 'entry-limit',
        nextCursor: 'cursor_brief',
        unavailableCount: 2,
      },
      error: null,
    })

    const result = await handleIssueBrief(client, config, { ref: 'CONSOLE-12' })

    const text = textOf(result)
    expect(text).toContain('startingAfter: "cmt_10_99"')
    expect(text).toContain('Attachment list truncated (entry limit).')
    expect(text).toContain('2 attachments unavailable.')
    expect(text).toContain('[unsupported-type]')
    expect(text).toContain('record_attachment.list {')
    expect(text).toContain('cursor: "cursor_brief"')
    expect(text).toContain('includeComments: true,')
  })

  it('workspace.get derives open issue filters from configured state categories', async () => {
    vi.spyOn(client.tenants, 'retrieve').mockResolvedValueOnce({
      data: mockTenant,
      error: null,
    })
    vi.spyOn(client.projects, 'list').mockResolvedValueOnce({
      data: {
        object: 'list',
        data: [mockProject],
        has_more: false,
        total_count: 1,
        url: '/projects',
      },
      error: null,
    })
    vi.spyOn(client.workflowStates, 'list').mockResolvedValueOnce({
      data: {
        object: 'list',
        data: [
          mockWorkflowState,
          {
            ...mockWorkflowState,
            id: 'wfs_qa',
            key: 'ready-for-qa',
            name: 'Ready for QA',
            category: 'started',
            isDefault: false,
          },
          {
            ...mockWorkflowState,
            id: 'wfs_done',
            key: 'shipped',
            name: 'Shipped',
            category: 'completed',
            isDefault: false,
          },
        ],
        has_more: false,
        total_count: 3,
        url: '/workflow-states',
      },
      error: null,
    })
    const issueListSpy = vi.spyOn(client.issues, 'list').mockResolvedValueOnce({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 5,
        url: '/issues',
      },
      error: null,
    })

    const result = await handleWorkspaceGet(client, config, {})
    expect(result.content).toContainEqual({
      type: 'text',
      text: expect.stringContaining('id:prj_console'),
    })
    expect(issueListSpy).toHaveBeenCalledWith('org_test_123', {
      project: 'prj_console',
      status: ['todo', 'ready-for-qa'],
      limit: 1,
    })
    expect(textOf(result)).toContain('open-issues:5')
  })

  it('project.create and project_update forward project default work item type', async () => {
    const createSpy = vi
      .spyOn(client.projects, 'create')
      .mockResolvedValueOnce({
        data: mockProject,
        error: null,
      })
    await handleProjectCreate(client, config, {
      name: 'Console',
      defaultWorkItemTypeId: mockWorkItemType.id,
    })
    expect(createSpy).toHaveBeenCalledWith('org_test_123', {
      name: 'Console',
      defaultWorkItemTypeId: mockWorkItemType.id,
    })

    createSpy.mockResolvedValueOnce({
      data: mockProject,
      error: null,
    })
    await handleProjectCreate(
      client,
      { ...config, defaultUserId: 'usr_mcp_owner' },
      { name: 'Agent Owned' }
    )
    expect(createSpy).toHaveBeenLastCalledWith(
      'org_test_123',
      { name: 'Agent Owned' },
      { actorUserId: 'usr_mcp_owner' }
    )

    const listSpy = vi.spyOn(client.projects, 'list').mockResolvedValueOnce({
      data: {
        object: 'list',
        data: [mockProject],
        has_more: false,
        total_count: 1,
        url: '/projects',
      },
      error: null,
    })
    const updateSpy = vi
      .spyOn(client.projects, 'update')
      .mockResolvedValueOnce({
        data: { ...mockProject, defaultWorkItemTypeId: null },
        error: null,
      })
    await handleProjectUpdate(client, config, {
      project: 'CONSOLE',
      defaultWorkItemTypeId: null,
    })
    expect(listSpy).toHaveBeenCalled()
    expect(updateSpy).toHaveBeenCalledWith('org_test_123', 'prj_console', {
      defaultWorkItemTypeId: null,
    })
  })

  it('archives and restores a Project with the expected revision, without deletion', async () => {
    const update = vi
      .spyOn(client.projects, 'update')
      .mockResolvedValueOnce({
        data: { ...mockProject, archivedAt: 1234 },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { ...mockProject, archivedAt: null },
        error: null,
      })
    const remove = vi.spyOn(client.projects, 'delete')

    const invalid = await handleProjectUpdate(client, config, {
      project: mockProject.id,
      archived: true,
    })
    expect(invalid.isError).toBe(true)
    expect(update).not.toHaveBeenCalled()
    const archived = await handleProjectUpdate(client, config, {
      project: mockProject.id,
      archived: true,
      expectedRevision: 3,
    })
    expect(textOf(archived)).toContain('Archived.')
    expect(update).toHaveBeenNthCalledWith(1, 'org_test_123', mockProject.id, {
      archived: true,
      expectedRevision: 3,
    })
    const restored = await handleProjectUpdate(client, config, {
      project: mockProject.id,
      archived: false,
      expectedRevision: 4,
    })
    expect(textOf(restored)).toContain('Restored.')
    expect(update).toHaveBeenNthCalledWith(2, 'org_test_123', mockProject.id, {
      archived: false,
      expectedRevision: 4,
    })
    expect(remove).not.toHaveBeenCalled()
  })

  it('project.get resolves a project key before retrieval', async () => {
    vi.spyOn(client.projects, 'list').mockResolvedValueOnce({
      data: {
        object: 'list',
        data: [mockProject],
        has_more: false,
        total_count: 1,
        url: '/projects',
      },
      error: null,
    })
    const retrieveSpy = vi
      .spyOn(client.projects, 'retrieve')
      .mockResolvedValueOnce({ data: mockProject, error: null })

    const result = await handleProjectGet(client, config, {
      project: 'CONSOLE',
    })
    expect(retrieveSpy).toHaveBeenCalledWith('org_test_123', 'prj_console')
    expect(result.isError).toBeUndefined()
  })

  it('context.project resolves a key and returns the overview', async () => {
    vi.spyOn(client.projects, 'list').mockResolvedValueOnce({
      data: {
        object: 'list',
        data: [mockProject],
        has_more: false,
        total_count: 1,
        url: '/projects',
      },
      error: null,
    })
    const overview = {
      object: 'projects.project-overview' as const,
      schemaVersion: 1 as const,
      project: mockProject,
      teams: [],
      members: [],
      collaborators: [],
      labels: [],
      progress: {
        object: 'projects.project-progress' as const,
        schemaVersion: 1 as const,
        projectId: mockProject.id,
        generatedAt: 1,
        work: {
          total: 0,
          completed: 0,
          started: 0,
          notStarted: 0,
          canceled: 0,
          countRatio: null,
          estimate: { total: 0, completed: 0, unestimated: 0, ratio: null },
        },
        runs: { active: 0, completed: 0, failed: 0 },
        verification: {
          verified: 0,
          pending: 0,
          failed: 0,
          checks: { verified: 0, pending: 0, failed: 0, skipped: 0 },
          criteria: { verified: 0, pending: 0, failed: 0 },
        },
        documentation: { current: 0, pending: 0 },
      },
      initiatives: [],
      blockers: [],
      recentActivity: [],
      totals: {
        teams: 0,
        members: 0,
        collaborators: 0,
        labels: 0,
        initiatives: 0,
        blockedIssues: 0,
        blockers: 0,
      },
    }
    const overviewSpy = vi
      .spyOn(client.projects, 'overview')
      .mockResolvedValueOnce({ data: overview, error: null })

    const result = await handleProjectOverviewGet(client, config, {
      project: 'CONSOLE',
    })

    expect(overviewSpy).toHaveBeenCalledWith('org_test_123', 'prj_console')
    expect(result.isError).toBeUndefined()
    expect(result.structuredContent).toEqual({ overview })
    expect(result.content[0]).toMatchObject({
      text: expect.stringContaining('Work: 0/0 done (no data)'),
    })
  })

  it('project.list forwards project filters', async () => {
    const listSpy = vi.spyOn(client.projects, 'list').mockResolvedValueOnce({
      data: {
        object: 'list',
        data: [mockProject],
        has_more: false,
        total_count: 1,
        url: '/projects',
      },
      error: null,
    })
    await handleProjectsList(client, config, { status: 'active', limit: 10 })
    expect(listSpy).toHaveBeenCalledWith('org_test_123', {
      status: 'active',
      limit: 10,
    })
  })

  it('labels and events handlers forward to their owning resources', async () => {
    vi.spyOn(client.labels, 'list').mockResolvedValueOnce({
      data: {
        object: 'list',
        data: [mockLabel],
        has_more: false,
        total_count: 1,
        url: '/labels',
      },
      error: null,
    })
    const labelsResult = await handleLabelsList(client, config, {})
    expect(textOf(labelsResult)).toContain('bug')

    const labelCreateSpy = vi
      .spyOn(client.labels, 'create')
      .mockResolvedValueOnce({ data: mockLabel, error: null })
    await handleLabelCreate(client, config, {
      name: 'bug',
      color: '#e11d48',
    })
    expect(labelCreateSpy).toHaveBeenCalled()

    const eventsSpy = vi
      .spyOn(client.issues.events, 'list')
      .mockResolvedValueOnce({
        data: {
          object: 'list',
          data: [mockEvent],
          has_more: false,
          total_count: 1,
          url: '/events',
        },
        error: null,
      })
    await handleIssueEvents(client, config, { issue: 'CONSOLE-12' })
    expect(eventsSpy).toHaveBeenCalledWith('org_test_123', 'CONSOLE-12')
  })
})
