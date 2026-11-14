import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Request, Response } from 'express'
import { getError } from '../../http/errors.js'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  retrieveDecision: vi.fn(),
  listDecisionRevisions: vi.fn(),
  listProjectDecisionsWithReferences: vi.fn(),
  listDecisionReferences: vi.fn(),
  listReferencesToTarget: vi.fn(),
  targetExists: vi.fn(),
  prismaDecisionFindMany: vi.fn(),
  findPageSummary: vi.fn(),
  prismaBriefFindFirst: vi.fn(),
  prismaIssueFindFirst: vi.fn(),
  prismaGoalFindFirst: vi.fn(),
  findPlanSummary: vi.fn(),
  prismaPlanPhaseFindFirst: vi.fn(),
  prismaSoftwareEntityFindFirst: vi.fn(),
  prismaRepositoryFindFirst: vi.fn(),
  prismaCodePullRequestFindFirst: vi.fn(),
}))

vi.mock('../docs/index.js', () => ({
  findPageSummary: mocks.findPageSummary,
}))
vi.mock('../plans/index.js', () => ({
  findPlanSummary: mocks.findPlanSummary,
}))
vi.mock('../../db/index.js', () => ({
  prisma: {
    decision: {
      findMany: mocks.prismaDecisionFindMany,
    },
    brief: {
      findFirst: mocks.prismaBriefFindFirst,
    },
    issue: {
      findFirst: mocks.prismaIssueFindFirst,
    },
    goal: {
      findFirst: mocks.prismaGoalFindFirst,
    },
    planPhase: {
      findFirst: mocks.prismaPlanPhaseFindFirst,
    },
    softwareEntity: {
      findFirst: mocks.prismaSoftwareEntityFindFirst,
    },
    repository: {
      findFirst: mocks.prismaRepositoryFindFirst,
    },
    codePullRequest: {
      findFirst: mocks.prismaCodePullRequestFindFirst,
    },
  },
}))

vi.mock('./delivery.service.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
}))

vi.mock('./delivery.repository.js', () => ({
  retrieveDecision: mocks.retrieveDecision,
  listDecisionRevisions: mocks.listDecisionRevisions,
  listProjectDecisionsWithReferences: mocks.listProjectDecisionsWithReferences,
  listDecisionReferences: mocks.listDecisionReferences,
  listReferencesToTarget: mocks.listReferencesToTarget,
  targetExists: mocks.targetExists,
}))

const { decisionHistory, decisionImpact, decisionChecks } =
  await import('./delivery.decision-insights.js')

const {
  decisionHistory: controllerDecisionHistory,
  decisionImpact: controllerDecisionImpact,
  decisionChecks: controllerDecisionChecks,
} = await import('./delivery.controller.js')

