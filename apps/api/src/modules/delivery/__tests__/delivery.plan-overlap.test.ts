import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  createBrief: vi.fn(),
  updateBrief: vi.fn(),
  retrieveBrief: vi.fn(),
  listBriefsByRun: vi.fn(),
  listActiveProjectBriefs: vi.fn(),
  listProjectBriefParentEdges: vi.fn(),
  listLiveBriefExecutions: vi.fn(),
  resolveEnabledTenant: vi.fn(),
  resolveRun: vi.fn(),
  validateExecution: vi.fn(),
  countBriefExecutions: vi.fn(),
}))

vi.mock('../delivery.repository.js', () => ({
  createBrief: mocks.createBrief,
  updateBrief: mocks.updateBrief,
  retrieveBrief: mocks.retrieveBrief,
  listBriefsByRun: mocks.listBriefsByRun,
  listActiveProjectBriefs: mocks.listActiveProjectBriefs,
  listProjectBriefParentEdges: mocks.listProjectBriefParentEdges,
  listLiveBriefExecutions: mocks.listLiveBriefExecutions,
  countBriefExecutions: mocks.countBriefExecutions,
}))
vi.mock('../../preferences/index.js', () => ({
  resolveForProject: async () => ({ data: [], error: null }),
}))
vi.mock('../delivery.brief-snapshot.js', () => ({
  takeBriefSnapshot: vi.fn().mockResolvedValue({}),
}))
vi.mock('../delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  resolveRun: mocks.resolveRun,
  validateExecution: mocks.validateExecution,
  assertRunMutable: () => null,
}))
vi.mock('../delivery.event-write.js', () => ({
  emitDeliveryEvent: vi.fn(),
  resolveEventActor: () => ({}),
}))

import { createBrief, updateBrief } from '../delivery.plan-service.js'

function mockCreated(created: Record<string, unknown>) {
  mocks.createBrief.mockResolvedValue(created)
  mocks.updateBrief.mockImplementation(
    async (_id: string, patch: Record<string, unknown>) => ({
      ...created,
      ...patch,
    })
  )
}

function row(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    tenantId: 'ten_1',
    runId: 'run_1',
    phaseId: null,
    stepId: null,
    key: id,
    title: `Title ${id}`,
    kind: 'implementation',
    bodyMarkdown: '',
    objective: null,
    parentBriefId: null,
    parentSections: [],
    currentRevision: 1,
    issuedAt: null,
    closedAt: null,
    authorExecutionId: null,
    authorUserId: null,
    status: 'dispatched',
    scopePaths: [] as string[],
    forbiddenPaths: [] as string[],
    recommendedCapability: null,
    position: 0,
    createdAt: 1n,
    updatedAt: 1n,
    ...overrides,
  }
}

function candidate(id: string, scopePaths: string[], phaseNumber?: number) {
  return {
    ...row(id, { scopePaths }),
    phase: phaseNumber === undefined ? null : { number: phaseNumber },
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: 'ten_1' },
    error: null,
  })
  mocks.resolveRun.mockResolvedValue({
    data: { id: 'run_1', projectId: 'proj_1', issueId: 'iss_1' },
    error: null,
  })
  mocks.validateExecution.mockResolvedValue(null)
  mocks.listBriefsByRun.mockResolvedValue([])
  mocks.listLiveBriefExecutions.mockResolvedValue([])
  mocks.listProjectBriefParentEdges.mockResolvedValue([])
})

