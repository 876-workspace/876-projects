import type {
  Issue,
  IssueList,
  RecordAttachment,
  Verification,
} from '@876/projects/contracts'
import { afterEach, describe, expect, it } from 'vitest'

import {
  appendErrorDetails,
  setIdentityNote,
  formatComment,
  formatDate,
  formatIssue,
  formatIssueList,
  formatRecordAttachment,
  formatRecordAttachmentList,
  formatVerification,
  toolError,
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
      '1 issue of 42 matches (more available — raise limit or narrow the filter):'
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
})

describe('intake evidence formatters', () => {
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
