import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  project: vi.fn(),
  issue: vi.fn(),
  runs: vi.fn(),
  plan: vi.fn(),
  reports: vi.fn(),
  decisions: vi.fn(),
  checks: vi.fn(),
  entities: vi.fn(),
  changes: vi.fn(),
  links: vi.fn(),
  behaviourChanges: vi.fn(),
  statements: vi.fn(),
  canReadProject: vi.fn(),
}))

vi.mock('../tenants/index.js', () => ({ resolveTenant: mocks.tenant }))
vi.mock('../projects/index.js', () => ({ resolveProject: mocks.project }))
vi.mock('../plans/index.js', () => ({
  findPlanRevisionBody: mocks.plan,
}))
vi.mock('../behaviour/index.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../behaviour/index.js')>()),
  listBehaviourChangesForIssues: mocks.behaviourChanges,
}))
vi.mock('./knowledge.statements.js', () => ({
  listEntityStatements: mocks.statements,
}))
vi.mock('./knowledge.actor.js', () => ({
  canReadProject: mocks.canReadProject,
}))
vi.mock('./software.repository.js', () => ({
  findTourIssue: mocks.issue,
  listTourRuns: mocks.runs,
  listTourFinalReports: mocks.reports,
  listTourDecisions: mocks.decisions,
  listTourChecks: mocks.checks,
  listTourRunEntityLinks: mocks.entities,
  listTourRunChanges: mocks.changes,
  listTourDevelopmentLinks: mocks.links,
}))

const { getChangeTour } = await import('./software.change-tour.js')

beforeEach(() => {
  vi.clearAllMocks()
  mocks.tenant.mockResolvedValue({ id: 'tenant-1' })
  mocks.project.mockResolvedValue({ id: 'project-1' })
  mocks.issue.mockResolvedValue({
    id: 'issue-1',
    identifier: 'PROJ-1',
    title: 'Add customers',
    summary: null,
  })
  mocks.runs.mockResolvedValue([
    {
      id: 'run-2',
      number: 2,
      status: 'completed',
      docsStatus: null,
      completionSummary: null,
      planId: null,
      planRevisionId: null,
    },
    {
      id: 'run-1',
      number: 1,
      status: 'failed',
      docsStatus: null,
      completionSummary: null,
      planId: null,
      planRevisionId: null,
    },
  ])
  mocks.plan.mockResolvedValue(null)
  for (const name of [
    'reports',
    'decisions',
    'checks',
    'entities',
    'changes',
    'links',
    'behaviourChanges',
    'statements',
  ] as const)
    mocks[name].mockResolvedValue([])
  mocks.canReadProject.mockResolvedValue(true)
})