describe('createBrief overlap warnings', () => {
  it('warns about overlapping active briefs without rejecting', async () => {
    mockCreated(
      row('new', { status: 'draft', scopePaths: ['apps/api/**'] })
    )
    mocks.listActiveProjectBriefs.mockResolvedValue([
      candidate('other', ['apps/api/src/a.ts'], 2),
      candidate('unrelated', ['apps/web/**']),
    ])
    const result = await createBrief('org', 'run_1', {
      key: 'new',
      title: 'New',
      bodyMarkdown: 'x',
      scopePaths: ['apps/api/**'],
    } as never)
    expect(result.error).toBeNull()
    expect(result.data?.warnings).toEqual([
      {
        briefId: 'other',
        briefKey: 'other',
        title: 'Title other',
        phaseNumber: 2,
        paths: ['apps/api/src/a.ts'],
      },
    ])
  })

  it('excludes the parent, its other children and their descendants when creating a child brief', async () => {
    mocks.retrieveBrief.mockResolvedValue(
      row('parent', { runId: 'run_1', scopePaths: ['src/a'] })
    )
    mockCreated(
      row('child', {
        parentBriefId: 'parent',
        scopePaths: ['src/a'],
      })
    )
    mocks.listActiveProjectBriefs.mockResolvedValue([
      candidate('parent', ['src/a']),
      candidate('sibling', ['src/a']),
      candidate('grandchild', ['src/a']),
      candidate('other', ['src/a']),
    ])
    mocks.listProjectBriefParentEdges.mockResolvedValue([
      { id: 'parent', parentBriefId: null },
      { id: 'sibling', parentBriefId: 'parent' },
      { id: 'grandchild', parentBriefId: 'sibling' },
      { id: 'other', parentBriefId: null },
    ])
    const result = await createBrief('org', 'run_1', {
      key: 'child',
      title: 'Child',
      bodyMarkdown: 'x',
      scopePaths: ['src/a'],
      parentBriefId: 'parent',
    } as never)
    expect(result.data?.warnings.map((w) => w.briefId)).toEqual(['other'])
  })

  it('caps warnings at 10 and ignores forbidden paths', async () => {
    mockCreated(
      row('new', { scopePaths: ['src'], forbiddenPaths: ['src/secret'] })
    )
    mocks.listActiveProjectBriefs.mockResolvedValue([
      ...Array.from({ length: 12 }, (_, i) => candidate(`b${i}`, ['src/x'])),
      candidate('forbidden-only', ['src/secret/y']),
    ])
    const result = await createBrief('org', 'run_1', {
      key: 'new',
      title: 'New',
      bodyMarkdown: 'x',
    } as never)
    expect(result.data?.warnings).toHaveLength(10)
    expect(
      result.data?.warnings.some((w) => w.briefId === 'forbidden-only')
    ).toBe(false)
  })

  it('never fails the write when the overlap lookup throws', async () => {
    mockCreated(row('new', { scopePaths: ['src'] }))
    mocks.listActiveProjectBriefs.mockRejectedValue(new Error('db down'))
    const result = await createBrief('org', 'run_1', {
      key: 'new',
      title: 'New',
      bodyMarkdown: 'x',
    } as never)
    expect(result.error).toBeNull()
    expect(result.data?.warnings).toEqual([])
  })
})

describe('updateBrief overlap warnings', () => {
  it('warns and excludes the brief itself and its descendants', async () => {
    const existing = row('me', { scopePaths: ['src/a'] })
    mocks.retrieveBrief.mockResolvedValue(existing)
    mocks.countBriefExecutions.mockResolvedValue(0)
    mocks.updateBrief.mockResolvedValue({ ...existing, scopePaths: ['src/a'] })
    mocks.listActiveProjectBriefs.mockResolvedValue([
      candidate('me', ['src/a']),
      candidate('descendant', ['src/a']),
      candidate('other', ['src/a/b.ts'], 1),
    ])
    mocks.listProjectBriefParentEdges.mockResolvedValue([
      { id: 'me', parentBriefId: null },
      { id: 'descendant', parentBriefId: 'me' },
      { id: 'other', parentBriefId: null },
    ])
    const result = await updateBrief('org', 'me', {
      scopePaths: ['src/a'],
    } as never)
    expect(result.error).toBeNull()
    expect(result.data?.warnings).toEqual([
      expect.objectContaining({ briefId: 'other', phaseNumber: 1 }),
    ])
  })

  it('returns no warnings for a closed brief', async () => {
    const existing = row('me', { scopePaths: ['src/a'] })
    mocks.retrieveBrief.mockResolvedValue(existing)
    mocks.updateBrief.mockResolvedValue({ ...existing, status: 'completed' })
    mocks.listActiveProjectBriefs.mockResolvedValue([
      candidate('other', ['src/a']),
    ])
    const result = await updateBrief('org', 'me', {
      status: 'completed',
    } as never)
    expect(result.data?.warnings).toEqual([])
  })
})
