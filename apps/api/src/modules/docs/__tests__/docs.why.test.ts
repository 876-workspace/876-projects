import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  project: vi.fn(),
  entity: vi.fn(),
  entityByKey: vi.fn(),
  pages: vi.fn(),
  decisions: vi.fn(),
  references: vi.fn(),
  successor: vi.fn(),
  runIds: vi.fn(),
  runs: vi.fn(),
  reports: vi.fn(),
  statements: vi.fn(),
  canReadProject: vi.fn(),
}))
vi.mock('../../releases/index.js', () => ({
  shippedStateForIssues: async () => new Map(),
}))
vi.mock('../../tenants/index.js', () => ({ resolveTenant: mocks.tenant }))
vi.mock('../../projects/index.js', () => ({ resolveProject: mocks.project }))
vi.mock('../../software/index.js', () => ({
  canReadProject: mocks.canReadProject,
  findEntityById: mocks.entity,
  findEntityByKey: mocks.entityByKey,
  listEntityRunIds: mocks.runIds,
  listEntityStatements: mocks.statements,
}))
vi.mock('../docs.why.repository.js', () => ({
  listChangingRuns: mocks.runs,
  listImplementationReports: mocks.reports,
}))
vi.mock('../docs.reads.js', () => ({ listEntityDocs: mocks.pages }))
vi.mock('../../delivery/index.js', () => ({
  listDecisionsForTarget: mocks.decisions,
  listDecisionReferences: mocks.references,
  retrieveDecision: mocks.successor,
}))

import { why } from '../docs.why.js'

const accepted = {
  id: 'decision',
  displayId: 'PLAN/D01',
  title: 'Use evidence',
  status: 'accepted',
  supersededById: null,
  createdAt: 10,
}
const superseded = {
  ...accepted,
  id: 'old',
  displayId: 'PLAN/D02',
  title: 'Previous approach',
  status: 'superseded',
  supersededById: 'decision',
  createdAt: 20,
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.tenant.mockResolvedValue({ id: 'tenant' })
  mocks.project.mockResolvedValue({ id: 'project' })
  mocks.entity.mockResolvedValue({ id: 'entity', docPageId: 'page' })
  mocks.pages.mockResolvedValue([{ id: 'page' }])
  mocks.decisions.mockImplementation(async (_org, query) => ({
    data: (query.targetType === 'doc'
      ? [superseded, accepted]
      : [accepted]
    ).map((decision) => ({ decision })),
    error: null,
  }))
  mocks.references.mockResolvedValue({
    data: { references: [], referencedBy: [] },
    error: null,
  })
  mocks.successor.mockResolvedValue({ data: accepted, error: null })
  mocks.runIds.mockResolvedValue([])
  mocks.runs.mockResolvedValue([])
  mocks.reports.mockResolvedValue([])
  mocks.statements.mockResolvedValue([])
  mocks.canReadProject.mockResolvedValue(true)
})

