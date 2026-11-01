import { beforeEach, describe, expect, it, vi } from 'vitest'

const { tenants, repository, issues, time, db, comments, code } = vi.hoisted(
  () => ({
    db: {
      prisma: {
        externalWorkItemLink: { findFirst: vi.fn() },
        externalCommentLink: { findFirst: vi.fn() },
        goal: { findFirst: vi.fn(), create: vi.fn() },
        gitHubUserLink: { findMany: vi.fn() },
      },
    },
    comments: { createImportedCommentWithLink: vi.fn() },
    code: { resolveUserByGitHubId: vi.fn() },
    tenants: { resolveTenant: vi.fn() },
    repository: {
      listJobs: vi.fn(),
      retrieveJob: vi.fn(),
      createJob: vi.fn(),
      updateJob: vi.fn(),
      createJobRows: vi.fn(),
      listJobRows: vi.fn(),
      updateJobRow: vi.fn(),
    },
    issues: {
      create: vi.fn(),
      resolveIssue: vi.fn(),
      retrieveIssueForIntegration: vi.fn(),
      updateIssueForIntegration: vi.fn(),
    },
    time: { createTimeEntry: vi.fn() },
  })
)

vi.mock('../../tenants/index.js', () => tenants)
vi.mock('../imports.repository.js', () => repository)
vi.mock('../../issues/index.js', () => issues)
vi.mock('../../time/index.js', () => time)
vi.mock('../../../db/index.js', () => db)
vi.mock('../../comments/index.js', () => comments)
vi.mock('../../code/index.js', () => code)

const service = await import('../imports.service.js')

const tenant = { id: 'prjten_1', organizationId: 'org_1' }

function jobRow(overrides = {}) {
  return {
    id: 'impj_1',
    tenantId: tenant.id,
    source: 'csv',
    projectId: 'prj_1',
    status: 'preview',
    rowCount: 1,
    successCount: 0,
    failureCount: 0,
    contentHash: 'hash',
    bundle: { rows: [] },
    preview: { rows: [], notes: [] },
    unmappedFields: [],
    createdAt: 1000n,
    updatedAt: 1000n,
    ...overrides,
  }
}

function persistedRow(overrides = {}) {
  return {
    id: 'impr_1',
    tenantId: tenant.id,
    jobId: 'impj_1',
    rowIndex: 0,
    kind: 'work-item',
    status: 'pending',
    externalRef: null,
    createdId: null,
    error: null,
    createdAt: 1000n,
    updatedAt: 1000n,
    ...overrides,
  }
}

beforeEach(() => {
  vi.clearAllMocks()
  tenants.resolveTenant.mockResolvedValue(tenant)
})

