import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Config } from './config'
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
} from './handlers.test-fixtures'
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
  handleMilestoneGet,
  handleProjectCreate,
  handleProjectGet,
  handleProjectsList,
  handleProjectUpdate,
  handleWorkspaceGet,
  handleHarnessSessionsCreateOrResume,
  handleDevelopmentSessionStart,
} from './handlers'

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

  it.each([handleHarnessSessionsCreateOrResume, handleDevelopmentSessionStart])(
    'derives session identity from trusted MCP configuration',
    async (handler) => {
      const create = vi
        .spyOn(client.delivery.sessions, 'createOrResume')
        .mockResolvedValue({
          data: null,
          error: { code: 'projects/invalid-request', message: 'Test response' },
        })
      await handler(
        client,
        { ...config, defaultUserId: 'trusted-user' },
        { harnessKey: 'codex-cli', userId: 'spoofed-user' }
      )
      expect(create).toHaveBeenCalledWith(
        config.organizationId,
        expect.objectContaining({ userId: 'trusted-user' })
      )
      create.mockClear()
      await handler(
        client,
        { ...config, defaultUserId: undefined },
        { harnessKey: 'codex-cli', userId: 'spoofed-user' }
      )
      expect(create).toHaveBeenCalledWith(
        config.organizationId,
        expect.objectContaining({ userId: null })
      )
    }
  )

  it('persists validated work intent and warnings in session metadata', async () => {
    const create = vi
      .spyOn(client.delivery.sessions, 'createOrResume')
      .mockResolvedValue({
        data: null,
        error: { code: 'projects/invalid-request', message: 'Test response' },
      })
    const workIntent = {
      shape: 'feature' as const,
      summary: 'Add Plan Workspace filters.',
      projectId: mockProject.id,
      issueId: 'iss_123',
    }
    const trackingWarnings = [
      {
        code: 'projects/feature-defaulted-to-task',
        message: 'The selected Issue is a Task.',
      },
    ]

    await handleDevelopmentSessionStart(client, config, {
      projectId: mockProject.id,
      harnessKey: 'codex-cli',
      metadata: {
        source: 'test',
        workIntent: { shape: 'bug', summary: 'untrusted metadata value' },
        trackingWarnings: [{ code: 'untrusted', message: 'untrusted' }],
      },
      workIntent,
      trackingWarnings,
    })

    expect(create).toHaveBeenCalledWith(
      config.organizationId,
      expect.objectContaining({
        metadata: { source: 'test', workIntent, trackingWarnings },
      })
    )
  })

  it('binds the session to the canonical Project from work preparation when the caller omits projectId', async () => {
    const create = vi
      .spyOn(client.delivery.sessions, 'createOrResume')
      .mockResolvedValue({
        data: null,
        error: { code: 'projects/invalid-request', message: 'Test response' },
      })
    await handleDevelopmentSessionStart(client, config, {
      harnessKey: 'codex',
      workIntent: {
        shape: 'bug',
        summary: 'Repair presence',
        projectId: mockProject.id,
      },
    })
    expect(create).toHaveBeenCalledWith(
      config.organizationId,
      expect.objectContaining({ projectId: mockProject.id })
    )
  })

  it('records a missing Project as a presence degradation even when the caller supplies no warnings', async () => {
    const create = vi
      .spyOn(client.delivery.sessions, 'createOrResume')
      .mockResolvedValue({
        data: null,
        error: { code: 'projects/invalid-request', message: 'Test response' },
      })
    await handleDevelopmentSessionStart(client, config, {
      harnessKey: 'codex',
      trackingWarnings: [],
    })
    expect(create).toHaveBeenCalledWith(
      config.organizationId,
      expect.objectContaining({
        metadata: {
          trackingWarnings: [
            expect.objectContaining({
              code: 'projects/presence-project-missing',
            }),
          ],
        },
      })
    )
  })

  it.each(['codex', 'muse-code', 'claude-code', 'opencode', 'cline', 'cursor'])(
    'resolves a Project key before writing the canonical %s session identity',
    async (harnessKey) => {
      const list = vi.spyOn(client.projects, 'list').mockResolvedValue({
        data: {
          object: 'list',
          data: [mockProject],
          has_more: false,
          total_count: 1,
          url: '/projects',
        },
        error: null,
      })
      vi.spyOn(client.projects, 'retrieve').mockImplementation(
        async (_org, id) =>
          id === mockProject.id
            ? { data: mockProject, error: null }
            : {
                data: null,
                error: {
                  code: 'projects/project-not-found',
                  message: 'IDs only.',
                },
              }
      )
      const create = vi
        .spyOn(client.delivery.sessions, 'createOrResume')
        .mockResolvedValue({
          data: null,
          error: { code: 'projects/invalid-request', message: 'Test response' },
        })
      await handleDevelopmentSessionStart(client, config, {
        harnessKey,
        projectId: mockProject.key,
      })
      expect(client.projects.retrieve).toHaveBeenCalledWith(
        config.organizationId,
        mockProject.id
      )
      expect(list).toHaveBeenCalledWith(config.organizationId, {
        limit: 100,
        includeArchived: true,
      })
      expect(create).toHaveBeenCalledWith(
        config.organizationId,
        expect.objectContaining({ projectId: mockProject.id })
      )
    }
  )

  it('does not write an unbound session when Project key resolution fails', async () => {
    vi.spyOn(client.projects, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [],
        has_more: false,
        total_count: 0,
        url: '/projects',
      },
      error: null,
    })
    const create = vi.spyOn(client.delivery.sessions, 'createOrResume')
    const result = await handleDevelopmentSessionStart(client, config, {
      harnessKey: 'opencode',
      projectId: 'missing',
    })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('projects/project-not-found')
    expect(create).not.toHaveBeenCalled()
  })

  it('issues_list forwards tenant-configured workflow-state keys', async () => {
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
      status: 'ready-for-qa',
    })
    expect(result.isError).toBeUndefined()
  })

  it('issues_list converts ISO updatedSince to seconds and rejects unknown keys', async () => {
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
      updatedSince: Math.floor(Date.parse(isoDate) / 1000),
    })

    listSpy.mockClear()
    const invalid = await handleIssuesList(client, config, { nope: true })
    expect(listSpy).not.toHaveBeenCalled()
    expect(invalid.isError).toBe(true)
  })

  it('issue_get includes comments by default and can skip them', async () => {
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

  it('issue_get warns when the thread exceeds the intake cap', async () => {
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

  it('milestone_get returns member issues and record attachments', async () => {
    const milestone = {
      object: 'projects.milestone' as const,
      id: 'ms_v1',
      tenantId: 'tnt_123',
      projectId: 'prj_console',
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
    vi.spyOn(client.milestones, 'retrieve').mockResolvedValue({
      data: milestone,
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
            resourceType: 'milestone' as const,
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

    const result = await handleMilestoneGet(client, config, {
      milestone: 'ms_v1',
    })

    expect(textOf(result)).toContain('Version 1')
    expect(textOf(result)).toContain('Member issues (1):')
    expect(textOf(result)).toContain('CONSOLE-12')
    expect(textOf(result)).toContain('plan.pdf')
    expect(result.structuredContent).toMatchObject({
      milestone,
      memberIssueTotalCount: 1,
      hasMore: false,
      nextStartingAfter: null,
    })
  })

  it('issue_brief returns the shared formatted brief for a fixture issue', async () => {
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: {
        ...mockIssue,
        milestone: {
          object: 'projects.milestone',
          id: 'ms_brief',
          tenantId: mockIssue.tenantId,
          projectId: mockIssue.projectId,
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
    expect(textOf(result)).toContain('| Milestone | Release readiness |')
    expect(textOf(result)).toContain('## Comments (1)')
    expect(textOf(result)).toContain(
      '- shot.png — image/png, 2 KB — file `file_1`'
    )
    expect(textOf(result)).toContain('record_attachment_get')
  })

  it('issue_brief degrades when a sub-fetch fails', async () => {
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

  it('issue_brief returns the standard not-found error for an unknown ref', async () => {
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: null,
      error: { code: 'projects/issue-not-found', message: 'Issue not found' },
    })

    const result = await handleIssueBrief(client, config, { ref: 'NOPE-1' })

    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('projects/issue-not-found')
  })

  it('issue_create forwards configured type, milestone, custom fields and creator', async () => {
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
      status: 'ready-for-qa',
      typeKey: 'task',
      milestoneId: 'ms_v1',
      customFields: [{ fieldId: 'cf_severity', value: 'high' }],
    })

    expect(createSpy).toHaveBeenCalledWith('org_test_123', {
      title: 'Configurable issue',
      projectId: 'CONSOLE',
      status: 'ready-for-qa',
      typeKey: 'task',
      milestoneId: 'ms_v1',
      customFields: [{ fieldId: 'cf_severity', value: 'high' }],
      creatorUserId: 'usr_default_agent',
    })
  })

  it('issue_create and issue_update forward workKind', async () => {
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

  it('issues_list forwards the workKind filter', async () => {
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
      workKind: ['security'],
    })
  })

  it('issue_update forwards configured structure changes', async () => {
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
      milestoneId: null,
      customFields: [{ fieldId: 'cf_severity', value: 'high' }],
    })

    expect(updateSpy).toHaveBeenCalledWith('org_test_123', 'CONSOLE-12', {
      status: 'ready-for-qa',
      typeKey: 'task',
      milestoneId: null,
      customFields: [{ fieldId: 'cf_severity', value: 'high' }],
    })
  })

  it('issue_comment requires a default user so created comments remain owned', async () => {
    const commentSpy = vi.spyOn(client.comments, 'create')
    vi.spyOn(client.issues, 'retrieve').mockResolvedValue({
      data: mockIssue,
      error: null,
    })
    const missingAuthor = await handleIssueComment(client, config, {
      issue: 'CONSOLE-12',
      body: 'A comment',
    })
    expect(commentSpy).not.toHaveBeenCalled()
    expect(missingAuthor.isError).toBe(true)
    expect(textOf(missingAuthor)).toContain('projects/comment-author-required')

    commentSpy.mockResolvedValueOnce({ data: mockComment, error: null })
    const withUser: Config = { ...config, defaultUserId: 'usr_commenter' }
    const result = await handleIssueComment(client, withUser, {
      issue: 'CONSOLE-12',
      body: 'A comment',
    })
    expect(commentSpy).toHaveBeenCalledWith('org_test_123', 'CONSOLE-12', {
      body: 'A comment',
      authorUserId: 'usr_commenter',
    })
    expect(result.isError).toBeUndefined()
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

  it('issue_comments preserves thread order and validates limits', async () => {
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

  it('issue_comments names the resumed window honestly when more remain', async () => {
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

  it('issue_comments shows no continuation once a resumed window completes', async () => {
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

  it('milestone_get continues member issues through an explicit cursor', async () => {
    vi.spyOn(client.milestones, 'retrieve').mockResolvedValue({
      data: {
        object: 'projects.milestone' as const,
        id: 'ms_v1',
        tenantId: 'tnt_123',
        projectId: 'prj_console',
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

    const result = await handleMilestoneGet(client, config, {
      milestone: 'ms_v1',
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
    const capped = await handleMilestoneGet(client, config, {
      milestone: 'ms_v1',
    })

    expect(textOf(capped)).toContain('More member issues remain.')
    expect(textOf(capped)).toContain('membersStartingAfter: "iss_1000"')
    expect(capped.structuredContent).toMatchObject({
      hasMore: true,
      nextStartingAfter: 'iss_1000',
    })

    listSpy.mockClear()
    await handleMilestoneGet(client, config, {
      milestone: 'ms_v1',
      membersStartingAfter: 'iss_1',
    })
    expect(listSpy).toHaveBeenCalledWith(
      'org_test_123',
      expect.objectContaining({ startingAfter: 'iss_1' })
    )
  })

  it('milestone_get continues truncated attachments with the exact cursor', async () => {
    vi.spyOn(client.milestones, 'retrieve').mockResolvedValue({
      data: {
        object: 'projects.milestone' as const,
        id: 'ms_v1',
        tenantId: 'tnt_123',
        projectId: 'prj_console',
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

    const result = await handleMilestoneGet(client, config, {
      milestone: 'ms_v1',
    })

    expect(textOf(result)).toContain('record_attachments_list {')
    expect(textOf(result)).toContain('cursor: "cursor_ms"')
    expect(result.structuredContent).toMatchObject({
      attachmentNotice: 'Attachment list truncated (entry limit).',
    })
  })

  it('milestone_get reports an attachment failure as unreviewed evidence', async () => {
    vi.spyOn(client.milestones, 'retrieve').mockResolvedValue({
      data: {
        object: 'projects.milestone' as const,
        id: 'ms_v1',
        tenantId: 'tnt_123',
        projectId: 'prj_console',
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

    const result = await handleMilestoneGet(client, config, {
      milestone: 'ms_v1',
    })

    expect(result.isError).toBeUndefined()
    expect(textOf(result)).toContain('Attachment evidence is unreviewed.')
    expect(textOf(result)).toContain(
      'Reason: projects/record-attachment-unavailable'
    )
  })

  it('issue_brief carries the exact comment continuation call', async () => {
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

  it('issue_brief reports an attachment failure as unreviewed evidence', async () => {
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

  it('issue_brief carries truncated evidence continuations with cursors', async () => {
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
    expect(text).toContain('record_attachments_list {')
    expect(text).toContain('cursor: "cursor_brief"')
    expect(text).toContain('includeComments: true,')
  })

  it('workspace_get derives open issue filters from configured state categories', async () => {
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

  it('project_create and project_update forward project default work item type', async () => {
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

  it('project_get resolves a project key before retrieval', async () => {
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

  it('projects_list forwards project filters', async () => {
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
