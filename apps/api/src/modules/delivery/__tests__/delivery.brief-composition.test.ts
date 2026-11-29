import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createBriefBodySchema } from '../delivery.schemas.js'

const mocks = vi.hoisted(() => ({
  createBrief: vi.fn(),
  updateBrief: vi.fn(),
  retrieveBrief: vi.fn(),
  retrieveBriefParentChain: vi.fn(),
  listBriefsByRun: vi.fn(),
  countBriefExecutions: vi.fn(),
  listActiveProjectBriefs: vi.fn(),
  listLiveBriefExecutions: vi.fn(),
  createExecutionNotice: vi.fn(),
  resolveEnabledTenant: vi.fn(),
  resolveRun: vi.fn(),
  validateExecution: vi.fn(),
  resolveForProject: vi.fn(),
}))

vi.mock('../delivery.repository.js', () => ({
  createBrief: mocks.createBrief,
  updateBrief: mocks.updateBrief,
  retrieveBrief: mocks.retrieveBrief,
  retrieveBriefParentChain: mocks.retrieveBriefParentChain,
  listBriefsByRun: mocks.listBriefsByRun,
  countBriefExecutions: mocks.countBriefExecutions,
  listActiveProjectBriefs: mocks.listActiveProjectBriefs,
  listLiveBriefExecutions: mocks.listLiveBriefExecutions,
  createExecutionNotice: mocks.createExecutionNotice,
}))

vi.mock('../../preferences/index.js', () => ({
  resolveForProject: mocks.resolveForProject,
}))