describe('createJob', () => {
  it('returns tenant-not-found for unknown organizations', async () => {
    tenants.resolveTenant.mockResolvedValueOnce(null)
    const result = await service.createJob('org_missing', {
      source: 'csv',
      content: 'title\nShip\n',
    })
    expect(result.error?.code).toBe('projects/tenant-not-found')
  })

  it('rejects payloads over five megabytes', async () => {
    const result = await service.createJob('org_1', {
      source: 'csv',
      content: `title\n${'a'.repeat(6 * 1024 * 1024)}\n`,
    })
    expect(result.error?.code).toBe('projects/import-too-large')
    expect(repository.createJob).not.toHaveBeenCalled()
  })

  it('rejects unparseable payloads', async () => {
    const result = await service.createJob('org_1', {
      source: 'csv',
      content: 'title\n"unclosed\n',
    })
    expect(result.error?.code).toBe('projects/import-parse-failed')
  })

  it('builds a preview with per-row errors and unmapped fields', async () => {
    repository.createJob.mockImplementationOnce(
      async (data: { preview: unknown; unmappedFields: unknown }) =>
        jobRow({ preview: data.preview, unmappedFields: data.unmappedFields })
    )
    const result = await service.createJob('org_1', {
      source: 'csv',
      content: 'title,Sprint\nShip,S12\n,No title\n',
    })
    expect(result.error).toBeNull()
    const job = result.data as {
      rowCount: number
      unmappedFields: string[]
      preview: Array<{ valid: boolean; errors: string[] }>
      notes: string[]
    }
    expect(job.rowCount).toBe(1)
    expect(job.unmappedFields).toEqual(['Sprint'])
    expect(job.preview).toHaveLength(1)
    const statuses = repository.createJobRows.mock.calls[0]?.[0] as Array<{
      status: string
    }>
    expect(statuses.map((row) => row.status)).toEqual(['pending'])
  })

  it('marks invalid rows so commit skips them', async () => {
    repository.createJob.mockImplementationOnce(
      async (data: { preview: unknown }) => jobRow({ preview: data.preview })
    )
    const result = await service.createJob('org_1', {
      source: 'csv',
      content: 'title,status\nShip,!!! nope !!!\n',
    })
    expect(result.error).toBeNull()
    const statuses = repository.createJobRows.mock.calls[0]?.[0] as Array<{
      status: string
    }>
    expect(statuses.map((row) => row.status)).toEqual(['invalid'])
  })

  it('routes each source to its mapper', async () => {
    repository.createJob.mockImplementationOnce(
      async (data: { bundle: { rows: unknown[] } }) =>
        jobRow({ bundle: data.bundle })
    )
    const result = await service.createJob('org_1', {
      source: 'trello-json',
      content: JSON.stringify({
        lists: [],
        cards: [
          {
            id: 'c1',
            name: 'Ship',
            desc: '',
            closed: false,
            idList: 'l1',
            labels: [],
          },
        ],
      }),
    })
    expect(result.error).toBeNull()
    expect(
      (repository.createJob.mock.calls[0]?.[0] as { source: string }).source
    ).toBe('trello-json')
  })
})

