import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  tenants,
  repository,
  issues,
  time,
  db,
  comments,
  code,
  linear,
  structure,
  catchup,
  pass2,
  privacy,
} = vi.hoisted(() => ({
  catchup: {
    catchUpLinearIssue: vi.fn(
      async (..._args: unknown[]): Promise<string> => 'unchanged'
    ),
    markLinearIssueSynced: vi.fn(),
  },
  pass2: { runLinearPass2: vi.fn() },
  privacy: {
    findLinearPrivacyWidening: vi.fn(
      async (..._args: unknown[]): Promise<string[]> => []
    ),
  },
  db: {
    prisma: {
      externalWorkItemLink: { findFirst: vi.fn() },
      externalCommentLink: { findFirst: vi.fn() },
      goal: { findFirst: vi.fn(), create: vi.fn() },
      gitHubUserLink: { findMany: vi.fn() },
      team: { findFirst: vi.fn() },
      project: { findFirst: vi.fn() },
      cycle: { findFirst: vi.fn() },
    },
  },
  linear: {
    resolveLinearWorkflowState: vi.fn(),
    resolveVerifiedUserByEmail: vi.fn(),
  },
  structure: {
    findOrCreateGoalByName: vi.fn(),
    cycles: { createCycle: vi.fn() },
  },
  comments: { createImportedCommentWithLink: vi.fn() },
  code: { resolveUserByGitHubId: vi.fn() },
  tenants: { resolveTenant: vi.fn() },
  repository: {
    listJobs: vi.fn(),
    retrieveJob: vi.fn(),
    findLinearFileJob: vi.fn(),
    createJob: vi.fn(),
    updateJob: vi.fn(),
    createJobRows: vi.fn(),
    listJobRows: vi.fn(),
    updateJobRow: vi.fn(),
    updateJobPreview: vi.fn(),
  },
  issues: {
    create: vi.fn(),
    update: vi.fn(),
    restoreImportedHistory: (tx: any, id: string, data: unknown) =>
      tx.issue.update({ where: { id }, data }),
    resolveIssue: vi.fn(),
    importIssueRelation: vi.fn(),
    importIssueDependency: vi.fn(),
    retrieveIssueForIntegration: vi.fn(),
    updateIssueForIntegration: vi.fn(),
  },
  time: { createTimeEntry: vi.fn() },
}))

vi.mock('../../tenants/index.js', () => tenants)
vi.mock('../imports.repository.js', () => repository)
vi.mock('../../issues/index.js', () => issues)
vi.mock('../../time/index.js', () => time)
vi.mock('../../../db/index.js', () => db)
vi.mock('../../comments/index.js', () => comments)
vi.mock('../../code/index.js', () => code)
vi.mock('../linear-resolve.js', () => linear)
vi.mock('../linear-catchup.js', () => catchup)
vi.mock('../linear-pass2.js', () => pass2)
vi.mock('../linear-privacy.js', () => privacy)
vi.mock('../../work-structure/index.js', () => structure)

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
  it('reports the number of rows for each unmatched Linear Team', async () => {
    repository.findLinearFileJob.mockResolvedValueOnce(null)
    db.prisma.team.findFirst.mockResolvedValueOnce(null)
    repository.createJob.mockImplementationOnce(
      async (data: { preview: unknown }) => jobRow({ preview: data.preview })
    )
    const result = await service.createJob('org_1', {
      source: 'linear-csv',
      content: 'ID,Team,Title\nENG-1,ENG,One\nENG-2,ENG,Two\n',
    })
    expect(result.data?.notes).toContain("Unmatched Team 'ENG': 2 row(s).")
  })

  it('returns the existing job when a Linear file is uploaded again', async () => {
    const existing = jobRow({ source: 'linear-csv', status: 'committed' })
    repository.findLinearFileJob.mockResolvedValueOnce(existing)
    const result = await service.createJob('org_1', {
      source: 'linear-csv',
      content: 'ID,Title\nENG-1,Ship\n',
      projectId: 'prj_1',
    })
    expect(result.data?.id).toBe(existing.id)
    expect(result.data?.status).toBe('committed')
    expect(repository.findLinearFileJob).toHaveBeenCalledWith(
      tenant.id,
      'prj_1',
      expect.stringMatching(/^[a-f0-9]{64}$/)
    )
    expect(repository.createJob).not.toHaveBeenCalled()
  })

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
      { createSource: 'import' }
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