describe('Docs why', () => {
  it('deduplicates entity/page Decisions, sorts superseded last and includes background', async () => {
    mocks.references.mockImplementation(async (_org, id) => ({
      data: {
        references:
          id === 'decision'
            ? [
                {
                  targetType: 'plan-document',
                  targetId: 'pdoc',
                  relation: 'supports',
                  label: 'Research (research/a.md)',
                  planId: 'plan',
                },
                { targetType: 'doc', targetId: 'other', relation: 'supports' },
              ]
            : [],
      },
      error: null,
    }))
    const result = await why('org', 'project', 'entity', { canReadPlans: true })
    expect(result.error).toBeNull()
    expect(result.data?.decisions.map((decision) => decision.id)).toEqual([
      'decision',
      'old',
    ])
    expect(result.data?.decisions[0].background).toEqual([
      { documentId: 'pdoc', label: 'Research (research/a.md)', planId: 'plan' },
    ])
    expect(result.data?.decisions[1].supersededBy).toEqual({
      id: 'decision',
      displayId: 'PLAN/D01',
    })
    expect(mocks.decisions).toHaveBeenCalledWith('org', {
      targetType: 'doc',
      targetId: 'page',
      relation: 'governs',
    })
  })

  it('passes access to the reference owner and retains its redaction without Plan id', async () => {
    mocks.references.mockResolvedValue({
      data: {
        references: [
          {
            targetType: 'plan-document',
            targetId: 'pdoc',
            relation: 'supports',
            label: 'A document of a plan you cannot open',
          },
        ],
      },
      error: null,
    })
    const result = await why('org', 'project', 'entity', {
      canReadPlans: false,
    })
    expect(mocks.references).toHaveBeenCalledWith('org', 'decision', {
      canReadPlans: false,
    })
    expect(result.data?.decisions[0].background).toEqual([
      {
        documentId: 'pdoc',
        label: 'A document of a plan you cannot open',
        planId: null,
      },
    ])
    expect(JSON.stringify(result)).not.toContain('research/a.md')
  })

  it('caps Decisions at twenty after ordering', async () => {
    mocks.decisions.mockResolvedValue({
      data: Array.from({ length: 25 }, (_, i) => ({
        decision: { ...accepted, id: `decision_${i}`, createdAt: i },
      })),
      error: null,
    })
    const result = await why('org', 'project', 'entity', { canReadPlans: true })
    expect(result.data?.decisions).toHaveLength(20)
    expect(result.data?.decisions[0].id).toBe('decision_24')
  })

  it('rejects entities outside the resolved tenant and Project before reading references', async () => {
    mocks.entity.mockResolvedValue(null)
    mocks.entityByKey.mockResolvedValue(null)
    const result = await why('org', 'project', 'elsewhere', {
      canReadPlans: false,
    })
    expect(result.error?.code).toBe('projects/software-entity-not-found')
    expect(mocks.entity).toHaveBeenCalledWith('tenant', 'project', 'elsewhere')
    expect(mocks.decisions).not.toHaveBeenCalled()
  })

  it('propagates reference read failures', async () => {
    mocks.references.mockResolvedValue({
      data: null,
      error: { code: 'projects/forbidden' },
    })
    expect(
      (await why('org', 'project', 'entity', { canReadPlans: false })).error
        ?.code
    ).toBe('projects/forbidden')
  })

  it('lists changing Runs and flags those whose report has the walkthrough', async () => {
    mocks.runIds.mockResolvedValue(['run_a', 'run_b'])
    mocks.runs.mockResolvedValue([
      {
        id: 'run_a',
        title: 'Add why',
        completedAt: 100n,
        issue: { identifier: 'P-1' },
      },
      {
        id: 'run_b',
        title: 'Fix',
        completedAt: null,
        issue: { identifier: 'P-2' },
      },
    ])
    mocks.reports.mockResolvedValue([
      {
        bodyMarkdown: '## How it works now\n\nIt reads decisions.\n',
        execution: { runId: 'run_a' },
      },
      { bodyMarkdown: '## Summary\n\nDone.\n', execution: { runId: 'run_b' } },
    ])
    const result = await why('org', 'project', 'entity', { canReadPlans: true })
    expect(mocks.runs).toHaveBeenCalledWith(
      'tenant',
      'project',
      ['run_a', 'run_b'],
      10
    )
    expect(result.data?.changedBy).toEqual([
      {
        runId: 'run_a',
        title: 'Add why',
        completedAt: 100,
        issueIdentifier: 'P-1',
        hasWalkthrough: true,
      },
      {
        runId: 'run_b',
        title: 'Fix',
        completedAt: null,
        issueIdentifier: 'P-2',
        hasWalkthrough: false,
      },
    ])
  })

  it('includes entity statements, pulls statement-linked decisions in project scope, and hides private projects', async () => {
    const stmt = {
      object: 'projects.software-statement' as const,
      id: 'swst_1',
      projectId: 'project',
      entityId: 'entity',
      key: 'late-fees',
      kind: 'rule' as const,
      title: 'Late fees',
      statement: 'Late fees apply after 30 days.',
      why: 'Covers overdue balances.',
      scope: 'organization' as const,
      intent: 'agreed' as const,
      observed: 'matches' as const,
      observedText: null,
      observedCommit: null,
      risk: 'high' as const,
      question: null,
      recommendedAnswer: null,
      answeredByUserId: 'usr_1',
      answeredAt: 100,
      reviewedByUserId: 'usr_1',
      reviewedAt: 100,
      decisionId: 'dec_from_stmt',
      issueId: null,
      revision: 1,
      facts: {
        agreed: 'agreed' as const,
        observed: 'matches' as const,
        verified: true,
        reviewed: true,
      },
      createdAt: 100,
      updatedAt: 100,
    }
    mocks.statements.mockResolvedValue([stmt])
    mocks.successor.mockImplementation(async (_org, id) =>
      id === 'dec_from_stmt'
        ? {
            data: {
              ...accepted,
              id: 'dec_from_stmt',
              projectId: 'project',
              displayId: 'D09',
              title: 'Late fee schedule',
            },
            error: null,
          }
        : { data: accepted, error: null }
    )

    const result = await why('org', 'project', 'entity', { canReadPlans: true })
    expect(result.error).toBeNull()
    expect(mocks.statements).toHaveBeenCalledWith('tenant', 'project', ['entity'], 50)
    expect(result.data?.statements).toEqual([stmt])
    expect(result.data?.decisions.map((d) => d.id)).toContain('dec_from_stmt')

    mocks.project.mockResolvedValue({
      id: 'project',
      tenantId: 'tenant',
      visibility: 'private',
    })
    mocks.canReadProject.mockResolvedValue(false)
    const denied = await why('org', 'project', 'entity', {
      canReadPlans: true,
      actor: {
        kind: 'person',
        userId: 'usr_outsider',
        executionId: null,
        delegatedProjectId: null,
      },
    })
    expect(denied.data).toBeNull()
    expect(denied.error?.code).toBe('projects/project-not-found')
  })
})
