import type {
  Issue,
  IssueList,
  Project,
  RecordAttachment,
  Verification,
} from '@876/projects/contracts'
import type { Discussion, DiscussionPost } from '@876/projects'
import { afterEach, describe, expect, it } from 'vitest'

import {
  appendErrorDetails,
  setIdentityNote,
  formatComment,
  formatDate,
  formatDiscussion,
  formatDiscussionList,
  formatDiscussionPosts,
  formatIssue,
  formatIssueLine,
  formatIssueList,
  formatProject,
  formatRecordAttachment,
  formatRecordAttachmentList,
  formatVerification,
  toolError,
  withToolErrorBoundary,
  type ToolResult,
} from './format.js'

/** Narrows the SDK's content union to the text block these tools always emit. */
function textOf(result: ToolResult, index = 0): string {
  const block = result.content[index]
  if (!block || block.type !== 'text')
    throw new Error(`expected a text content block at ${index}`)
  return block.text
}

const sampleType = {
  object: 'projects.work-item-type' as const,
  id: 'wit_task',
  tenantId: 'tnt_123',
  key: 'task',
  name: 'Task',
  iconKey: 'circle-check',
  color: '#3b82f6',
  hierarchyLevel: 1,
  description: null,
  isDefault: true,
  position: 0,
  revision: 0,
  archivedAt: null,
  createdAt: 1788400000,
  updatedAt: 1788400000,
}

const sampleState = {
  object: 'projects.workflow-state' as const,
  id: 'wfs_progress',
  tenantId: 'tnt_123',
  key: 'in-progress',
  name: 'In Progress',
  category: 'started',
  color: '#3b82f6',
  description: null,
  isDefault: false,
  position: 2,
  revision: 0,
  archivedAt: null,
  createdAt: 1788400000,
  updatedAt: 1788400000,
}

const sampleIssue: Issue = {
  object: 'projects.issue',
  id: 'iss_123',
  tenantId: 'tnt_123',
  projectId: 'prj_123',
  projectKey: 'CONSOLE',
  number: 12,
  identifier: 'CONSOLE-12',
  title: 'Fix workspace detail 404s',
  description: 'Detailed description here',
  status: 'in-progress',
  typeKey: 'task',
  type: sampleType,
  state: sampleState,
  goal: null,
  taskListId: null,
  cycleId: null,
  customFields: [],
  priority: 'high',
  assigneeUserId: 'user_2kL9',
  creatorUserId: 'user_creator',
  parentIssueId: null,
  estimate: 3,
  dueDate: 1788480000,
  plannedStartDate: null,
  plannedFinishDate: null,
  plannedDurationMinutes: null,
  percentComplete: null,
  blocked: false,
  relationCount: 0,
  dependencyCount: 0,
  position: 1,
  revision: 0,
  labels: [
    {
      object: 'projects.label',
      id: 'lbl_1',
      tenantId: 'tnt_123',
      name: 'bug',
      color: '#e11d48',
      description: null,
      parentId: null,
      isGroup: false,
      createdAt: 1788400000,
      updatedAt: 1788400000,
    },
  ],
  commentCount: 4,
  subIssueCount: 0,
  startedAt: 1788400000,
  completedAt: null,
  canceledAt: null,
  createdAt: 1788400000,
  updatedAt: 1788450000,
}