describe('commitJob Linear Team matching', () => {
  function arrangeJob() {
    repository.retrieveJob.mockResolvedValueOnce(
      jobRow({
        source: 'linear-csv',
        bundle: {
          rows: [
            {
              kind: 'work-item',
              workItem: { title: 'Ship', linear: { teamKey: 'ENG' } },
            },
          ],
        },
      })
    )
    repository.listJobRows.mockResolvedValueOnce([persistedRow()])
    repository.updateJob.mockImplementation(async (_id: string, data: object) =>
      jobRow(data)
    )
  }

  it('passes a matched active Team to issue creation', async () => {
    arrangeJob()
    db.prisma.team.findFirst.mockResolvedValueOnce({ id: 'team_eng' })
    issues.create.mockResolvedValueOnce({
      data: { id: 'iss_new' },
      error: null,
    })
    await service.commitJob('org_1', 'impj_1')
    expect(issues.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ teamId: 'team_eng' }),
      { createSource: 'import' }
    )
  })

  it('reports an unmatched Team rather than assigning a different Team', async () => {
    arrangeJob()
    db.prisma.team.findFirst.mockResolvedValueOnce(null)
    await service.commitJob('org_1', 'impj_1')
    expect(issues.create).not.toHaveBeenCalled()
    expect(repository.updateJobRow).toHaveBeenCalledWith(
      'impr_1',
      expect.objectContaining({ status: 'failed' })
    )
  })
})