describe('commitJob', () => {
  const bundle = {
    rows: [
      {
        kind: 'work-item',
        workItem: { title: 'Ship it', labels: ['launch'] },
      },
    ],
  }

  it('rejects unknown jobs', async () => {
    repository.retrieveJob.mockResolvedValueOnce(null)
    const result = await service.commitJob('org_1', 'impj_missing')
    expect(result.error?.code).toBe('projects/import-job-not-found')
  })

  it('rejects jobs that are not committable', async () => {
    repository.retrieveJob.mockResolvedValueOnce(
      jobRow({ status: 'committed' })
    )
    const result = await service.commitJob('org_1', 'impj_1')
    expect(result.error?.code).toBe('projects/import-job-not-ready')
  })

  it('commits rows through the issues service in batches', async () => {
    repository.retrieveJob.mockResolvedValueOnce(jobRow({ bundle }))
    repository.listJobRows.mockResolvedValueOnce([persistedRow()])
    issues.create.mockResolvedValueOnce({
      data: { id: 'iss_new' },
      error: null,
    })
    repository.updateJob.mockImplementation(async (_id: string, data: object) =>
      jobRow(data)
    )
    const result = await service.commitJob('org_1', 'impj_1')
    expect(result.error).toBeNull()
    expect(issues.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        projectId: 'prj_1',
        title: 'Ship it',
        labelIds: ['launch'],
      }),
      undefined
    )
    expect(repository.updateJobRow).toHaveBeenCalledWith(
      'impr_1',
      expect.objectContaining({ status: 'succeeded', createdId: 'iss_new' })
    )
    expect(result.data?.status).toBe('committed')
  })

  it('records per-row failures and stays resumable', async () => {
    const twoRows = {
      rows: [
        { kind: 'work-item', workItem: { title: 'Good' } },
        { kind: 'work-item', workItem: { title: 'Bad' } },
      ],
    }
    repository.retrieveJob.mockResolvedValueOnce(
      jobRow({ bundle: twoRows, rowCount: 2 })
    )
    repository.listJobRows.mockResolvedValueOnce([
      persistedRow({ id: 'impr_a', rowIndex: 0 }),
      persistedRow({ id: 'impr_b', rowIndex: 1 }),
    ])
    issues.create.mockResolvedValueOnce({ data: { id: 'iss_a' }, error: null })
    issues.create.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/invalid-request',
        message: 'Bad',
        httpStatus: 400,
      },
    })
    repository.updateJob.mockImplementation(async (_id: string, data: object) =>
      jobRow(data)
    )
    const first = await service.commitJob('org_1', 'impj_1')
    expect(first.data?.status).toBe('partial')

    repository.retrieveJob.mockResolvedValueOnce(
      jobRow({
        bundle: twoRows,
        rowCount: 2,
        status: 'partial',
        successCount: 1,
        failureCount: 1,
      })
    )
    repository.listJobRows.mockResolvedValueOnce([
      persistedRow({
        id: 'impr_a',
        rowIndex: 0,
        status: 'succeeded',
        createdId: 'iss_a',
      }),
      persistedRow({ id: 'impr_b', rowIndex: 1, status: 'failed' }),
    ])
    issues.create.mockResolvedValueOnce({ data: { id: 'iss_b' }, error: null })
    repository.updateJob.mockImplementation(async (_id: string, data: object) =>
      jobRow({ ...data, status: 'committed' })
    )
    const second = await service.commitJob('org_1', 'impj_1')
    expect(second.data?.status).toBe('committed')
    const createdTitles = issues.create.mock.calls.map(
      (call) => (call[1] as { title: string }).title
    )
    expect(createdTitles.filter((title) => title === 'Good')).toHaveLength(1)
  })

  it('commits time entries through the time service', async () => {
    const timeBundle = {
      rows: [
        {
          kind: 'time-entry',
          timeEntry: {
            userId: 'usr_1',
            startedAt: 1700000000,
            endedAt: 1700003600,
          },
        },
      ],
    }
    repository.retrieveJob.mockResolvedValueOnce(jobRow({ bundle: timeBundle }))
    repository.listJobRows.mockResolvedValueOnce([
      persistedRow({ kind: 'time-entry' }),
    ])
    time.createTimeEntry.mockResolvedValueOnce({
      data: { id: 'tme_1' },
      error: null,
    })
    repository.updateJob.mockImplementation(async (_id: string, data: object) =>
      jobRow(data)
    )
    const result = await service.commitJob('org_1', 'impj_1')
    expect(result.error).toBeNull()
    expect(time.createTimeEntry).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ userId: 'usr_1', projectId: 'prj_1' })
    )
  })

  it('isolates jobs by tenant', async () => {
    tenants.resolveTenant.mockResolvedValueOnce({
      id: 'prjten_other',
      organizationId: 'org_other',
    })
    repository.retrieveJob.mockResolvedValueOnce(null)
    const result = await service.commitJob('org_other', 'impj_1')
    expect(result.error?.code).toBe('projects/import-job-not-found')
    expect(repository.retrieveJob).toHaveBeenCalledWith(
      'prjten_other',
      'impj_1'
    )
    expect(issues.create).not.toHaveBeenCalled()
  })
})

