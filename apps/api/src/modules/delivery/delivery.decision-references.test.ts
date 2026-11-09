import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  retrieveDecision: vi.fn(),
  retrieveDecisionByNumber: vi.fn(),
  findPlanByKey: vi.fn(),
  targetExists: vi.fn(),
  upsertDecisionReference: vi.fn(),
  deleteDecisionReferences: vi.fn(),
  listDecisionReferences: vi.fn(),
  listReferencesToTarget: vi.fn(),
  listCodePathReferences: vi.fn(),
  deleteParsedReferencesExcept: vi.fn(),
  docsSectionUpdateMany: vi.fn(),
}))

vi.mock('../../db/index.js', () => ({
  prisma: {
    docsSection: {
      updateMany: mocks.docsSectionUpdateMany,
    },
  },
}))

vi.mock('./delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
}))

vi.mock('./delivery.repository.js', () => ({
  retrieveDecision: mocks.retrieveDecision,
  retrieveDecisionByNumber: mocks.retrieveDecisionByNumber,
  findPlanByKey: mocks.findPlanByKey,
  targetExists: mocks.targetExists,
  upsertDecisionReference: mocks.upsertDecisionReference,
  deleteDecisionReferences: mocks.deleteDecisionReferences,
  listDecisionReferences: mocks.listDecisionReferences,
  listReferencesToTarget: mocks.listReferencesToTarget,
  listCodePathReferences: mocks.listCodePathReferences,
  deleteParsedReferencesExcept: mocks.deleteParsedReferencesExcept,
}))

const {
  updateDecisionReferences,
  listForDecision,
  listForTarget,
  syncDecisionMentions,
  markDecisionDocsStale,
} = await import('./delivery.decision-references.js')