describe('commitJob Linear source identity', () => {
  function arrangeLinear() {
    repository.retrieveJob.mockResolvedValueOnce(
      jobRow({
        source: 'linear-csv',
        bundle: {
          rows: [
            {
              kind: 'work-item',
              workItem: {
                title: 'Ship',
                externalRef: 'ENG-42',
                linear: {
                  teamKey: null,
                  sourceUrl: 'https://linear.app/acme/issue/ENG-42',
                },
              },
            },
          ],
        },
      })
    )
    repository.listJobRows.mockResolvedValueOnce([persistedRow()])
    repository.updateJob.mockImplementation(async (_id: string, data: object) =>
      jobRow(data)
    )
  }

  it('creates the identifier alias and source link in the issue transaction', async () => {
    arrangeLinear()
    db.prisma.externalWorkItemLink.findFirst.mockResolvedValueOnce(null)
    issues.resolveIssue.mockResolvedValueOnce(null)
    const aliasCreate = vi.fn()
    const linkCreate = vi.fn()
    issues.create.mockImplementationOnce(async (_org, _body, context) => {
      await context.inCreateTransaction(
        {
          transactionClient: {
            issueIdentifierAlias: { create: aliasCreate },
            externalWorkItemLink: { create: linkCreate },
          },
        },
        { id: 'iss_new' }
      )
      return { data: { id: 'iss_new' }, error: null }
    })
    await service.commitJob('org_1', 'impj_1')
    expect(aliasCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: tenant.id,
        issueId: 'iss_new',
        identifier: 'ENG-42',
      }),
    })
    expect(linkCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({
        provider: 'linear',
        externalId: 'ENG-42',
        workItemId: 'iss_new',
        url: 'https://linear.app/acme/issue/ENG-42',
      }),
    })
  })

  it('reuses an imported issue when a row is retried', async () => {
    arrangeLinear()
    db.prisma.externalWorkItemLink.findFirst.mockResolvedValueOnce({
      workItemId: 'iss_existing',
    })
    await service.commitJob('org_1', 'impj_1')
    expect(issues.create).not.toHaveBeenCalled()
    expect(repository.updateJobRow).toHaveBeenCalledWith(
      'impr_1',
      expect.objectContaining({
        status: 'succeeded',
        createdId: 'iss_existing',
      })
    )
  })

  it('links a child after the parent row has been created', async () => {
    const row = (
      title: string,
      externalRef: string,
      parentRef: string | null
    ) => ({
      kind: 'work-item',
      workItem: { title, externalRef, linear: { teamKey: null, parentRef } },
    })
    repository.retrieveJob.mockResolvedValueOnce(
      jobRow({
        source: 'linear-csv',
        bundle: {
          rows: [row('Child', 'ENG-2', 'ENG-1'), row('Parent', 'ENG-1', null)],
        },
      })
    )
    repository.listJobRows.mockResolvedValueOnce([
      persistedRow(),
      persistedRow({ id: 'impr_2', rowIndex: 1 }),
    ])
    repository.updateJob.mockImplementation(async (_id: string, data: object) =>
      jobRow(data)
    )
    db.prisma.externalWorkItemLink.findFirst.mockResolvedValue(null)
    issues.resolveIssue
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'iss_parent' })
    issues.create
      .mockResolvedValueOnce({ data: { id: 'iss_child' }, error: null })
      .mockResolvedValueOnce({ data: { id: 'iss_parent' }, error: null })
    issues.update.mockResolvedValueOnce({
      data: { id: 'iss_child' },
      error: null,
    })
    await service.commitJob('org_1', 'impj_1')
    expect(issues.update).toHaveBeenCalledWith('org_1', 'iss_child', {
      parentIssueId: 'iss_parent',
    })
  })

  it('imports relation directions in the second pass and reports unresolved targets', async () => {
    const relations = [
      { type: 'blocks', targetRef: 'ENG-2' },
      { type: 'blocked-by', targetRef: 'ENG-3' },
      { type: 'related', targetRef: 'ENG-4' },
      { type: 'duplicate', targetRef: 'ENG-5' },
      { type: 'duplicated-by', targetRef: 'ENG-6' },
      { type: 'blocks', targetRef: 'ENG-404' },
    ]
    repository.retrieveJob.mockResolvedValueOnce(
      jobRow({
        source: 'linear-csv',
        bundle: {
          rows: [
            {
              kind: 'work-item',
              workItem: { title: 'One', linear: { teamKey: null, relations } },
            },
          ],
        },
      })
    )
    repository.listJobRows.mockResolvedValueOnce([persistedRow()])
    repository.updateJob.mockImplementation(async (_id: string, data: object) =>
      jobRow(data)
    )
    issues.create.mockResolvedValueOnce({ data: { id: 'iss_1' }, error: null })
    issues.resolveIssue.mockImplementation(
      async (_tenant: string, ref: string) =>
        ref === 'ENG-404' ? null : { id: `iss_${ref.split('-')[1]}` }
    )
    const result = await service.commitJob('org_1', 'impj_1')
    expect(issues.importIssueDependency.mock.calls).toEqual([
      [tenant.id, 'iss_1', 'iss_2'],
      [tenant.id, 'iss_3', 'iss_1'],
    ])
    expect(issues.importIssueRelation.mock.calls).toEqual([
      [tenant.id, 'iss_1', 'iss_4', 'relates-to'],
      [tenant.id, 'iss_1', 'iss_5', 'duplicates'],
      [tenant.id, 'iss_6', 'iss_1', 'duplicates'],
    ])
    expect(repository.updateJobRow).toHaveBeenLastCalledWith(
      'impr_1',
      expect.objectContaining({
        status: 'failed',
        createdId: 'iss_1',
        error: expect.objectContaining({
          message: expect.stringContaining('ENG-404'),
        }),
      })
    )
    expect(result.data?.status).toBe('partial')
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

describe('createJob Linear unmatched summary', () => {
  it('lists unmatched states and people with row counts', async () => {
    repository.findLinearFileJob.mockResolvedValueOnce(null)
    db.prisma.team.findFirst.mockResolvedValue({ id: 'team_eng' })
    linear.resolveLinearWorkflowState.mockImplementation(
      async (_t: string, name: string) =>
        name === 'Todo' ? { key: 'todo', matchedBy: 'name' } : null
    )
    linear.resolveVerifiedUserByEmail.mockImplementation(
      async (_o: string, email: string) =>
        email === 'ann@x.io' ? 'usr_ann' : null
    )
    repository.createJob.mockImplementationOnce(
      async (data: { preview: unknown }) => jobRow({ preview: data.preview })
    )
    const result = await service.createJob('org_1', {
      source: 'linear-csv',
      content:
        'ID,Team,Title,Status,Assignee\nENG-1,ENG,A,Todo,ann@x.io\nENG-2,ENG,B,Odd,bob@x.io\nENG-3,ENG,C,Odd,bob@x.io\n',
    })
    expect(result.data?.notes).toContain(
      "Unmatched workflow state 'Odd': 2 row(s)."
    )
    expect(result.data?.notes).toContain(
      "Unmatched person 'bob@x.io': 2 row(s)."
    )
    expect(result.data?.notes.join('\n')).not.toContain('ann@x.io')
  })
})

describe('Linear workspace slug', () => {
  const csv = 'ID,Team,Title\nENG-1,ENG,A\n'
  async function stored(slug?: string) {
    repository.findLinearFileJob.mockResolvedValueOnce(null)
    db.prisma.team.findFirst.mockResolvedValue({ id: 'team_eng' })
    repository.createJob.mockImplementationOnce(
      async (data: { preview: unknown }) => jobRow({ preview: data.preview })
    )
    await service.createJob('org_1', {
      source: 'linear-csv',
      content: csv,
      ...(slug ? { linearWorkspaceSlug: slug } : {}),
    })
    const call = repository.createJob.mock.calls.at(-1)![0] as {
      bundle: {
        rows: Array<{ workItem: { linear: { sourceUrl: string | null } } }>
      }
    }
    return call.bundle.rows[0]!.workItem.linear.sourceUrl
  }

  it('builds a real Linear URL from the slug', async () => {
    expect(await stored('acme')).toBe('https://linear.app/acme/issue/ENG-1')
  })

  it('does not fabricate an https URL without a slug', async () => {
    expect(await stored()).toBeNull()
    expect(service.linearIdentifierOnlyUrl('ENG-1')).toBe(
      'linear://issue/ENG-1'
    )
  })
})

describe('commitJob Linear field resolution', () => {
  const cycleFields = {
    cycleName: 'Cycle 1',
    cycleNumber: '1',
    cycleStart: 1000,
    cycleEnd: 2000,
  }
  function arrange(linearFields: object) {
    repository.retrieveJob.mockResolvedValueOnce(
      jobRow({
        source: 'linear-csv',
        projectId: 'prj_1',
        bundle: {
          rows: [
            {
              kind: 'work-item',
              workItem: {
                title: 'Ship',
                externalRef: 'ENG-9',
                milestoneTitle: null,
                goalName: 'M1',
                linear: { teamKey: null, ...linearFields },
              },
            },
          ],
        },
      })
    )
    repository.listJobRows.mockResolvedValueOnce([persistedRow()])
    repository.updateJob.mockImplementation(async (_id: string, data: object) =>
      jobRow(data)
    )
    db.prisma.externalWorkItemLink.findFirst.mockResolvedValue(null)
    issues.resolveIssue.mockResolvedValue(null)
    structure.findOrCreateGoalByName.mockResolvedValue({
      data: { id: 'goal_1' },
      error: null,
    })
  }

  it('resolves state, assignee, cycle and milestone goal through existing services', async () => {
    arrange({ stateName: 'In Review', assignee: 'ann@x.io', ...cycleFields })
    linear.resolveLinearWorkflowState.mockResolvedValueOnce({
      key: 'in-review',
      matchedBy: 'type',
    })
    linear.resolveVerifiedUserByEmail.mockResolvedValueOnce('usr_ann')
    db.prisma.cycle.findFirst.mockResolvedValueOnce(null)
    structure.cycles.createCycle.mockResolvedValueOnce({
      data: { id: 'cyc_1' },
      error: null,
    })
    issues.create.mockResolvedValueOnce({ data: { id: 'iss_1' }, error: null })
    await service.commitJob('org_1', 'impj_1')
    expect(structure.cycles.createCycle).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        name: 'Cycle 1',
        startsAt: 1000,
        endsAt: 2000,
        projectId: 'prj_1',
      })
    )
    expect(issues.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({
        status: 'in-review',
        assigneeUserId: 'usr_ann',
        cycleId: 'cyc_1',
        goalId: 'goal_1',
      }),
      expect.anything()
    )
  })

  it('reuses an existing cycle with the same name and start', async () => {
    arrange({ ...cycleFields })
    db.prisma.cycle.findFirst.mockResolvedValueOnce({ id: 'cyc_old' })
    issues.create.mockResolvedValueOnce({ data: { id: 'iss_1' }, error: null })
    await service.commitJob('org_1', 'impj_1')
    expect(structure.cycles.createCycle).not.toHaveBeenCalled()
    expect(issues.create).toHaveBeenCalledWith(
      'org_1',
      expect.objectContaining({ cycleId: 'cyc_old' }),
      expect.anything()
    )
  })

  it('reports an unmatched person as a row problem and never creates a user', async () => {
    arrange({ assignee: 'nobody@x.io' })
    linear.resolveVerifiedUserByEmail.mockResolvedValueOnce(null)
    issues.create.mockResolvedValueOnce({ data: { id: 'iss_1' }, error: null })
    await service.commitJob('org_1', 'impj_1')
    const body = issues.create.mock.calls[0]![1]
    expect(body).not.toHaveProperty('assigneeUserId')
    expect(repository.updateJobRow).toHaveBeenCalledWith(
      'impr_1',
      expect.objectContaining({
        status: 'succeeded',
        error: expect.objectContaining({
          message: expect.stringContaining("Unmatched assignee 'nobody@x.io'"),
        }),
      })
    )
  })

  it('fails the row when no workflow state matches', async () => {
    arrange({ stateName: 'Mystery' })
    linear.resolveLinearWorkflowState.mockResolvedValueOnce(null)
    await service.commitJob('org_1', 'impj_1')
    expect(issues.create).not.toHaveBeenCalled()
    expect(repository.updateJobRow).toHaveBeenCalledWith(
      'impr_1',
      expect.objectContaining({ status: 'failed' })
    )
  })

  it('restores creator and Linear dates inside the create transaction', async () => {
    arrange({
      creator: 'ann@x.io',
      createdAt: 100,
      startedAt: 200,
      completedAt: 300,
      canceledAt: null,
    })
    linear.resolveVerifiedUserByEmail.mockResolvedValueOnce('usr_ann')
    const issueUpdate = vi.fn()
    issues.create.mockImplementationOnce(async (_o, _b, context) => {
      await context.inCreateTransaction(
        {
          transactionClient: {
            issue: { update: issueUpdate },
            issueIdentifierAlias: { create: vi.fn() },
            externalWorkItemLink: { create: vi.fn() },
          },
        },
        { id: 'iss_1' }
      )
      return { data: { id: 'iss_1' }, error: null }
    })
    await service.commitJob('org_1', 'impj_1')
    expect(issueUpdate).toHaveBeenCalledWith({
      where: { id: 'iss_1' },
      data: expect.objectContaining({
        createdAt: 100n,
        startedAt: 200n,
        completedAt: 300n,
        creatorUserId: 'usr_ann',
      }),
    })
    expect(issueUpdate.mock.calls[0]![0].data).not.toHaveProperty('canceledAt')
  })
})