describe('delivery.decision-insights service (04d)', () => {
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

  const mockRevision = (
    id: string,
    revision: number,
    overrides: Record<string, unknown> = {}
  ) => ({
    id,
    tenantId,
    decisionId: 'dec_1',
    revision,
    title: `Decision rev ${revision}`,
    decisionMarkdown: `Markdown rev ${revision}`,
    rationaleMarkdown: 'Rationale',
    contextMarkdown: 'Context',
    alternatives: [{ option: 'opt', reason: 'rsn' }],
    consequencesMarkdown: 'Consequences',
    verificationMarkdown: 'Verification',
    note: revision > 1 ? `Update note ${revision}` : null,
    createdByUserId: 'usr_1',
    createdByExecutionId: null,
    createdAt: BigInt(1000 + revision * 100),
    ...overrides,
  })

  const mockRefRow = (
    id: string,
    targetType: string,
    targetId: string,
    relation: string,
    overrides: Record<string, unknown> = {}
  ) => ({
    id,
    tenantId,
    decisionId: 'dec_1',
    targetType,
    targetId,
    targetBlockId: '',
    relation,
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
    mocks.listDecisionRevisions.mockResolvedValue([])
    mocks.listProjectDecisionsWithReferences.mockResolvedValue([])
    mocks.listDecisionReferences.mockResolvedValue([])
    mocks.listReferencesToTarget.mockResolvedValue([])
    mocks.targetExists.mockResolvedValue(true)
    mocks.prismaDecisionFindMany.mockResolvedValue([])
    mocks.findPageSummary.mockResolvedValue(null)
    mocks.prismaBriefFindFirst.mockResolvedValue(null)
    mocks.prismaIssueFindFirst.mockResolvedValue(null)
    mocks.prismaGoalFindFirst.mockResolvedValue(null)
    mocks.findPlanSummary.mockResolvedValue(null)
    mocks.prismaPlanPhaseFindFirst.mockResolvedValue(null)
    mocks.prismaSoftwareEntityFindFirst.mockResolvedValue(null)
    mocks.prismaRepositoryFindFirst.mockResolvedValue(null)
    mocks.prismaCodePullRequestFindFirst.mockResolvedValue(null)
  })

  describe('decisionHistory', () => {
    it('returns 3 revisions newest first with supersedes and supersededBy filled', async () => {
      const rev3 = mockRevision('rev_3', 3)
      const rev2 = mockRevision('rev_2', 2)
      const rev1 = mockRevision('rev_1', 1)
      mocks.listDecisionRevisions.mockResolvedValue([rev3, rev2, rev1])

      const currentDecision = mockDecision('dec_1', {
        number: 2,
        supersededById: 'dec_new',
      })
      mocks.retrieveDecision.mockImplementation(async (_tenantId, id) => {
        if (id === 'dec_1') return currentDecision
        if (id === 'dec_new')
          return mockDecision('dec_new', {
            number: 3,
            title: 'Newer Decision',
          })
        return null
      })

      const olderDecision = mockDecision('dec_old', {
        number: 1,
        title: 'Older Decision',
        supersededById: 'dec_1',
      })
      mocks.prismaDecisionFindMany.mockResolvedValue([olderDecision])

      const result = await decisionHistory(organizationId, 'dec_1')

      expect(result.error).toBeNull()
      expect(result.data).toBeDefined()
      const data = result.data!
      expect(data.revisions.length).toBe(3)
      expect(data.revisions[0].id).toBe('rev_3')
      expect(data.revisions[0].revision).toBe(3)
      expect(data.revisions[1].id).toBe('rev_2')
      expect(data.revisions[1].revision).toBe(2)
      expect(data.revisions[2].id).toBe('rev_1')
      expect(data.revisions[2].revision).toBe(1)

      expect(data.supersedes.length).toBe(1)
      expect(data.supersedes[0].id).toBe('dec_old')
      expect(data.supersedes[0].displayId).toBe('D01')

      expect(data.supersededBy).not.toBeNull()
      expect(data.supersededBy!.id).toBe('dec_new')
      expect(data.supersededBy!.displayId).toBe('D03')
    })

    it('returns projects/decision-not-found when decision does not exist', async () => {
      mocks.retrieveDecision.mockResolvedValue(null)

      const result = await decisionHistory(organizationId, 'dec_missing')

      expect(result.data).toBeNull()
      expect(result.error).toBeDefined()
      expect(result.error!.code).toBe('projects/decision-not-found')
    })

    it('returns tenant resolution error when tenant disabled or not found', async () => {
      mocks.resolveEnabledTenant.mockResolvedValue({
        data: null,
        error: getError('projects/delivery-disabled'),
      })

      const result = await decisionHistory(organizationId, 'dec_1')

      expect(result.data).toBeNull()
      expect(result.error).toBeDefined()
      expect(result.error!.code).toBe('projects/delivery-disabled')
    })
  })

  describe('decisionImpact', () => {
    it('returns doc 1, briefs 1 (open only), issues 1, codePaths 1, and conflicts for accepted decision', async () => {
      mocks.listDecisionReferences.mockResolvedValue([
        mockRefRow('ref_doc', 'doc', 'doc_1', 'governs'),
        mockRefRow('ref_open_brief', 'brief', 'brief_open', 'implements'),
        mockRefRow('ref_done_brief', 'brief', 'brief_done', 'implements'),
        mockRefRow('ref_issue', 'issue', 'iss_1', 'implements'),
        mockRefRow(
          'ref_path',
          'code-path',
          'repo_1:src/core/auth.ts',
          'governs'
        ),
        mockRefRow('ref_goal', 'goal', 'goal_1', 'supports'),
        mockRefRow('ref_plan', 'plan', 'plan_1', 'governs'),
        mockRefRow('ref_phase', 'phase', 'phase_1', 'implements'),
        mockRefRow('ref_entity', 'software-entity', 'entity_1', 'documents'),
        mockRefRow('ref_pr', 'pull-request', 'pr_1', 'implements'),
        mockRefRow('ref_exec', 'execution', 'exec_1', 'supports'),
        mockRefRow('ref_rep', 'report', 'rep_1', 'supports'),
        mockRefRow('ref_missing', 'doc', 'doc_missing', 'governs'),
        mockRefRow(
          'ref_conf_acc',
          'decision',
          'dec_conf_acc',
          'conflicts-with'
        ),
        mockRefRow(
          'ref_conf_prop',
          'decision',
          'dec_conf_prop',
          'conflicts-with'
        ),
      ])

      mocks.listReferencesToTarget.mockResolvedValue([
        mockRefRow('ref_from_acc', 'decision', 'dec_1', 'conflicts-with', {
          decisionId: 'dec_from_acc',
        }),
      ])

      mocks.findPageSummary.mockImplementation(async (_tenantId, id) => {
        if (id === 'doc_1')
          return {
            id: 'doc_1',
            title: 'Architecture Guide',
            lifecycle: 'active',
          }
        return null
      })
      mocks.prismaBriefFindFirst.mockImplementation(async ({ where }) => {
        if (where.id === 'brief_open')
          return { id: 'brief_open', title: 'Active Brief', status: 'ready' }
        if (where.id === 'brief_done')
          return {
            id: 'brief_done',
            title: 'Completed Brief',
            status: 'completed',
          }
        return null
      })
      mocks.prismaIssueFindFirst.mockImplementation(async ({ where }) => {
        if (where.id === 'iss_1')
          return {
            id: 'iss_1',
            identifier: 'ENG-10',
            title: 'Fix issue',
            status: 'in-progress',
          }
        return null
      })
      mocks.prismaRepositoryFindFirst.mockImplementation(async ({ where }) => {
        if (where.id === 'repo_1') return { id: 'repo_1' }
        return null
      })
      mocks.prismaGoalFindFirst.mockImplementation(async ({ where }) => {
        if (where.id === 'goal_1')
          return { id: 'goal_1', name: 'Q4 Milestone', status: 'open' }
        return null
      })
      mocks.findPlanSummary.mockImplementation(async (_tenantId, id) => {
        if (id === 'plan_1')
          return { id: 'plan_1', title: 'Plan 1', status: 'active' }
        return null
      })
      mocks.prismaPlanPhaseFindFirst.mockImplementation(async ({ where }) => {
        if (where.id === 'phase_1')
          return { id: 'phase_1', title: 'Phase 1', status: 'in-progress' }
        return null
      })
      mocks.prismaSoftwareEntityFindFirst.mockImplementation(
        async ({ where }) => {
          if (where.id === 'entity_1')
            return { id: 'entity_1', name: 'AuthService', lifecycle: 'active' }
          return null
        }
      )
      mocks.prismaCodePullRequestFindFirst.mockImplementation(
        async ({ where }) => {
          if (where.id === 'pr_1')
            return { id: 'pr_1', title: 'PR 1', state: 'open' }
          return null
        }
      )

      mocks.retrieveDecision.mockImplementation(async (_tenantId, id) => {
        if (id === 'dec_1') return mockDecision('dec_1')
        if (id === 'dec_conf_acc')
          return mockDecision('dec_conf_acc', {
            title: 'Accepted Conflicting',
            status: 'accepted',
            number: 2,
          })
        if (id === 'dec_conf_prop')
          return mockDecision('dec_conf_prop', {
            title: 'Proposed Conflicting',
            status: 'proposed',
            number: 3,
          })
        if (id === 'dec_from_acc')
          return mockDecision('dec_from_acc', {
            title: 'Incoming Accepted Conflicting',
            status: 'accepted',
            number: 4,
          })
        return null
      })

      const result = await decisionImpact(organizationId, 'dec_1')

      expect(result.error).toBeNull()
      expect(result.data).toBeDefined()
      const data = result.data!

      expect(data.docs.length).toBe(1)
      expect(data.docs[0].id).toBe('doc_1')
      expect(data.docs[0].label).toBe('Architecture Guide')

      expect(data.briefs.length).toBe(1)
      expect(data.briefs[0].id).toBe('brief_open')
      expect(data.briefs[0].label).toBe('Active Brief')
      expect(data.briefs[0].status).toBe('ready')

      expect(data.issues.length).toBe(1)
      expect(data.issues[0].id).toBe('iss_1')
      expect(data.issues[0].label).toBe('ENG-10 Fix issue')

      expect(data.codePaths.length).toBe(1)
      expect(data.codePaths[0].id).toBe('repo_1:src/core/auth.ts')
      expect(data.codePaths[0].label).toBe('src/core/auth.ts')
      expect(data.codePaths[0].status).toBeNull()

      expect(data.goals.length).toBe(1)
      expect(data.goals[0].label).toBe('Q4 Milestone')

      expect(data.plans.length).toBe(1)
      expect(data.plans[0].label).toBe('Plan 1')

      expect(data.phases.length).toBe(1)
      expect(data.phases[0].label).toBe('Phase 1')

      expect(data.softwareEntities.length).toBe(1)
      expect(data.softwareEntities[0].label).toBe('AuthService')

      expect(data.pullRequests.length).toBe(1)
      expect(data.pullRequests[0].label).toBe('PR 1')

      expect(data.conflicts.length).toBe(2)
      const conflictIds = data.conflicts.map((c) => c.id)
      expect(conflictIds).toContain('dec_conf_acc')
      expect(conflictIds).toContain('dec_from_acc')
      expect(conflictIds).not.toContain('dec_conf_prop')
    })

    it('returns projects/decision-not-found when decision does not exist', async () => {
      mocks.retrieveDecision.mockResolvedValue(null)

      const result = await decisionImpact(organizationId, 'dec_missing')

      expect(result.data).toBeNull()
      expect(result.error).toBeDefined()
      expect(result.error!.code).toBe('projects/decision-not-found')
    })
  })

  describe('decisionChecks', () => {
    it('returns [] on a clean project', async () => {
      mocks.listProjectDecisionsWithReferences.mockResolvedValue([
        {
          ...mockDecision('dec_1', { number: 1, sourceRef: 'ref-1' }),
          references: [],
        },
        {
          ...mockDecision('dec_2', { number: 2, sourceRef: 'ref-2' }),
          references: [],
        },
      ])

      const result = await decisionChecks(organizationId, projectId)

      expect(result.error).toBeNull()
      expect(result.data).toEqual([])
    })

    it('detects conflicting-accepted with exact detail string and smaller id as decisionId', async () => {
      const dec1 = {
        ...mockDecision('dec_01', {
          number: 1,
          status: 'accepted',
        }),
        references: [
          mockRefRow('ref_1', 'decision', 'dec_02', 'conflicts-with', {
            decisionId: 'dec_01',
          }),
        ],
      }
      const dec2 = {
        ...mockDecision('dec_02', {
          number: 2,
          status: 'accepted',
        }),
        references: [],
      }

      mocks.listProjectDecisionsWithReferences.mockResolvedValue([dec1, dec2])

      const result = await decisionChecks(organizationId, projectId)

      expect(result.error).toBeNull()
      expect(result.data).toEqual([
        {
          code: 'conflicting-accepted',
          decisionId: 'dec_01',
          detail: 'Conflicts with D02.',
        },
      ])
    })

    it('detects supersede-chain-broken when superseding itself', async () => {
      const dec1 = {
        ...mockDecision('dec_self', {
          number: 1,
          supersededById: 'dec_self',
        }),
        references: [],
      }

      mocks.listProjectDecisionsWithReferences.mockResolvedValue([dec1])

      const result = await decisionChecks(organizationId, projectId)

      expect(result.error).toBeNull()
      expect(result.data).toEqual([
        {
          code: 'supersede-chain-broken',
          decisionId: 'dec_self',
          detail: 'Supersedes itself.',
        },
      ])
    })

    it('detects supersede-chain-broken when pointing to a rejected decision', async () => {
      const dec1 = {
        ...mockDecision('dec_1', {
          number: 1,
          supersededById: 'dec_rej',
        }),
        references: [],
      }
      const decRej = {
        ...mockDecision('dec_rej', {
          number: 4,
          status: 'rejected',
        }),
        references: [],
      }

      mocks.listProjectDecisionsWithReferences.mockResolvedValue([dec1, decRej])

      const result = await decisionChecks(organizationId, projectId)

      expect(result.error).toBeNull()
      expect(result.data).toEqual([
        {
          code: 'supersede-chain-broken',
          decisionId: 'dec_1',
          detail: 'Superseded by D04, which is rejected.',
        },
      ])
    })

    it('detects superseded-without-successor with exact detail string', async () => {
      const dec1 = {
        ...mockDecision('dec_1', {
          number: 1,
          status: 'superseded',
          supersededById: null,
        }),
        references: [],
      }

      mocks.listProjectDecisionsWithReferences.mockResolvedValue([dec1])

      const result = await decisionChecks(organizationId, projectId)

      expect(result.error).toBeNull()
      expect(result.data).toEqual([
        {
          code: 'superseded-without-successor',
          decisionId: 'dec_1',
          detail: 'Superseded, but no successor is recorded.',
        },
      ])
    })

    it('detects dangling-reference with exact detail string', async () => {
      const dec1 = {
        ...mockDecision('dec_1', {
          number: 1,
        }),
        references: [
          mockRefRow('ref_1', 'brief', 'brief_missing', 'governs', {
            decisionId: 'dec_1',
          }),
        ],
      }

      mocks.listProjectDecisionsWithReferences.mockResolvedValue([dec1])
      mocks.targetExists.mockResolvedValue(false)

      const result = await decisionChecks(organizationId, projectId)

      expect(result.error).toBeNull()
      expect(result.data).toEqual([
        {
          code: 'dangling-reference',
          decisionId: 'dec_1',
          detail: 'Links to a missing brief brief_missing.',
        },
      ])
    })

    it('reports a document reference left after its Plan and documents are deleted', async () => {
      mocks.listProjectDecisionsWithReferences.mockResolvedValue([
        {
          ...mockDecision('dec_1', { number: 1 }),
          references: [
            mockRefRow('ref_doc', 'plan-document', 'pdoc_deleted', 'supports', {
              decisionId: 'dec_1',
            }),
          ],
        },
      ])
      mocks.targetExists.mockResolvedValue(false)
      const result = await decisionChecks(organizationId, projectId)
      expect(result.data).toContainEqual({
        code: 'dangling-reference',
        decisionId: 'dec_1',
        detail: 'Links to a missing plan-document pdoc_deleted.',
      })
      expect(mocks.targetExists).toHaveBeenCalledWith(
        tenantId,
        'plan-document',
        'pdoc_deleted'
      )
    })

    it('detects duplicate-source with exact detail string for each decision', async () => {
      const dec1 = {
        ...mockDecision('dec_1', {
          number: 10,
          sourceRef: 'https://example.com/adr-1',
        }),
        references: [],
      }
      const dec2 = {
        ...mockDecision('dec_2', {
          number: 11,
          sourceRef: 'https://example.com/adr-1',
        }),
        references: [],
      }

      mocks.listProjectDecisionsWithReferences.mockResolvedValue([dec1, dec2])

      const result = await decisionChecks(organizationId, projectId)

      expect(result.error).toBeNull()
      expect(result.data).toEqual([
        {
          code: 'duplicate-source',
          decisionId: 'dec_1',
          detail: 'Same source as D11.',
        },
        {
          code: 'duplicate-source',
          decisionId: 'dec_2',
          detail: 'Same source as D10.',
        },
      ])
    })

    it('formats multiple other displayIds alphabetically with comma separation', async () => {
      const dec1 = {
        ...mockDecision('dec_1', {
          number: 1,
          sourceRef: 'https://example.com/adr-multi',
        }),
        references: [],
      }
      const dec2 = {
        ...mockDecision('dec_2', {
          number: 2,
          sourceRef: 'https://example.com/adr-multi',
        }),
        references: [],
      }
      const dec3 = {
        ...mockDecision('dec_3', {
          number: 3,
          sourceRef: 'https://example.com/adr-multi',
        }),
        references: [],
      }

      mocks.listProjectDecisionsWithReferences.mockResolvedValue([
        dec1,
        dec2,
        dec3,
      ])

      const result = await decisionChecks(organizationId, projectId)

      expect(result.error).toBeNull()
      expect(result.data).toEqual([
        {
          code: 'duplicate-source',
          decisionId: 'dec_1',
          detail: 'Same source as D02, D03.',
        },
        {
          code: 'duplicate-source',
          decisionId: 'dec_2',
          detail: 'Same source as D01, D03.',
        },
        {
          code: 'duplicate-source',
          decisionId: 'dec_3',
          detail: 'Same source as D01, D02.',
        },
      ])
    })
  })

  describe('delivery controller routes (04d)', () => {
    it('handles decisionHistory via controller', async () => {
      mocks.retrieveDecision.mockResolvedValue(mockDecision('dec_1'))
      mocks.listDecisionRevisions.mockResolvedValue([mockRevision('rev_1', 1)])

      const req = {
        params: { organizationId, decisionId: 'dec_1' },
      }
      const json = vi.fn()
      const status = vi.fn().mockReturnValue({ json })
      const res = { status, json }

      await controllerDecisionHistory(
        req as unknown as Request,
        res as unknown as Response
      )

      expect(status).toHaveBeenCalledWith(200)
      expect(json).toHaveBeenCalledWith({
        data: expect.objectContaining({
          revisions: expect.arrayContaining([
            expect.objectContaining({ id: 'rev_1', revision: 1 }),
          ]),
        }),
        error: null,
      })
    })

    it('handles decisionImpact via controller', async () => {
      mocks.retrieveDecision.mockResolvedValue(mockDecision('dec_1'))
      mocks.listDecisionReferences.mockResolvedValue([])
      mocks.listReferencesToTarget.mockResolvedValue([])

      const req = {
        params: { organizationId, decisionId: 'dec_1' },
      }
      const json = vi.fn()
      const status = vi.fn().mockReturnValue({ json })
      const res = { status, json }

      await controllerDecisionImpact(
        req as unknown as Request,
        res as unknown as Response
      )

      expect(status).toHaveBeenCalledWith(200)
      expect(json).toHaveBeenCalledWith({
        data: expect.objectContaining({
          decisionId: 'dec_1',
          docs: [],
          briefs: [],
          issues: [],
          conflicts: [],
        }),
        error: null,
      })
    })

    it('handles decisionChecks via controller', async () => {
      mocks.listProjectDecisionsWithReferences.mockResolvedValue([])

      const req = {
        params: { organizationId, projectId },
      }
      const json = vi.fn()
      const status = vi.fn().mockReturnValue({ json })
      const res = { status, json }

      await controllerDecisionChecks(
        req as unknown as Request,
        res as unknown as Response
      )

      expect(status).toHaveBeenCalledWith(200)
      expect(json).toHaveBeenCalledWith({
        data: [],
        error: null,
      })
    })
  })
})