describe('format', () => {
  it('an issue line contains the identifier, status, priority and title', () => {
    const line = formatIssueLine(sampleIssue)
    expect(line).toContain('CONSOLE-12')
    expect(line).toContain('in-progress')
    expect(line).toContain('high')
    expect(line).toContain('Fix workspace detail 404s')
    expect(line).toContain('@user_2kL9')
    expect(line).toContain('#bug')
  })

  it('a list with has_more: true says more results are available', () => {
    const issueList: IssueList = {
      object: 'list',
      data: [sampleIssue],
      has_more: true,
      total_count: 42,
      url: '/v1/organizations/org_test/issues',
    }
    const output = formatIssueList(issueList)
    expect(output).toContain(
      '1 issue (more available — raise limit or narrow the filter):'
    )
    expect(output).toContain('CONSOLE-12')
  })

  it('a null/absent field is omitted rather than printed as null', () => {
    const minimalIssue: Issue = {
      object: 'projects.issue',
      id: 'iss_min',
      tenantId: 'tnt_123',
      projectId: 'prj_123',
      projectKey: 'CONSOLE',
      number: 1,
      identifier: 'CONSOLE-1',
      title: 'Minimal issue',
      description: null,
      status: 'ready-for-qa',
      typeKey: 'task',
      type: sampleType,
      state: {
        ...sampleState,
        id: 'wfs_ready',
        key: 'ready-for-qa',
        name: 'Ready for QA',
      },
      goal: null,
      taskListId: null,
      cycleId: null,
      customFields: [],
      priority: 'none',
      assigneeUserId: null,
      creatorUserId: null,
      parentIssueId: null,
      estimate: null,
      dueDate: null,
      plannedStartDate: null,
      plannedFinishDate: null,
      plannedDurationMinutes: null,
      percentComplete: null,
      blocked: false,
      relationCount: 0,
      dependencyCount: 0,
      position: 0,
      revision: 0,
      labels: [],
      commentCount: 0,
      subIssueCount: 0,
      startedAt: null,
      completedAt: null,
      canceledAt: null,
      createdAt: 1788400000,
      updatedAt: 1788400000,
    }

    const output = formatIssue(minimalIssue)
    expect(output).not.toContain('null')
    expect(output).not.toContain('Work kind:')
    expect(output).not.toContain('Assignee:')
    expect(output).not.toContain('Creator:')
    expect(output).not.toContain('Parent:')
    expect(output).not.toContain('Estimate:')
    expect(output).not.toContain('Due Date:')
    expect(output).not.toContain('Description:')
    expect(output).toContain('CONSOLE-1: Minimal issue')
    expect(output).toContain('Status: ready-for-qa')
    expect(output).toContain('Priority: none')
    expect(output).toContain('Comments: 0')
  })

  it('a set work kind renders as a Work kind line', () => {
    const output = formatIssue({ ...sampleIssue, workKind: 'security' })
    expect(output).toContain('Work kind: security')
  })

  it('a Unix-seconds timestamp renders as an ISO date', () => {
    const isoDate = formatDate(1788480000)
    expect(isoDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(isoDate).toBe('2026-09-04')

    const issueOutput = formatIssue(sampleIssue)
    expect(issueOutput).toContain('Due Date: 2026-09-04')
    expect(issueOutput).not.toContain('1788480000')
  })

  it('delimits untrusted external issue descriptions with delimitUntrustedExternal', () => {
    const untrustedIssue: Issue = {
      ...sampleIssue,
      descriptionProvenance: 'untrusted-external',
      description: 'External GitHub issue description',
    }
    const output = formatIssue(untrustedIssue)
    expect(output).toContain(
      'Description:\n<<<untrusted-external>>>\nExternal GitHub issue description\n<<<end-untrusted-external>>>'
    )
  })

  it('delimits untrusted external comment body with delimitUntrustedExternal', () => {
    const output = formatComment({
      object: 'projects.comment',
      id: 'cmt_1',
      tenantId: 'tnt_123',
      issueId: 'iss_1',
      authorUserId: null,
      actorType: 'untrusted-external',
      body: 'External GitHub comment text',
      createdAt: 1788400000,
      updatedAt: 1788400000,
    })
    expect(output).toContain(
      '<<<untrusted-external>>>\nExternal GitHub comment text\n<<<end-untrusted-external>>>'
    )
  })

  it('toolError produces isError: true carrying code and message', () => {
    const result = toolError(
      'projects/issue-not-found',
      'Issue CONSOLE-99 was not found'
    )
    expect(result.isError).toBe(true)
    expect(result.content).toHaveLength(1)
    expect(textOf(result)).toBe(
      'Error [projects/issue-not-found]: Issue CONSOLE-99 was not found'
    )
  })

  it('prints one exact block line per incomplete document and preserves the registered error', () => {
    const error = {
      code: 'projects/planning-incomplete',
      message: 'The plan or brief is missing required sections.',
      details: {
        documents: [
          {
            document: 'plan.md',
            missingSections: ['Current evidence', 'Resume guide'],
          },
          { document: 'briefs/01-work.md', missingSections: ['Scope'] },
        ],
      },
    }
    const result = toolError(error)
    expect(result.isError).toBe(true)
    expect(result.structuredContent).toEqual({ error })
    expect(textOf(result)).toBe(
      [
        'Error [projects/planning-incomplete]: The plan or brief is missing required sections.',
        'Missing sections in plan.md: Current evidence, Resume guide. Not saved. Add them and try again.',
        'Missing sections in briefs/01-work.md: Scope. Not saved. Add them and try again.',
      ].join('\n')
    )
  })

  it.each([
    undefined,
    { documents: [{ document: 'plan.md', missingSections: 1 }] },
  ])(
    'keeps the error usable when completeness details are invalid: %j',
    (details) => {
      const error = {
        code: 'projects/planning-incomplete',
        message: 'The plan or brief is missing required sections.',
        details,
      }
      const result = toolError(error)
      expect(result.isError).toBe(true)
      expect(textOf(result)).toBe(
        'Error [projects/planning-incomplete]: The plan or brief is missing required sections.'
      )
    }
  )

  it('preserves a field-specific hierarchy error', () => {
    const result = toolError({
      code: 'projects/issue-parent-type-invalid',
      message:
        'parentIssue must have a higher hierarchy level than the child issue.',
      param: 'parentIssue',
    })
    expect(result.structuredContent).toMatchObject({
      error: {
        param: 'parentIssue',
        message: expect.stringContaining('hierarchy'),
      },
    })
  })

  it('formatProject omits null fields and renders dates as ISO dates', () => {
    const project: Project = {
      object: 'projects.project',
      id: 'prj_1',
      tenantId: 'tnt_1',
      name: 'Console App',
      key: 'CONSOLE',
      slug: 'console-app',
      description: null,
      leadUserId: null,
      leadMembershipId: null,
      visibility: 'organization',
      priority: 'none',
      startDatePrecision: 'day',
      targetDatePrecision: 'day',
      revision: 0,
      status: 'active',
      health: 'on-track',
      updateCadence: 'off',
      updateStale: false,
      nextUpdateDue: null,
      startDate: null,
      targetDate: 1788480000,
      nextIssueNumber: 13,
      customerId: null,
      defaultWorkItemTypeId: 'wit_task',
      position: 0,
      archivedAt: null,
      createdAt: 1788400000,
      updatedAt: 1788400000,
      memberCount: 5,
      customFields: [],
    }

    const output = formatProject(project)
    expect(output).not.toContain('null')
    expect(output).not.toContain('Lead:')
    expect(output).not.toContain('Start Date:')
    expect(output).toContain('CONSOLE: Console App')
    expect(output).toContain('ID: prj_1')
    expect(output).toContain('Status: active')
    expect(output).toContain('Health: on-track')
    expect(output).toContain('Target Date: 2026-09-04')
    expect(output).toContain('Members: 5')
    expect(output).toContain('Next Issue Number: 13')
  })
})

describe('delivery formatters expose ids', () => {
  it('prints the run id so later delivery calls can reference the run', async () => {
    const { formatRun } = await import('./format.js')
    const text = formatRun({
      id: 'imprun_abc',
      number: 3,
      title: 'Taxonomy',
      status: 'proposed',
      strategy: 'delegated',
    } as unknown as Parameters<typeof formatRun>[0])

    expect(text).toBe('#3 Taxonomy [proposed] (delegated) (ID: imprun_abc)')
  })

  it('prints the brief and execution ids', async () => {
    const { formatBrief, formatExecution } = await import('./format.js')
    const brief = formatBrief({
      id: 'impbrf_1',
      key: 'taxonomy',
      title: 'Taxonomy import',
      status: 'ready',
    } as unknown as Parameters<typeof formatBrief>[0])
    const execution = formatExecution({
      id: 'agx_1',
      role: 'implementer',
      status: 'running',
      modelKey: 'gpt-6-sol',
      routeKey: 'native',
      reportResult: null,
    } as unknown as Parameters<typeof formatExecution>[0])

    expect(brief).toBe('[ready] taxonomy — Taxonomy import (ID: impbrf_1)')
    expect(execution).toBe(
      'implementer [running] gpt-6-sol via native (ID: agx_1)'
    )
  })
})

describe('execution report formatters', () => {
  const header =
    '[final] implementation Phase report (success) (ID: exrep_1, seq 2)'
  const base = {
    id: 'exrep_1',
    sequence: 2,
    kind: 'implementation',
    status: 'final',
    result: 'success',
    title: 'Phase report',
    summary: 'Built the thing.',
  }

  it('prints the summary and full body of a full report', async () => {
    const { formatExecutionReport } = await import('./format.js')
    const text = formatExecutionReport({
      ...base,
      bodyMarkdown: '## Changes\n\n- one\n- two',
    } as unknown as Parameters<typeof formatExecutionReport>[0])

    expect(text).toBe(
      `${header}\n\nBuilt the thing.\n\n## Changes\n\n- one\n- two`
    )
  })

  it('keeps summaries and list entries to one header line each', async () => {
    const { formatExecutionReport, formatExecutionReportList } =
      await import('./format.js')
    const summary = { ...base, issueIdentifier: 'PROJ-1' }
    const second = { ...base, id: 'exrep_2', sequence: 3, title: 'Second' }

    expect(
      formatExecutionReport(
        summary as unknown as Parameters<typeof formatExecutionReport>[0]
      )
    ).toBe(header)
    expect(
      formatExecutionReportList({
        data: [summary, second],
      } as unknown as Parameters<typeof formatExecutionReportList>[0])
    ).toBe(
      `${header}\n[final] implementation Second (success) (ID: exrep_2, seq 3)`
    )
  })
})

describe('intake evidence formatters', () => {
  const sampleDiscussion: Discussion = {
    object: 'projects.discussion',
    id: 'dsc_1',
    tenantId: 'tnt_123',
    projectId: 'prj_console',
    title: 'Launch readiness',
    body: 'Are we ready?',
    pinned: true,
    locked: false,
    clientVisible: false,
    authorUserId: 'usr_author',
    postCount: 3,
    createdAt: 1788400000,
    updatedAt: 1788400000,
  }

  const samplePost: DiscussionPost = {
    object: 'projects.discussion-post',
    id: 'dpt_1',
    tenantId: 'tnt_123',
    discussionId: 'dsc_1',
    authorUserId: 'usr_author',
    body: 'Ready.',
    editCount: 0,
    createdAt: 1788400000,
    updatedAt: 1788400000,
  }

  const sampleAttachment: RecordAttachment = {
    object: 'projects.record-attachment',
    linkId: 'rlink_1',
    fileId: 'file_1',
    resourceType: 'issue',
    resourceId: 'iss_123',
    name: 'shot.png',
    contentType: 'image/png',
    sizeBytes: 2048,
    status: 'ready',
    inspectability: 'inspectable',
    addedByUserId: 'usr_1',
    createdAt: 1788400000,
  }

  it('renders a discussion with flags, author, and body', () => {
    const output = formatDiscussion(sampleDiscussion)
    expect(output).toContain('dsc_1 — Launch readiness')
    expect(output).toContain('Replies: 3 (pinned)')
    expect(output).toContain('@usr_author')
    expect(output).toContain('Are we ready?')
  })

  it('renders an empty discussion list as zero found', () => {
    expect(formatDiscussionList([])).toBe('0 posts found.')
  })

  it('renders discussion list rows with post counts and flags', () => {
    const output = formatDiscussionList([
      sampleDiscussion,
      { ...sampleDiscussion, id: 'dsc_2', pinned: false },
    ])
    expect(output).toContain('2 posts:')
    expect(output).toContain('dsc_1 — Launch readiness (3 replies) [pinned]')
    expect(output).toContain('dsc_2 — Launch readiness (3 replies)')
  })

  it('renders discussion posts oldest-first style', () => {
    const output = formatDiscussionPosts([samplePost])
    expect(output).toContain('Replies:')
    expect(output).toContain('Reply on dsc_1')
    expect(output).toContain('Ready.')
  })

  it('renders an attachment with its file id for retrieval', () => {
    expect(formatRecordAttachment(sampleAttachment)).toBe(
      '- shot.png — image/png, 2 KB — file `file_1`'
    )
  })

  it('flags a non-ready attachment instead of hiding it', () => {
    expect(
      formatRecordAttachment({
        ...sampleAttachment,
        status: 'pending',
        inspectability: 'not-ready',
      })
    ).toContain('[not-ready]')
  })

  it('flags an unsupported type on the row itself', () => {
    expect(
      formatRecordAttachment({
        ...sampleAttachment,
        contentType: 'application/pdf',
        inspectability: 'unsupported-type',
      })
    ).toContain('[unsupported-type]')
  })

  it('renders attachment lists with groups, gaps, and the fetch hint', () => {
    const output = formatRecordAttachmentList({
      attachments: [sampleAttachment],
      commentAttachments: [
        { commentId: 'cmt_3', attachments: [sampleAttachment] },
      ],
      unavailableCount: 1,
    })
    expect(output).toContain('- shot.png — image/png, 2 KB — file `file_1`')
    expect(output).toContain('[cmt_3]')
    expect(output).toContain('1 attachment unavailable.')
    expect(output).toContain(
      'projects_read resource record_attachment action get'
    )
  })

  it('renders an empty attachment list without dropping the hint', () => {
    const output = formatRecordAttachmentList({
      attachments: [],
      commentAttachments: [],
      unavailableCount: 0,
    })
    expect(output).toContain('0 attachments recorded.')
    expect(output).toContain(
      'projects_read resource record_attachment action get'
    )
  })

  it('formats verification checks with evidence metadata when present', () => {
    const baseCheck: Verification = {
      object: 'projects.verification',
      id: 'verchk_1',
      tenantId: 'tnt_123',
      runId: 'imprun_1',
      subjectType: 'run',
      subjectId: 'imprun_1',
      stepId: null,
      briefId: null,
      executionId: 'agex_1',
      name: 'typecheck',
      kind: 'typecheck',
      level: 'worker',
      command: 'pnpm typecheck',
      status: 'passed',
      summary: 'Clean.',
      testCount: null,
      failureCount: null,
      durationMs: 1200,
      externalUrl: null,
      verifiedAt: 1788400100,
      fingerprint: null,
      machineId: null,
      exitCode: null,
      startedAt: null,
      finishedAt: null,
      toolchain: null,
      outputDigest: null,
      createdAt: 1788400000,
      updatedAt: 1788400100,
    }

    expect(formatVerification(baseCheck)).toBe(
      '[passed] typecheck/worker typecheck (ID: verchk_1)'
    )

    const formatted = formatVerification({
      ...baseCheck,
      exitCode: 0,
      fingerprint: 'sha256:fp_123',
      fresh: false,
      machineId: 'mch_box',
      outputDigest: 'sha256:out_456',
    })
    expect(formatted).toContain('ID: verchk_1')
    expect(formatted).toContain('exitCode=0')
    expect(formatted).toContain('fingerprint=sha256:fp_123')
    expect(formatted).toContain('fresh=false')
    expect(formatted).toContain('machineId=mch_box')
    expect(formatted).toContain('outputDigest=sha256:out_456')
  })

  it('surfaces param, description, and validation issues without duplicating message text', () => {
    const result = toolError({
      code: 'validation/invalid-arguments',
      message: 'Request validation failed',
      param: 'tasks.0.workerExecutionIds',
      description: 'Expected execution id',
      details: {
        issues: [
          {
            param: 'tasks.0.workerExecutionIds',
            message: 'Expected execution id',
          },
          { param: 'stage', message: 'Invalid stage value' },
          { path: 'note', message: 'Too long' },
        ],
      },
    })
    expect(textOf(result)).toBe(
      [
        'Error [validation/invalid-arguments]: Request validation failed',
        'Field: tasks.0.workerExecutionIds — Expected execution id',
        'stage: Invalid stage value',
        'note: Too long',
      ].join('\n')
    )

    expect(
      appendErrorDetails(
        'Invalid tasks.0.workerExecutionIds: Expected execution id',
        {
          param: 'tasks.0.workerExecutionIds',
          description: 'Expected execution id',
        },
        '; '
      )
    ).toBe('Invalid tasks.0.workerExecutionIds: Expected execution id')
  })

  it('forwards ServerContext extra arguments through withToolErrorBoundary', async () => {
    const wrapped = withToolErrorBoundary(
      async (input: { ok: boolean }, extra: { traceId: string }) => ({
        isError: false,
        content: [{ type: 'text', text: `${input.ok}:${extra.traceId}` }],
      })
    )
    const result = await wrapped({ ok: true }, { traceId: 'tr_9' })
    expect(textOf(result)).toBe('true:tr_9')
  })
})

describe('identity note', () => {
  afterEach(() => setIdentityNote(undefined))
  const text = (result: ReturnType<typeof toolError>) =>
    (result.content[0] as { text: string }).text

  it('adds the missing-user fix to errors that hide records', () => {
    setIdentityNote('No user. Run eight76 login --user <id>.')
    expect(
      text(toolError({ code: 'agent-sessions/not-found', message: 'Gone.' }))
    ).toContain('Run eight76 login --user <id>.')
    expect(
      text(toolError({ code: 'projects/forbidden', message: 'No.' }))
    ).toContain('eight76 login --user')
  })

  it('leaves unrelated errors and logged-in callers alone', () => {
    setIdentityNote('No user.')
    expect(
      text(toolError({ code: 'validation/invalid-arguments', message: 'Bad.' }))
    ).not.toContain('No user.')
    setIdentityNote(undefined)
    expect(
      text(toolError({ code: 'agent-sessions/not-found', message: 'Gone.' }))
    ).not.toContain('eight76 login')
  })
})