describe('commitJob Linear API jobs', () => {
  const refs = {
    teams: [{ id: 'l1', key: 'SEC', name: 'Sec', private: true }],
    projects: [],
    initiatives: [],
    milestones: [],
    users: [],
  }
  const people = [
    {
      linearId: 'u1',
      name: 'Ann',
      email: 'ann@x.io',
      userId: 'user_ann',
      matchedBy: 'email',
    },
  ]
  const row = (ref: string, linear: Record<string, unknown> = {}) => ({
    kind: 'work-item',
    workItem: {
      title: ref,
      externalRef: ref,
      linear: { teamKey: null, ...linear },
    },
  })
  beforeEach(() => {
    // An unconsumed Once value from one test must not leak into the next.
    repository.listJobRows.mockReset()
    repository.retrieveJob.mockReset()
    issues.create.mockReset()
    catchup.catchUpLinearIssue.mockReset()
    catchup.catchUpLinearIssue.mockResolvedValue('unchanged')
    privacy.findLinearPrivacyWidening.mockReset()
    privacy.findLinearPrivacyWidening.mockResolvedValue([])
  })

  function arrangeApi(
    rows: unknown[],
    persisted: unknown[],
    preview: Record<string, unknown> = {}
  ) {
    repository.retrieveJob.mockResolvedValueOnce(
      jobRow({
        source: 'linear-api',
        fetchStatus: 'complete',
        bundle: { rows, linear: refs },
        preview: { rows: [], notes: [], people, ...preview },
      })
    )
    repository.listJobRows.mockResolvedValueOnce(persisted)
    repository.updateJob.mockImplementation(async (_id: string, data: object) =>
      jobRow(data)
    )
  }

  it('blocks the whole import before writing anything when visibility would widen', async () => {
    arrangeApi([row('SEC-1')], [persistedRow({ externalRef: 'SEC-1' })])
    privacy.findLinearPrivacyWidening.mockResolvedValueOnce([
      "Linear Team 'SEC' is private but the matching 876 Team is open.",
    ])
    const result = await service.commitJob('org_1', 'impj_1')
    expect(result.error?.code).toBe('projects/import-privacy-widened')
    expect(result.error?.description).toContain('SEC')
    expect(repository.updateJob).not.toHaveBeenCalled()
    expect(issues.create).not.toHaveBeenCalled()
  })

  it('uses the reviewed people mapping instead of looking the email up again', async () => {
    arrangeApi(
      [
        row('ENG-1', {
          assignee: 'ann@x.io',
          assigneeId: 'u1',
          creator: 'bob@x.io',
          creatorId: 'u9',
        }),
      ],
      [persistedRow({ externalRef: 'ENG-1' })]
    )
    db.prisma.externalWorkItemLink.findFirst.mockResolvedValue(null)
    issues.resolveIssue.mockResolvedValue(null)
    issues.create.mockResolvedValueOnce({ data: { id: 'iss_1' }, error: null })
    await service.commitJob('org_1', 'impj_1')
    expect(issues.create.mock.calls[0]![1]).toMatchObject({
      assigneeUserId: 'user_ann',
    })
    // u9 is not in the mapping, so only that person falls back to the email lookup.
    expect(linear.resolveVerifiedUserByEmail).toHaveBeenCalledTimes(1)
    expect(linear.resolveVerifiedUserByEmail).toHaveBeenCalledWith(
      'org_1',
      'bob@x.io'
    )
  })

  it('writes a reconciliation report with totals and runs pass 2 with the created issues', async () => {
    arrangeApi(
      [
        row('ENG-1', {
          parentRef: 'ENG-9',
          relations: [{ type: 'weird', targetRef: 'ENG-2' }],
        }),
        row('ENG-2'),
      ],
      [
        persistedRow({ id: 'r1', externalRef: 'ENG-1' }),
        persistedRow({ id: 'r2', rowIndex: 1, externalRef: 'ENG-2' }),
        persistedRow({
          id: 'r3',
          rowIndex: 2,
          status: 'invalid',
          externalRef: 'ENG-3',
        }),
      ]
    )
    db.prisma.externalWorkItemLink.findFirst.mockResolvedValue(null)
    issues.resolveIssue.mockImplementation(async (_t: string, ref: string) =>
      ref === 'ENG-2' ? { id: 'iss_2' } : null
    )
    issues.create
      .mockResolvedValueOnce({ data: { id: 'iss_1' }, error: null })
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'projects/invalid-request', message: 'bad' },
      })
    await service.commitJob('org_1', 'impj_1')
    const saved = repository.updateJobPreview.mock.calls[0]![2] as {
      report: any
      people: unknown[]
    }
    expect(saved.people).toEqual(people)
    expect(saved.report.entities.issues).toMatchObject({
      source: 3,
      created: 1,
      failed: 2,
    })
    expect(saved.report.entities.relations).toMatchObject({
      failed: 1,
      unsupported: 1,
    })
    expect(
      saved.report.entities.relations.items.map((item: any) => item.sourceId)
    ).toEqual(['ENG-1:parent:ENG-9', 'ENG-1:weird:ENG-2'])
    expect(pass2.runLinearPass2).toHaveBeenCalledWith(
      expect.objectContaining({
        items: [expect.objectContaining({ ref: 'ENG-1', issueId: 'iss_1' })],
      })
    )
    expect(catchup.markLinearIssueSynced).toHaveBeenCalledWith(
      tenant.id,
      'iss_1'
    )
  })

  it('re-run catch-up updates untouched issues and reports edited ones as conflicts', async () => {
    arrangeApi(
      [row('ENG-1'), row('ENG-2'), row('ENG-3')],
      [
        persistedRow({ id: 'r1', externalRef: 'ENG-1' }),
        persistedRow({ id: 'r2', rowIndex: 1, externalRef: 'ENG-2' }),
        persistedRow({ id: 'r3', rowIndex: 2, externalRef: 'ENG-3' }),
      ]
    )
    db.prisma.externalWorkItemLink.findFirst.mockImplementation(
      async ({ where }: any) => ({
        id: `l_${where.externalId}`,
        workItemId: `iss_${where.externalId}`,
        lastSyncedAt: 1n,
      })
    )
    catchup.catchUpLinearIssue
      .mockResolvedValueOnce('updated')
      .mockResolvedValueOnce('conflict')
      .mockResolvedValueOnce('unchanged')
    const result = await service.commitJob('org_1', 'impj_1')
    expect(issues.create).not.toHaveBeenCalled()
    const report = (
      repository.updateJobPreview.mock.calls[0]![2] as { report: any }
    ).report
    expect(report.entities.issues).toMatchObject({
      source: 3,
      updated: 1,
      conflicts: 1,
      skipped: 1,
    })
    expect(
      report.entities.issues.items.find(
        (item: any) => item.outcome === 'conflict'
      ).sourceId
    ).toBe('ENG-2')
    expect(repository.updateJobRow).toHaveBeenCalledWith(
      'r2',
      expect.objectContaining({
        status: 'failed',
        error: expect.objectContaining({ code: 'projects/import-conflict' }),
      })
    )
    expect(result.data?.status).toBe('partial')
  })
})