describe('commitJob GitHub re-import', () => {
  const githubBundle = (workItem: object) => ({
    rows: [
      {
        kind: 'work-item',
        workItem: {
          title: 'Remote title',
          githubIssueId: 'gh_1',
          githubIssueNumber: 7,
          githubIssueUrl: 'https://github.com/o/r/issues/7',
          ...workItem,
        },
      },
    ],
  })

  function arrangeJob(workItem: object) {
    repository.retrieveJob.mockResolvedValueOnce(
      jobRow({ bundle: githubBundle(workItem) })
    )
    repository.listJobRows.mockResolvedValueOnce([persistedRow()])
    repository.updateJob.mockImplementation(async (_id: string, data: object) =>
      jobRow(data)
    )
  }

  it('does not overwrite local edits and fills only blank fields and missing comments', async () => {
    arrangeJob({
      description: 'Remote description',
      assigneeUserId: 'usr_remote',
      comments: [
        { githubCommentId: 'c_known', body: 'known', createdAt: 10 },
        { githubCommentId: 'c_new', body: 'new', createdAt: 20 },
      ],
    })
    db.prisma.externalWorkItemLink.findFirst.mockResolvedValueOnce({
      id: 'lnk_1',
      workItemId: 'iss_existing',
    })
    issues.retrieveIssueForIntegration.mockResolvedValueOnce({
      id: 'iss_existing',
      title: 'Locally renamed',
      description: '',
      assigneeUserId: 'usr_local',
    })
    db.prisma.externalCommentLink.findFirst
      .mockResolvedValueOnce({ id: 'ecl_known' })
      .mockResolvedValueOnce(null)
    code.resolveUserByGitHubId.mockResolvedValue(null)

    const result = await service.commitJob('org_1', 'impj_1')

    expect(result.error).toBeNull()
    expect(issues.create).not.toHaveBeenCalled()
    expect(issues.updateIssueForIntegration).toHaveBeenCalledTimes(1)
    const [tenantId, issueId, fill] =
      issues.updateIssueForIntegration.mock.calls[0]
    expect(tenantId).toBe(tenant.id)
    expect(issueId).toBe('iss_existing')
    expect(fill).toEqual(
      expect.objectContaining({ description: 'Remote description' })
    )
    expect(fill).not.toHaveProperty('title')
    expect(fill).not.toHaveProperty('assigneeUserId')
    expect(comments.createImportedCommentWithLink).toHaveBeenCalledTimes(1)
    expect(comments.createImportedCommentWithLink).toHaveBeenCalledWith(
      expect.objectContaining({
        githubCommentId: 'c_new',
        issueId: 'iss_existing',
      })
    )
  })

  it('writes the external link inside the Issue creation transaction', async () => {
    arrangeJob({})
    db.prisma.externalWorkItemLink.findFirst.mockResolvedValueOnce(null)
    issues.create.mockResolvedValueOnce({
      data: { id: 'iss_new' },
      error: null,
    })

    await service.commitJob('org_1', 'impj_1')

    const context = issues.create.mock.calls[0][2]
    expect(context.descriptionProvenance).toBe('untrusted-external')
    expect(context.inCreateTransaction).toBeTypeOf('function')
    const create = vi.fn()
    await context.inCreateTransaction(
      { transactionClient: { externalWorkItemLink: { create } } },
      { id: 'iss_new' }
    )
    expect(create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: tenant.id,
        workItemId: 'iss_new',
        externalId: 'gh_1',
        provider: 'github',
        origin: 'import',
      }),
    })
  })

  it('treats a unique-key loss to a concurrent import as a re-import, not a failure', async () => {
    arrangeJob({})
    db.prisma.externalWorkItemLink.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'lnk_win', workItemId: 'iss_winner' })
    issues.create.mockRejectedValueOnce(
      Object.assign(new Error('unique'), { code: 'P2002' })
    )
    issues.retrieveIssueForIntegration.mockResolvedValueOnce({
      id: 'iss_winner',
      description: 'kept',
      assigneeUserId: 'usr_1',
    })

    const result = await service.commitJob('org_1', 'impj_1')

    expect(result.error).toBeNull()
    expect(repository.updateJobRow).toHaveBeenCalledWith(
      'impr_1',
      expect.objectContaining({ status: 'succeeded', createdId: 'iss_winner' })
    )
  })

  it('resolves unmapped assignees by GitHub account id, never by login', async () => {
    arrangeJob({
      unmappedAssignees: [{ githubUserId: '4242', login: 'octocat' }],
    })
    db.prisma.externalWorkItemLink.findFirst.mockResolvedValueOnce(null)
    code.resolveUserByGitHubId.mockResolvedValueOnce('usr_mapped')
    issues.create.mockResolvedValueOnce({
      data: { id: 'iss_new' },
      error: null,
    })

    await service.commitJob('org_1', 'impj_1')

    expect(code.resolveUserByGitHubId).toHaveBeenCalledWith(tenant.id, '4242')
    expect(code.resolveUserByGitHubId).not.toHaveBeenCalledWith(
      tenant.id,
      'octocat'
    )
    expect(issues.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ assigneeUserId: 'usr_mapped' }),
      expect.anything()
    )
  })
})