describe('Change Tour projection', () => {
  it('selects the latest completed Run and explains missing records', async () => {
    const result = await getChangeTour('org-1', 'project-1', 'PROJ-1')
    expect(result.error).toBeNull()
    expect(result.data?.run.id).toBe('run-2')
    expect(result.data?.otherRuns).toEqual([
      { id: 'run-1', number: 1, status: 'failed' },
    ])
    expect(result.data?.plan).toBeNull()
    expect(result.data?.whatChanged).toBe('No final report recorded.')
    expect(result.data?.verification).toEqual([])
  })

  it('uses only the selected Run and its pinned plan revision', async () => {
    mocks.runs.mockResolvedValue([
      {
        id: 'run-2',
        number: 2,
        status: 'completed',
        docsStatus: null,
        completionSummary: 'Second change',
        planId: null,
        planRevisionId: null,
      },
      {
        id: 'run-1',
        number: 1,
        status: 'completed',
        docsStatus: null,
        completionSummary: 'First change',
        planId: 'page-1',
        planRevisionId: 'revision-1',
      },
    ])
    mocks.plan.mockResolvedValue({
      id: 'revision-1',
      planId: 'page-1',
      body: '**Goal:** Customers can be created.',
    })
    mocks.decisions.mockResolvedValue([
      {
        id: 'decision-1',
        kind: 'deviation',
        title: 'Changed API',
        bodyMarkdown: 'Used a different boundary.',
      },
    ])
    const result = await getChangeTour('org-1', 'project-1', 'PROJ-1', 'run-1')
    expect(result.data?.run.id).toBe('run-1')
    expect(result.data?.whatChanged).toBe('First change')
    expect(result.data?.plan?.planRevisionId).toBe('revision-1')
    expect(result.data?.deviations).toHaveLength(1)
    expect(mocks.decisions).toHaveBeenCalledWith('tenant-1', 'run-1')
  })

  it('does not include software from another Project', async () => {
    mocks.entities.mockResolvedValue([
      {
        entity: {
          id: 'swent-local',
          key: 'customers',
          name: 'Customers',
          summary: 'Customer records.',
          projectId: 'project-1',
        },
      },
      {
        entity: {
          id: 'swent-private',
          key: 'private',
          name: 'Private',
          summary: 'Restricted.',
          projectId: 'project-2',
        },
      },
    ])
    const result = await getChangeTour('org-1', 'project-1', 'PROJ-1')
    expect(result.data?.entities.map((entity) => entity.name)).toEqual([
      'Customers',
    ])
    expect(result.data?.howItWorksNow).not.toContain('Private')
  })

  it('includes issue behaviour changes and visible entity statements and hides private projects', async () => {
    const change = {
      object: 'projects.behaviour-change' as const,
      id: 'bchg_1',
      projectId: 'project-1',
      entityId: 'swent-local',
      statementId: null,
      category: 'added' as const,
      summary: 'Customers require email',
      before: null,
      after: 'Email is required on creation.',
      risk: 'medium' as const,
      pullRequest: null,
      commit: null,
      issueId: 'issue-1',
      needsReview: false,
      reviewedByUserId: null,
      reviewedAt: null,
      surprised: false,
      createdAt: 100,
      updatedAt: 100,
    }
    const stmt = {
      object: 'projects.software-statement' as const,
      id: 'swst_1',
      projectId: 'project-1',
      entityId: 'swent-local',
      key: 'require-email',
      kind: 'rule' as const,
      title: 'Require email',
      statement: 'Every customer needs a valid email.',
      why: null,
      scope: 'customer' as const,
      intent: 'agreed' as const,
      observed: 'matches' as const,
      observedText: null,
      observedCommit: null,
      risk: 'medium' as const,
      question: null,
      recommendedAnswer: null,
      answeredByUserId: 'usr_1',
      answeredAt: 100,
      reviewedByUserId: null,
      reviewedAt: null,
      decisionId: null,
      issueId: null,
      revision: 1,
      facts: {
        agreed: 'agreed' as const,
        observed: 'matches' as const,
        verified: false,
        reviewed: false,
      },
      createdAt: 100,
      updatedAt: 100,
    }
    mocks.entities.mockResolvedValue([
      {
        entity: {
          id: 'swent-local',
          key: 'customers',
          name: 'Customers',
          summary: 'Customer records.',
          projectId: 'project-1',
        },
      },
    ])
    mocks.behaviourChanges.mockResolvedValue([change])
    mocks.statements.mockResolvedValue([stmt])

    const result = await getChangeTour('org-1', 'project-1', 'PROJ-1')
    expect(result.error).toBeNull()
    expect(mocks.behaviourChanges).toHaveBeenCalledWith(
      'tenant-1',
      'project-1',
      ['issue-1'],
      20
    )
    expect(mocks.statements).toHaveBeenCalledWith(
      'tenant-1',
      'project-1',
      ['swent-local'],
      25
    )
    expect(result.data?.behaviourChanges).toEqual([change])
    expect(result.data?.statements).toEqual([stmt])

    mocks.project.mockResolvedValue({
      id: 'project-1',
      tenantId: 'tenant-1',
      visibility: 'private',
    })
    mocks.canReadProject.mockResolvedValue(false)
    const denied = await getChangeTour('org-1', 'project-1', 'PROJ-1', undefined, {
      kind: 'person',
      userId: 'usr_outsider',
      executionId: null,
      delegatedProjectId: null,
    })
    expect(denied.data).toBeNull()
    expect(denied.error?.code).toBe('projects/project-not-found')
  })
})
