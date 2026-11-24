import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  tenant: vi.fn(),
  project: vi.fn(),
  entity: vi.fn(),
  entityByKey: vi.fn(),
  tree: vi.fn(),
  runs: vi.fn(),
  owned: vi.fn(),
  reports: vi.fn(),
  pages: vi.fn(),
  decisions: vi.fn(),
  behaviourChanges: vi.fn(),
  canReadProject: vi.fn(),
}))
vi.mock('../../releases/index.js', () => ({
  shippedStateForIssues: async () => new Map(),
}))
vi.mock('../../tenants/index.js', () => ({ resolveTenant: mocks.tenant }))
vi.mock('../../projects/index.js', () => ({ resolveProject: mocks.project }))
vi.mock('../../behaviour/index.js', () => ({
  listBehaviourChangesForIssues: mocks.behaviourChanges,
}))
vi.mock('../../software/index.js', () => ({
  canReadProject: mocks.canReadProject,
  findEntityById: mocks.entity,
  findEntityByKey: mocks.entityByKey,
}))
vi.mock('../docs.changes.repository.js', () => ({
  CHANGES_SCAN_BATCH: 50,
  CHANGES_MAX_BATCHES: 10,
  listProjectEntityTree: mocks.tree,
  listCompletedRuns: mocks.runs,
  ownedEntitiesByRun: mocks.owned,
  listFinalReports: mocks.reports,
  listRunPages: mocks.pages,
  listRunDecisions: mocks.decisions,
}))

import { changes } from '../docs.changes.js'

const run = (id: string, completedAt: number) => ({
  id,
  title: `Run ${id}`,
  completedAt: BigInt(completedAt),
  startedAt: BigInt(completedAt - 100),
  createdAt: BigInt(completedAt - 200),
  issueId: `iss_${id}`,
  issue: { identifier: `PROJ-${id}` },
})

beforeEach(() => {
  vi.resetAllMocks()
  mocks.tenant.mockResolvedValue({ id: 'tenant' })
  mocks.project.mockResolvedValue({ id: 'project' })
  mocks.entity.mockResolvedValue({ id: 'app' })
  mocks.tree.mockResolvedValue([
    { id: 'app', key: 'app', parentEntityId: null },
    { id: 'part', key: 'part', parentEntityId: 'app' },
    { id: 'other', key: 'other', parentEntityId: null },
  ])
  mocks.runs.mockResolvedValue([run('b', 2000), run('a', 1000)])
  mocks.owned.mockResolvedValue(
    new Map([
      ['a', new Set(['part'])],
      ['b', new Set(['app'])],
    ])
  )
  mocks.reports.mockResolvedValue([])
  mocks.pages.mockResolvedValue([])
  mocks.decisions.mockResolvedValue([])
  mocks.behaviourChanges.mockResolvedValue([])
  mocks.canReadProject.mockResolvedValue(true)
})