vi.mock('../delivery.brief-snapshot.js', () => ({
  takeBriefSnapshot: async () => null,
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

vi.mock('../delivery.decision-references.js', () => ({
  syncDecisionMentions: vi.fn(),
  markDecisionDocsStale: vi.fn(),
}))

import {
  assertBriefParent,
  createBrief,
  updateBrief,
} from '../delivery.plan-service.js'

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
    bodyMarkdown: '# Test',
    objective: null,
    currentRevision: 1,
    issuedAt: null,
    closedAt: null,
    authorExecutionId: null,
    authorUserId: null,
    status: 'draft',
    scopePaths: [] as string[],
    forbiddenPaths: [] as string[],
    recommendedCapability: null,
    position: 0,
    size: null,
    parentBriefId: null,
    parentSections: [] as string[],
    createdAt: 1000n,
    updatedAt: 1000n,
    _count: { successors: 0, executions: 0 },
    ...overrides,
  }
}

describe('Brief composition (05a)', () => {
  let currentRows: Map<string, ReturnType<typeof row>>

  beforeEach(() => {
    vi.resetAllMocks()
    mocks.resolveForProject.mockResolvedValue([])
    currentRows = new Map()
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
    mocks.countBriefExecutions.mockResolvedValue(0)
    mocks.listLiveBriefExecutions.mockResolvedValue([])
    mocks.createExecutionNotice.mockResolvedValue(null)
    mocks.createBrief.mockImplementation(async (params) => {
      const r = row(params.id, {
        ...params,
        createdAt: 1000n,
        updatedAt: 1000n,
      })
      currentRows.set(params.id, r)
      return r
    })
    mocks.updateBrief.mockImplementation(async (id, params) => {
      const existing = currentRows.get(id) ?? row(id)
      const changed =
        (params.title !== undefined && params.title !== existing.title) ||
        (params.objective !== undefined &&
          params.objective !== existing.objective) ||
        (params.bodyMarkdown !== undefined &&
          params.bodyMarkdown !== existing.bodyMarkdown) ||
        (params.scopePaths !== undefined &&
          params.scopePaths.join('\n') !== existing.scopePaths.join('\n')) ||
        (params.forbiddenPaths !== undefined &&
          params.forbiddenPaths.join('\n') !==
            existing.forbiddenPaths.join('\n'))
      const updated = {
        ...existing,
        ...params,
        currentRevision: changed
          ? (existing.currentRevision ?? 1) + 1
          : (existing.currentRevision ?? 1),
      }
      currentRows.set(id, updated)
      return updated
    })
    mocks.listActiveProjectBriefs.mockResolvedValue([])
    mocks.retrieveBriefParentChain.mockResolvedValue([])
  })

  it('warns on creation and blocks incomplete updates before saving', async () => {
    mocks.resolveForProject.mockResolvedValue([
      { key: 'planning.completenessCheck', value: 'warn' },
    ])
    const created = await createBrief('org', 'run_1', {
      key: '01-work',
      title: 'Work',
      bodyMarkdown: '## Goal',
      size: 'small',
    })
    expect(created.error).toBeNull()
    expect(created.data?.missingSections).toContain('Scope')
    expect(mocks.createBrief).toHaveBeenCalledOnce()
    mocks.resolveForProject.mockResolvedValue([
      { key: 'planning.completenessCheck', value: 'block' },
    ])
    mocks.retrieveBrief.mockResolvedValue(row('b_1'))
    const updated = await updateBrief('org', 'b_1', { bodyMarkdown: '## Goal' })
    expect(updated.error).toMatchObject({
      code: 'projects/planning-incomplete',
      httpStatus: 422,
    })
    expect(mocks.updateBrief).not.toHaveBeenCalled()
  })

  it('checks an existing index against Goal and Scope only', async () => {
    mocks.resolveForProject.mockResolvedValue([
      { key: 'planning.completenessCheck', value: 'warn' },
    ])
    const index = row('index', { bodyMarkdown: '## Goal\n## Scope' })
    currentRows.set(index.id, index)
    mocks.retrieveBrief.mockResolvedValue(index)
    mocks.listBriefsByRun.mockResolvedValue([
      index,
      row('child', { parentBriefId: index.id }),
    ])
    const result = await updateBrief('org', index.id, { title: 'Index' })
    expect(result.error).toBeNull()
    expect(result.data).not.toHaveProperty('missingSections')
  })

  // 1. Create with size: 'small', a parent in the same Run and parentSections: ['Contracts']
  it('creates brief with size, parent in same Run, and parentSections, serializing all three fields', async () => {
    const parentRow = row('parent_1', {
      key: 'parent-brief',
      title: 'Parent Brief',
      size: 'large',
    })
    mocks.retrieveBrief.mockResolvedValue(parentRow)

    const result = await createBrief('org', 'run_1', {
      key: 'child-brief',
      title: 'Child Brief',
      bodyMarkdown: '# Child body',
      size: 'small',
      parentBriefId: 'parent_1',
      parentSections: ['Contracts'],
    })

    expect(result.error).toBeNull()
    expect(result.data).toBeDefined()
    expect(result.data?.size).toBe('small')
    expect(result.data?.parentBriefId).toBe('parent_1')
    expect(result.data?.parentSections).toEqual(['Contracts'])
    expect(mocks.createBrief).toHaveBeenCalledWith(
      expect.objectContaining({
        size: 'small',
        parentBriefId: 'parent_1',
        parentSections: ['Contracts'],
      })
    )
  })

  // 2. Parent validation
  describe('assertBriefParent and invalid parent checks', () => {
    it('returns projects/brief-parent-invalid when parent belongs to another Run', async () => {
      const otherRunParent = row('parent_other', {
        runId: 'run_different',
      })
      mocks.retrieveBrief.mockResolvedValue(otherRunParent)

      const directResult = await assertBriefParent(
        'ten_1',
        'run_1',
        null,
        'parent_other'
      )
      expect(directResult?.code).toBe('projects/brief-parent-invalid')
      expect(directResult?.httpStatus).toBe(422)

      const createResult = await createBrief('org', 'run_1', {
        key: 'child-brief',
        title: 'Child Brief',
        bodyMarkdown: 'Body',
        parentBriefId: 'parent_other',
      })
      expect(createResult.error?.code).toBe('projects/brief-parent-invalid')
      expect(createResult.error?.httpStatus).toBe(422)
    })

    it('returns projects/brief-parent-invalid when brief is set as its own parent', async () => {
      const selfResult = await assertBriefParent('ten_1', 'run_1', 'b_1', 'b_1')
      expect(selfResult?.code).toBe('projects/brief-parent-invalid')
      expect(selfResult?.httpStatus).toBe(422)

      mocks.retrieveBrief.mockResolvedValue(row('b_1'))
      const updateResult = await updateBrief('org', 'b_1', {
        parentBriefId: 'b_1',
      })
      expect(updateResult.error?.code).toBe('projects/brief-parent-invalid')
      expect(updateResult.error?.httpStatus).toBe(422)
    })

    it('returns projects/brief-parent-invalid on update when cycle is detected (A parent of B; update A to have parent B)', async () => {
      const briefA = row('b_a')
      const briefB = row('b_b', { parentBriefId: 'b_a' })
      mocks.retrieveBrief.mockImplementation(async (tenantId, id) => {
        if (id === 'b_a') return briefA
        if (id === 'b_b') return briefB
        return null
      })
      // B's upward parent chain is ['b_a']
      mocks.retrieveBriefParentChain.mockResolvedValue(['b_a'])

      const cycleResult = await assertBriefParent(
        'ten_1',
        'run_1',
        'b_a',
        'b_b'
      )
      expect(cycleResult?.code).toBe('projects/brief-parent-invalid')
      expect(cycleResult?.httpStatus).toBe(422)

      const updateResult = await updateBrief('org', 'b_a', {
        parentBriefId: 'b_b',
      })
      expect(updateResult.error?.code).toBe('projects/brief-parent-invalid')
      expect(updateResult.error?.httpStatus).toBe(422)
    })
  })

  // 3. parentSections without a parent -> validation error
  describe('parentSections without parentBriefId', () => {
    it('fails createBriefBodySchema validation when parentSections is given without parentBriefId', () => {
      const parsed = createBriefBodySchema.safeParse({
        key: 'child-brief',
        title: 'Child Brief',
        bodyMarkdown: 'Body',
        parentSections: ['Contracts'],
      })
      expect(parsed.success).toBe(false)
      if (!parsed.success) {
        expect(parsed.error.issues[0]?.message).toBe(
          'parentSections require parentBriefId.'
        )
        expect(parsed.error.issues[0]?.path).toEqual(['parentSections'])
      }
    })

    it('rejects updateBrief when parentSections is given but brief has no parentBriefId', async () => {
      const existing = row('b_1', { parentBriefId: null })
      mocks.retrieveBrief.mockResolvedValue(existing)

      const result = await updateBrief('org', 'b_1', {
        parentSections: ['Contracts'],
      })
      expect(result.error?.code).toBe('projects/invalid-request')
      expect(result.error?.httpStatus).toBe(400)
    })

    it('rejects updateBrief when parentBriefId is cleared to null while parentSections remain', async () => {
      const existing = row('b_1', {
        parentBriefId: 'parent_1',
        parentSections: ['Contracts'],
      })
      mocks.retrieveBrief.mockResolvedValue(existing)

      const result = await updateBrief('org', 'b_1', {
        parentBriefId: null,
      })
      expect(result.error?.code).toBe('projects/invalid-request')
      expect(result.error?.httpStatus).toBe(400)
    })
  })

  // 4. Editing a Brief that has run makes a revision instead of a conflict and notifies running workers
  describe('Revisions after execution', () => {
    it('allows editing an executed brief, records a revision note, and notifies running workers', async () => {
      const existing = row('b_1', {
        bodyMarkdown: '## Goal\nOld body',
        size: 'small',
      })
      currentRows.set(existing.id, existing)
      mocks.retrieveBrief.mockResolvedValue(existing)
      mocks.countBriefExecutions.mockResolvedValue(1)
      mocks.listLiveBriefExecutions.mockResolvedValue([
        { id: 'exe_worker_1', briefRevisionId: 'impbrfr_1', briefRevision: { revision: 1 } },
      ])

      const result = await updateBrief('org', 'b_1', {
        bodyMarkdown: '## Goal\nUpdated body',
        revisionNote: 'Clarify scope',
      })
      expect(result.error).toBeNull()
      expect(result.data?.currentRevision).toBe(2)
      expect(mocks.updateBrief).toHaveBeenCalledWith(
        'b_1',
        expect.objectContaining({
          bodyMarkdown: '## Goal\nUpdated body',
          revision: expect.objectContaining({ note: 'Clarify scope' }),
        })
      )
      expect(mocks.createExecutionNotice).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientExecutionId: 'exe_worker_1',
          kind: 'brief.changed',
          dedupeKey: 'brief-changed:b_1:r2:exe_worker_1',
        })
      )
    })

    it('stores the data level on creation and update', async () => {
      const created = await createBrief('org', 'run_1', {
        key: '01-data',
        title: 'Data',
        bodyMarkdown: '## Goal\n## Scope',
        dataLevel: 'restricted',
      })
      expect(created.error).toBeNull()
      expect(mocks.createBrief).toHaveBeenCalledWith(
        expect.objectContaining({ dataLevel: 'restricted' })
      )
      mocks.retrieveBrief.mockResolvedValue(row('b_2', { dataLevel: null }))
      await updateBrief('org', 'b_2', { dataLevel: 'confidential' })
      expect(mocks.updateBrief).toHaveBeenCalledWith(
        'b_2',
        expect.objectContaining({ dataLevel: 'confidential' })
      )
    })
  })
})