describe('delivery.decision-references service (04c)', () => {
  const tenantId = 'ten_1'
  const organizationId = 'org_1'
  const projectId = 'prj_1'

  const mockDecision = (
    id: string,
    overrides: Record<string, unknown> = {}
  ) => ({
    id,
    tenantId,
    projectId,
    planId: 'plan_1',
    phaseId: null,
    runId: null,
    stepId: null,
    title: `Decision ${id}`,
    kind: 'decision',
    createdByUserId: 'usr_1',
    createdByExecutionId: null,
    decisionMarkdown: 'Decision markdown',
    rationaleMarkdown: 'Rationale',
    status: 'accepted',
    supersededById: null,
    createdAt: 1000n,
    updatedAt: 1000n,
    number: 1,
    contextMarkdown: '',
    alternatives: [],
    consequencesMarkdown: '',
    verificationMarkdown: '',
    decidedAt: 1000n,
    decidedByUserId: 'usr_1',
    decidedByExecutionId: null,
    provenance: 'native',
    sourceRef: null,
    currentRevision: 3,
    plan: { key: 'PLAN' },
    ...overrides,
  })

  const mockRefRow = (id: string, overrides: Record<string, unknown> = {}) => ({
    id,
    tenantId,
    decisionId: 'dec_1',
    targetType: 'brief',
    targetId: 'brief_1',
    targetBlockId: '',
    relation: 'governs',
    pinnedRevision: null,
    provenance: 'native',
    createdByUserId: 'usr_1',
    createdByExecutionId: null,
    createdAt: 1000n,
    ...overrides,
  })

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.resolveEnabledTenant.mockResolvedValue({
      data: { id: tenantId },
      error: null,
    })
    mocks.retrieveDecision.mockResolvedValue(mockDecision('dec_1'))
    mocks.targetExists.mockResolvedValue(true)
    mocks.listDecisionReferences.mockResolvedValue([])
    mocks.listReferencesToTarget.mockResolvedValue([])
    mocks.listCodePathReferences.mockResolvedValue([])
    mocks.upsertDecisionReference.mockImplementation(async (params) =>
      mockRefRow('ref_1', params)
    )
    mocks.deleteDecisionReferences.mockResolvedValue({ count: 1 })
    mocks.deleteParsedReferencesExcept.mockResolvedValue({ count: 0 })
    mocks.docsSectionUpdateMany.mockResolvedValue({ count: 1 })
  })

  it('adds a governs link to a Brief', async () => {
    const result = await updateDecisionReferences(
      organizationId,
      'dec_1',
      {
        add: [
          {
            targetType: 'brief',
            targetId: 'brief_1',
            relation: 'governs',
          },
        ],
      },
      { userId: 'usr_1', executionId: null }
    )

    expect(result.error).toBeNull()
    expect(mocks.targetExists).toHaveBeenCalledWith(
      tenantId,
      'brief',
      'brief_1'
    )
    expect(mocks.upsertDecisionReference).toHaveBeenCalledWith({
      tenantId,
      decisionId: 'dec_1',
      targetType: 'brief',
      targetId: 'brief_1',
      targetBlockId: '',
      relation: 'governs',
      pinnedRevision: null,
      provenance: 'native',
      createdByUserId: 'usr_1',
      createdByExecutionId: null,
    })
  })

  it('add conflicts-with to an Issue returns projects/decision-reference-invalid', async () => {
    const result = await updateDecisionReferences(
      organizationId,
      'dec_1',
      {
        add: [
          {
            targetType: 'issue',
            targetId: 'issue_1',
            relation: 'conflicts-with',
          },
        ],
      },
      { userId: 'usr_1', executionId: null }
    )

    expect(result.error?.code).toBe('projects/decision-reference-invalid')
    expect(mocks.upsertDecisionReference).not.toHaveBeenCalled()
  })

  it('add to a missing target returns projects/decision-reference-invalid', async () => {
    mocks.targetExists.mockResolvedValueOnce(false)

    const result = await updateDecisionReferences(
      organizationId,
      'dec_1',
      {
        add: [
          {
            targetType: 'goal',
            targetId: 'goal_missing',
            relation: 'implements',
          },
        ],
      },
      { userId: 'usr_1', executionId: null }
    )

    expect(result.error?.code).toBe('projects/decision-reference-invalid')
    expect(mocks.upsertDecisionReference).not.toHaveBeenCalled()
  })

  it('pinRevision stores currentRevision', async () => {
    mocks.retrieveDecision.mockResolvedValue(
      mockDecision('dec_1', { currentRevision: 5 })
    )

    const result = await updateDecisionReferences(
      organizationId,
      'dec_1',
      {
        add: [
          {
            targetType: 'plan',
            targetId: 'plan_1',
            relation: 'governs',
            pinRevision: true,
          },
        ],
      },
      { userId: 'usr_1', executionId: null }
    )

    expect(result.error).toBeNull()
    expect(mocks.upsertDecisionReference).toHaveBeenCalledWith(
      expect.objectContaining({
        pinnedRevision: 5,
      })
    )
  })

  it('remove deletes matching decision references', async () => {
    const result = await updateDecisionReferences(
      organizationId,
      'dec_1',
      {
        remove: [
          {
            targetType: 'brief',
            targetId: 'brief_1',
            relation: 'governs',
          },
        ],
      },
      { userId: 'usr_1', executionId: null }
    )

    expect(result.error).toBeNull()
    expect(mocks.deleteDecisionReferences).toHaveBeenCalledWith(
      tenantId,
      'dec_1',
      'brief',
      'brief_1',
      'governs'
    )
  })

  it('referencedBy lists links from other Decisions', async () => {
    const dec2 = mockDecision('dec_2', { number: 2 })
    mocks.retrieveDecision.mockResolvedValue(dec2)
    mocks.listReferencesToTarget.mockResolvedValueOnce([
      mockRefRow('ref_incoming', {
        decisionId: 'dec_1',
        targetType: 'decision',
        targetId: 'dec_2',
        relation: 'conflicts-with',
      }),
    ])

    const result = await listForDecision(organizationId, 'dec_2')

    expect(result.error).toBeNull()
    expect(result.data?.referencedBy).toHaveLength(1)
    expect(result.data?.referencedBy[0].decisionId).toBe('dec_1')
    expect(result.data?.referencedBy[0].targetId).toBe('dec_2')
    expect(result.data?.referencedBy[0].relation).toBe('conflicts-with')
  })

  it('a code-path link repo1:apps/api/** applies to repo1:apps/api/src/x.ts but not repo1:sdk/x.ts or repo2:apps/api/x.ts', async () => {
    const dec = mockDecision('dec_1')
    mocks.retrieveDecision.mockResolvedValue(dec)
    mocks.listCodePathReferences.mockImplementation(async (_tid, repoId) => {
      if (repoId === 'repo1') {
        return [
          mockRefRow('ref_cp', {
            decisionId: 'dec_1',
            targetType: 'code-path',
            targetId: 'repo1:apps/api/**',
            relation: 'governs',
          }),
        ]
      }
      return []
    })

    // 1. Matches repo1:apps/api/src/x.ts
    const match = await listForTarget(organizationId, {
      targetType: 'code-path',
      targetId: 'repo1:apps/api/src/x.ts',
    })
    expect(match.error).toBeNull()
    expect(match.data).toHaveLength(1)
    expect(match.data?.[0].reference.id).toBe('ref_cp')
    expect(match.data?.[0].decision.id).toBe('dec_1')

    // 2. Does not match repo1:sdk/x.ts
    const nonMatchPath = await listForTarget(organizationId, {
      targetType: 'code-path',
      targetId: 'repo1:sdk/x.ts',
    })
    expect(nonMatchPath.error).toBeNull()
    expect(nonMatchPath.data).toHaveLength(0)

    // 3. Does not match repo2:apps/api/x.ts
    const nonMatchRepo = await listForTarget(organizationId, {
      targetType: 'code-path',
      targetId: 'repo2:apps/api/x.ts',
    })
    expect(nonMatchRepo.error).toBeNull()
    expect(nonMatchRepo.data).toHaveLength(0)
  })

  it('syncDecisionMentions adds parsed links for [[decision:D01]] and [[decision:OTHER/D02]], removes a parsed link no longer mentioned, keeps native links, and swallows a repository error', async () => {
    mocks.findPlanByKey.mockImplementation(async (_tid, _pid, key) => {
      if (key === 'OTHER') return { id: 'plan_other' }
      return null
    })
    mocks.retrieveDecisionByNumber.mockImplementation(
      async (_tid, planScope, num) => {
        if (planScope === 'plan_curr' && num === 1) {
          return mockDecision('dec_1', { number: 1, planId: 'plan_curr' })
        }
        if (planScope === 'plan_other' && num === 2) {
          return mockDecision('dec_2', { number: 2, planId: 'plan_other' })
        }
        return null
      }
    )

    const markdown =
      'Mentions [[decision:D01]] and cross-plan [[decision:OTHER/D02]].'

    await syncDecisionMentions(
      tenantId,
      {
        targetType: 'brief',
        targetId: 'brief_1',
        projectId,
        planId: 'plan_curr',
        markdown,
      },
      { userId: null, executionId: 'exec_1' }
    )

    expect(mocks.upsertDecisionReference).toHaveBeenCalledWith({
      tenantId,
      decisionId: 'dec_1',
      targetType: 'brief',
      targetId: 'brief_1',
      targetBlockId: '',
      relation: 'governs',
      provenance: 'parsed',
      createdByUserId: null,
      createdByExecutionId: 'exec_1',
    })
    expect(mocks.upsertDecisionReference).toHaveBeenCalledWith({
      tenantId,
      decisionId: 'dec_2',
      targetType: 'brief',
      targetId: 'brief_1',
      targetBlockId: '',
      relation: 'governs',
      provenance: 'parsed',
      createdByUserId: null,
      createdByExecutionId: 'exec_1',
    })
    expect(mocks.deleteParsedReferencesExcept).toHaveBeenCalledWith(
      tenantId,
      'brief',
      'brief_1',
      ['dec_1', 'dec_2'],
      'governs'
    )

    // Swallows a repository error
    mocks.upsertDecisionReference.mockRejectedValueOnce(
      new Error('DB connection failed')
    )
    await expect(
      syncDecisionMentions(tenantId, {
        targetType: 'brief',
        targetId: 'brief_1',
        projectId,
        planId: 'plan_curr',
        markdown,
      })
    ).resolves.not.toThrow()
  })

  it('markDecisionDocsStale marks all sections of page when no block, or specific section when targetBlockId set', async () => {
    mocks.listDecisionReferences.mockResolvedValueOnce([
      mockRefRow('ref_1', {
        targetType: 'doc',
        targetId: 'page_P',
        targetBlockId: '',
      }),
    ])
    mocks.docsSectionUpdateMany.mockResolvedValueOnce({ count: 3 })

    const total1 = await markDecisionDocsStale(tenantId, 'dec_1')
    expect(total1).toBe(3)
    expect(mocks.docsSectionUpdateMany).toHaveBeenCalledWith({
      where: { tenantId, pageId: 'page_P' },
      data: { possiblyStale: true },
    })

    mocks.docsSectionUpdateMany.mockClear()
    mocks.listDecisionReferences.mockResolvedValueOnce([
      mockRefRow('ref_2', {
        targetType: 'doc',
        targetId: 'page_P',
        targetBlockId: 'api',
      }),
    ])
    mocks.docsSectionUpdateMany.mockResolvedValueOnce({ count: 1 })

    const total2 = await markDecisionDocsStale(tenantId, 'dec_1')
    expect(total2).toBe(1)
    expect(mocks.docsSectionUpdateMany).toHaveBeenCalledWith({
      where: { tenantId, pageId: 'page_P', key: 'api' },
      data: { possiblyStale: true },
    })
  })

  it('markDecisionDocsStale swallows a repository error and returns 0', async () => {
    mocks.listDecisionReferences.mockRejectedValueOnce(
      new Error('DB failure loading references')
    )
    const result1 = await markDecisionDocsStale(tenantId, 'dec_1')
    expect(result1).toBe(0)

    mocks.listDecisionReferences.mockResolvedValueOnce([
      mockRefRow('ref_1', { targetType: 'doc', targetId: 'page_P' }),
    ])
    mocks.docsSectionUpdateMany.mockRejectedValueOnce(
      new Error('DB failure updating sections')
    )
    const result2 = await markDecisionDocsStale(tenantId, 'dec_1')
    expect(result2).toBe(0)
  })

  it('syncDecisionMentions with relation documents adds parsed documents reference and subsequent sync without mention removes only documents relation', async () => {
    mocks.findPlanByKey.mockResolvedValueOnce({ id: 'plan_pk' })
    mocks.retrieveDecisionByNumber.mockResolvedValueOnce(
      mockDecision('dec_doc_1', { number: 1, planId: 'plan_pk' })
    )

    await syncDecisionMentions(
      tenantId,
      {
        targetType: 'doc',
        targetId: 'page_1',
        projectId,
        planId: null,
        markdown: 'Mentions [[decision:PLANKEY/D01]] in doc.',
        relation: 'documents',
      },
      { userId: null, executionId: 'exec_1' }
    )

    expect(mocks.upsertDecisionReference).toHaveBeenCalledWith({
      tenantId,
      decisionId: 'dec_doc_1',
      targetType: 'doc',
      targetId: 'page_1',
      targetBlockId: '',
      relation: 'documents',
      provenance: 'parsed',
      createdByUserId: null,
      createdByExecutionId: 'exec_1',
    })
    expect(mocks.deleteParsedReferencesExcept).toHaveBeenCalledWith(
      tenantId,
      'doc',
      'page_1',
      ['dec_doc_1'],
      'documents'
    )

    mocks.upsertDecisionReference.mockClear()
    mocks.deleteParsedReferencesExcept.mockClear()

    await syncDecisionMentions(
      tenantId,
      {
        targetType: 'doc',
        targetId: 'page_1',
        projectId,
        planId: null,
        markdown: 'No mentions anymore.',
        relation: 'documents',
      },
      { userId: null, executionId: 'exec_1' }
    )

    expect(mocks.upsertDecisionReference).not.toHaveBeenCalled()
    expect(mocks.deleteParsedReferencesExcept).toHaveBeenCalledWith(
      tenantId,
      'doc',
      'page_1',
      [],
      'documents'
    )
  })
})