describe('Docs changes', () => {
  it('returns Runs newest first with their pages and Decisions', async () => {
    mocks.pages.mockResolvedValue([
      {
        runId: 'b',
        page: {
          id: 'p1',
          key: 'k1',
          unitKey: 'feature:one',
          title: 'One',
          createdAt: 1950n,
        },
      },
      {
        runId: 'b',
        page: {
          id: 'p2',
          key: 'k2',
          unitKey: null,
          title: 'Two',
          createdAt: 5n,
        },
      },
    ])
    mocks.decisions.mockResolvedValue([
      { id: 'd1', displayId: 'PLAN/D01', title: 'Chose X', runId: 'b' },
    ])
    const result = await changes('org', 'project', { entity: 'app' })
    expect(result.error).toBeNull()
    expect(result.data?.entries.map((entry) => entry.runId)).toEqual(['b', 'a'])
    expect(result.data?.entries[0]).toMatchObject({
      issueIdentifier: 'PROJ-b',
      completedAt: 2000,
      pages: [
        { unitKey: 'feature:one', title: 'One', change: 'created' },
        { unitKey: 'k2', title: 'Two', change: 'updated' },
      ],
      decisions: [{ id: 'd1', displayId: 'PLAN/D01', title: 'Chose X' }],
    })
    expect(result.data?.hasMore).toBe(false)
  })

  it('omits a Run that touched only another Application when entity is given', async () => {
    mocks.owned.mockResolvedValue(
      new Map([
        ['a', new Set(['other'])],
        ['b', new Set(['part'])],
      ])
    )
    const result = await changes('org', 'project', { entity: 'app' })
    expect(result.data?.entries.map((entry) => entry.runId)).toEqual(['b'])
  })

  it('lists every completed Run of the Project when entity is omitted', async () => {
    const result = await changes('org', 'project', {})
    expect(result.data?.entries.map((entry) => entry.runId)).toEqual(['b', 'a'])
    expect(mocks.owned).not.toHaveBeenCalled()
  })

  it('only asks for completed Runs, so failed and cancelled ones are absent', async () => {
    await changes('org', 'project', {})
    expect(mocks.runs).toHaveBeenCalledWith('tenant', 'project', null, 50)
  })

  it('reads outcome and How it works now from the report, null without one', async () => {
    mocks.reports.mockResolvedValue([
      {
        finalizedAt: 10n,
        execution: { runId: 'b', role: 'orchestrator' },
        bodyMarkdown:
          '## Outcome\n\nIt works.\n\n## How it works now\n\nStep one.\nStep two.\n\n## Changes\n\nNone',
      },
      {
        finalizedAt: 20n,
        execution: { runId: 'a', role: 'worker' },
        bodyMarkdown: '## Outcome\n\nDone.\n',
      },
    ])
    const result = await changes('org', 'project', {})
    const [b, a] = result.data!.entries
    expect(b!.outcome).toBe('It works.')
    expect(b!.howItWorks).toBe('Step one.\nStep two.')
    expect(a!.outcome).toBe('Done.')
    expect(a!.howItWorks).toBeNull()
  })

  it('shows a Run with no report with null outcome and howItWorks', async () => {
    const result = await changes('org', 'project', {})
    expect(result.data?.entries[0]).toMatchObject({
      outcome: null,
      howItWorks: null,
    })
  })

  it('prefers the Run\u2019s own report over a worker report', async () => {
    mocks.reports.mockResolvedValue([
      {
        finalizedAt: 99n,
        execution: { runId: 'b', role: 'worker' },
        bodyMarkdown: '## Outcome\n\nWorker.\n',
      },
      {
        finalizedAt: 1n,
        execution: { runId: 'b', role: 'orchestrator' },
        bodyMarkdown: '## Outcome\n\nOwn.\n',
      },
    ])
    const result = await changes('org', 'project', {})
    expect(result.data?.entries[0]?.outcome).toBe('Own.')
  })

  it('truncates the outcome to 600 and How it works now to 4000 characters', async () => {
    mocks.reports.mockResolvedValue([
      {
        finalizedAt: 1n,
        execution: { runId: 'b', role: 'orchestrator' },
        bodyMarkdown: `## Outcome\n\n${'o'.repeat(900)}\n\n## How it works now\n\n${'h'.repeat(5000)}\n`,
      },
    ])
    const result = await changes('org', 'project', {})
    expect(result.data?.entries[0]?.outcome).toHaveLength(600)
    expect(result.data?.entries[0]?.howItWorks).toHaveLength(4000)
  })

  it('pages with a keyset cursor and caps the limit at ten', async () => {
    const many = Array.from({ length: 11 }, (_, i) => run(`r${i}`, 5000 - i))
    mocks.runs.mockResolvedValue(many)
    const result = await changes('org', 'project', { limit: 10 })
    expect(result.data?.entries).toHaveLength(10)
    expect(result.data?.hasMore).toBe(true)
    expect(result.data?.nextCursor).toBe('4991:r9')
    await changes('org', 'project', { startingAfter: '4991:r9' })
    expect(mocks.runs).toHaveBeenLastCalledWith(
      'tenant',
      'project',
      { completedAt: 4991n, id: 'r9' },
      50
    )
  })

  it('reports an unknown Application', async () => {
    mocks.entity.mockResolvedValue(null)
    mocks.entityByKey.mockResolvedValue(null)
    const result = await changes('org', 'project', { entity: 'missing' })
    expect(result.data).toBeNull()
    expect(result.error).not.toBeNull()
  })

  it('attaches issue behaviour changes scoped to the entity tree and hides private projects', async () => {
    const inScope = {
      object: 'projects.behaviour-change' as const,
      id: 'bchg_1',
      projectId: 'project',
      entityId: 'part',
      statementId: null,
      category: 'changed' as const,
      summary: 'Voided invoices now release credit.',
      before: 'Credit stayed locked.',
      after: 'Credit is released immediately.',
      risk: 'high' as const,
      pullRequest: null,
      commit: null,
      issueId: 'iss_b',
      needsReview: true,
      reviewedByUserId: null,
      reviewedAt: null,
      surprised: false,
      createdAt: 1990,
      updatedAt: 1990,
    }
    const outOfScope = {
      ...inScope,
      id: 'bchg_2',
      entityId: 'other',
      summary: 'Unrelated module change',
    }
    mocks.behaviourChanges.mockResolvedValue([inScope, outOfScope])

    const scoped = await changes('org', 'project', { entity: 'app' })
    expect(scoped.error).toBeNull()
    expect(mocks.behaviourChanges).toHaveBeenCalledWith('tenant', 'project', [
      'iss_b',
      'iss_a',
    ])
    expect(scoped.data?.entries[0]?.behaviourChanges).toEqual([inScope])
    expect(scoped.data?.entries[1]?.behaviourChanges).toEqual([])

    mocks.project.mockResolvedValue({
      id: 'project',
      tenantId: 'tenant',
      visibility: 'private',
    })
    mocks.canReadProject.mockResolvedValue(false)
    const denied = await changes('org', 'project', {}, {
      kind: 'person',
      userId: 'usr_outsider',
      executionId: null,
      delegatedProjectId: null,
    })
    expect(denied.data).toBeNull()
    expect(denied.error?.code).toBe('projects/project-not-found')
  })
})
